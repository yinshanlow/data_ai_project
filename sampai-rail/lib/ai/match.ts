/**
 * AI-4, the carpool matcher (§9 AI-4).
 *
 * This is constrained optimisation, not machine learning, and the write-up
 * says so. Hard constraints FILTER the candidate set; soft signals RANK what
 * survives; minutes-already-waiting raises tolerance for a worse match
 * (a decent match now beats a perfect match in 25 minutes).
 *
 * The scoring function is written to be readable against the §8 signal table:
 *   Current station        → HARD: same station or 1 hop (2 hops after 15 min waiting)
 *   Destination area       → PRIMARY: minimise detour (token overlap on area strings)
 *   Group size             → HARD: a party is never split; total ≤ 4
 *   Gender + room type     → HARD: never overridden by a better geometric match
 *   Employer/campus        → trust bonus + destination signal
 *   Completion rate/rating → trust weighting (deprioritised, not banned)
 *   Language               → soft cohesion bonus
 *   Willing-to-walk        → wider feasible meeting-point set (small bonus)
 *   Minutes waiting        → rising weight: relaxes station constraint + lowers accept bar
 *
 * Honest limitation (stated in UI + LIMITATIONS.md): destination "distance" is
 * token overlap between free-text area strings, not geometry, there is no
 * geocoder in the no-API-key build.
 *
 * Baseline kept for comparison (§9): greedy first-come-first-served on exact
 * destination-string equality, ignoring everything else.
 */
import { type LineTopology, hopDistance } from '../topology.ts';

export interface MatchParty {
  userId: string;
  displayName: string;
  avatar: string | null;
  gender: string | null; // self-declared, see §7.7
  stationId: string;
  destArea: string;
  groupSize: number;
  phoneVerified: boolean;
  completedRooms: number;
  noShows: number;
  rating: number | null; // 1..5
  employerDomain: string | null;
  employerVerified: boolean;
  language: string | null;
  walkM: number | null;
  waitingSinceMs: number; // when they became a seeker
  seeded: boolean;
  /** v4: group ids this user belongs to (verified-domain ones separately) */
  groupIds?: string[];
  verifiedGroupIds?: string[];
  sharedGroupName?: string | null; // set by the caller for the reason string
  travelMood?: string | null; // 'chatty' | 'quiet' | 'music' | 'any', soft only
  music?: string | null;
}

export interface MatchScore {
  candidate: MatchParty;
  eligible: boolean;
  hardFail: string | null;
  score: number; // 0..1 for eligible candidates
  reasons: string[]; // human-readable "why the AI matched you"
}

function destOverlap(a: string, b: string): number {
  const norm = (s: string) =>
    s.toLowerCase().replace(/\b(area|kawasan)\b/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const ta = new Set(norm(a));
  const tb = new Set(norm(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  return common / Math.max(ta.size, tb.size);
}

export function scoreCandidate(args: {
  topo: LineTopology;
  seeker: MatchParty;
  candidate: MatchParty;
  roomType: 'any' | 'women' | 'employer';
  roomEmployerDomain?: string | null;
  seatsAvailable: number; // 4 - current room occupancy (or 4 - seeker group for a new pair)
  now: number;
}): MatchScore {
  const { topo, seeker, candidate, roomType, seatsAvailable, now } = args;
  const reasons: string[] = [];
  const waitingMin = (now - seeker.waitingSinceMs) / 60_000;

  // --- HARD CONSTRAINTS (never overridden by a better score) ---
  const hops = hopDistance(topo, seeker.stationId, candidate.stationId);
  const maxHops = waitingMin >= 15 ? 2 : 1; // rising weight: §8 table
  if (!Number.isFinite(hops) || hops > maxHops)
    return { candidate, eligible: false, hardFail: `station too far (${hops} stops)`, score: 0, reasons };
  if (candidate.groupSize > seatsAvailable)
    return { candidate, eligible: false, hardFail: `party of ${candidate.groupSize} doesn't fit ${seatsAvailable} seat(s), a party is never split`, score: 0, reasons };
  if (roomType === 'women' && candidate.gender !== 'woman')
    return { candidate, eligible: false, hardFail: 'women-only room', score: 0, reasons };
  if (roomType === 'women' && (candidate.completedRooms < 1 || !candidate.phoneVerified))
    return { candidate, eligible: false, hardFail: 'women-only rooms require a verified phone and ≥1 completed carpool', score: 0, reasons };
  if (roomType === 'employer' && (!candidate.employerVerified || candidate.employerDomain !== args.roomEmployerDomain))
    return { candidate, eligible: false, hardFail: 'employer room requires a verified matching email domain', score: 0, reasons };

  // --- SOFT SIGNALS ---
  // Primary objective: destination detour.
  const overlap = destOverlap(seeker.destArea, candidate.destArea);
  let score = 0.45 * overlap;
  if (overlap >= 0.99) reasons.push(`Both heading to ${candidate.destArea}`);
  else if (overlap > 0) reasons.push(`Destinations overlap (${seeker.destArea} / ${candidate.destArea})`);

  if (hops === 0) reasons.push('Same station right now');
  else reasons.push(`${hops} stop${hops > 1 ? 's' : ''} away`);
  score += 0.1 * (1 - hops / (maxHops + 1));

  // Trust weighting: completion rate and rating deprioritise, never ban.
  const attempts = candidate.completedRooms + candidate.noShows;
  const completionRate = attempts > 0 ? candidate.completedRooms / attempts : 0.5; // unknown = neutral
  score += 0.15 * completionRate;
  if (candidate.completedRooms > 0) reasons.push(`Completed ${candidate.completedRooms} carpool${candidate.completedRooms > 1 ? 's' : ''}`);
  if (candidate.noShows > 0) reasons.push(`${candidate.noShows} past no-show, ranked lower, not hidden`);
  if (candidate.rating !== null) {
    score += 0.1 * (candidate.rating / 5);
    reasons.push(`Rated ${candidate.rating.toFixed(1)} of 5 by past rooms`);
  }
  if (candidate.phoneVerified) {
    score += 0.05;
    reasons.push('Phone verified');
  }

  // Employer overlap: trust bonus + destination signal.
  if (seeker.employerDomain && seeker.employerDomain === candidate.employerDomain) {
    score += 0.1;
    reasons.push(candidate.employerVerified ? 'Same verified employer/campus' : 'Same employer (self-reported)');
  }

  // v4 §8: shared group is a HARD PREFERENCE, same campus/employer/
  // neighbourhood ranks above any stranger; verified-domain above open-join.
  const shared = (seeker.groupIds ?? []).filter((g) => (candidate.groupIds ?? []).includes(g));
  const sharedVerified = (seeker.verifiedGroupIds ?? []).filter((g) => (candidate.verifiedGroupIds ?? []).includes(g));
  if (sharedVerified.length > 0) {
    score += 0.3;
    reasons.push(`Same verified group${candidate.sharedGroupName ? `: ${candidate.sharedGroupName}` : ''}`);
  } else if (shared.length > 0) {
    score += 0.22;
    reasons.push(`Same group${candidate.sharedGroupName ? `: ${candidate.sharedGroupName}` : ''}`);
  }

  // Travel mood + music: soft preferences, never hard constraints (v4 §7.1b).
  const moodCompat =
    !seeker.travelMood || !candidate.travelMood || seeker.travelMood === 'any' || candidate.travelMood === 'any' ||
    seeker.travelMood === candidate.travelMood;
  if (moodCompat && seeker.travelMood && candidate.travelMood) {
    score += 0.03;
    if (seeker.travelMood === candidate.travelMood && seeker.travelMood !== 'any')
      reasons.push(`Both prefer a ${seeker.travelMood} ride`);
  }
  if (seeker.music && candidate.music && seeker.music.toLowerCase() === candidate.music.toLowerCase()) {
    score += 0.02;
    reasons.push(`Same music taste (${candidate.music})`);
  }

  if (seeker.language && seeker.language === candidate.language) {
    score += 0.03;
  }
  if ((seeker.walkM ?? 0) >= 400 && (candidate.walkM ?? 0) >= 400) {
    score += 0.02; // both flexible on meeting point
  }

  // Rising urgency lowers the effective bar downstream (the caller uses it),
  // and we surface it honestly.
  if (waitingMin >= 15) reasons.push(`You've waited ${Math.round(waitingMin)} min, search widened to 2 stops`);

  return { candidate, eligible: true, hardFail: null, score: Math.min(1, score), reasons };
}

/** Baseline (§9): greedy FCFS on exact destination string equality. */
export function baselineMatch(seeker: MatchParty, pool: MatchParty[]): MatchParty | null {
  const sorted = [...pool].sort((a, b) => a.waitingSinceMs - b.waitingSinceMs);
  return sorted.find((c) => c.destArea.trim().toLowerCase() === seeker.destArea.trim().toLowerCase()) ?? null;
}
