/**
 * Carpool domain logic (§7). Architectural rule (LEGAL.md): this module
 * matches people and hosts a chat. It never books a ride, never touches
 * payment, never takes a fee, and has no driver-side concept. Any feature
 * that would require those must be rejected.
 *
 * Mutual accept (§7.4): a match forms only when both sides accept. In this
 * prototype, seeded demo users auto-accept when the candidate passes their
 * hard constraints, labelled SEEDED in the UI so the demo is not mistaken
 * for organic behaviour. Real↔real matches require both real accepts.
 */
import { getDb, uid } from './db.ts';
import { lineTopology, meetingPointFor } from './topology.ts';
import { scoreCandidate, baselineMatch, type MatchParty, type MatchScore } from './ai/match.ts';

const ROOM_CAP = 4;

// ---------- helpers ----------

function userRow(userId: string) {
  return getDb().prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as Record<string, unknown> | undefined;
}

function partyFrom(user: Record<string, unknown>, seeker: Record<string, unknown>): MatchParty {
  return {
    userId: String(user.id),
    displayName: String(user.display_name),
    avatar: user.avatar ? String(user.avatar) : null,
    gender: user.gender ? String(user.gender) : null,
    stationId: String(seeker.station_id),
    destArea: String(seeker.dest_area),
    groupSize: Number(seeker.group_size),
    phoneVerified: Number(user.phone_verified) === 1,
    completedRooms: Number(user.completed_rooms),
    noShows: Number(user.no_shows),
    rating: Number(user.rating_count) > 0 ? Number(user.rating_sum) / Number(user.rating_count) : null,
    employerDomain: user.employer_domain ? String(user.employer_domain) : null,
    employerVerified: Number(user.employer_verified) === 1,
    language: user.language ? String(user.language) : null,
    walkM: user.walk_m === null ? null : Number(user.walk_m),
    waitingSinceMs: Number(seeker.created_at),
    seeded: Number(user.seeded) === 1,
    ...groupsOf(String(user.id)),
    travelMood: user.travel_mood ? String(user.travel_mood) : null,
    music: user.music ? String(user.music) : null,
  };
}

/** v4: membership sets for the matcher's shared-group preference. */
function groupsOf(userId: string): { groupIds: string[]; verifiedGroupIds: string[] } {
  const rows = getDb()
    .prepare(`SELECT group_id, domain_verified FROM group_members WHERE user_id = ?`)
    .all(userId) as { group_id: string; domain_verified: number }[];
  return {
    groupIds: rows.map((r) => r.group_id),
    verifiedGroupIds: rows.filter((r) => r.domain_verified === 1).map((r) => r.group_id),
  };
}

function hasOutstandingReport(userId: string): boolean {
  const db = getDb();
  const r = db.prepare(`SELECT COUNT(*) AS n FROM abuse_reports WHERE about_user = ?`).get(userId) as { n: number };
  return r.n > 0;
}

export { meetingPointFor };

export function roomOccupancy(roomId: string): number {
  const db = getDb();
  const r = db.prepare(`SELECT COALESCE(SUM(group_size), 0) AS n FROM room_members WHERE room_id = ?`).get(roomId) as { n: number };
  return Number(r.n);
}

export function activeRoomFor(userId: string): string | null {
  const db = getDb();
  const r = db
    .prepare(
      `SELECT r.id FROM rooms r JOIN room_members m ON m.room_id = r.id
       WHERE m.user_id = ? AND r.status IN ('forming', 'departing') ORDER BY r.created_at DESC LIMIT 1`,
    )
    .get(userId) as { id: string } | undefined;
  return r?.id ?? null;
}

// ---------- seeking + candidates ----------

export function upsertSeeker(args: {
  userId: string;
  lineId: string;
  stationId: string;
  stationName: string;
  destArea: string;
  groupSize: number;
  roomPref: 'any' | 'women';
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO seekers (user_id, line_id, station_id, station_name, dest_area, group_size, room_pref, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(user_id) DO UPDATE SET line_id = excluded.line_id, station_id = excluded.station_id,
       station_name = excluded.station_name, dest_area = excluded.dest_area, group_size = excluded.group_size,
       room_pref = excluded.room_pref`,
  ).run(args.userId, args.lineId, args.stationId, args.stationName, args.destArea, args.groupSize, args.roomPref, Date.now());
}

export interface CandidateCard {
  kind: 'seeker' | 'room';
  id: string; // user id or room id
  score: MatchScore;
  seeded: boolean;
  /** for rooms: summary of who's inside + seats */
  room?: { destArea: string; occupancy: number; type: string; members: { displayName: string; avatar: string | null }[] };
  /** for seeker cards: the person being proposed */
  person?: {
    displayName: string;
    avatar: string | null;
    destArea: string;
    groupSize: number;
    phoneVerified: boolean;
    completedRooms: number;
    rating: number | null;
  } | null;
}

/**
 * Rank what is already out there for a given query, WITHOUT creating anything.
 * Research (BlaBlaCar's ranked list; Waze Carpool's reversal away from blind
 * assignment) says people must see and compare options before committing, so
 * the search runs before any room exists and the AI only ranks, never decides.
 */
export function searchRides(
  userId: string,
  query: { lineId: string; stationId: string; stationName: string; destArea: string; groupSize: number; roomPref: 'any' | 'women' },
  now = Date.now(),
): { candidates: CandidateCard[]; baselinePick: string | null } {
  return candidatesCore(
    userId,
    {
      line_id: query.lineId,
      station_id: query.stationId,
      station_name: query.stationName,
      dest_area: query.destArea,
      group_size: query.groupSize,
      room_pref: query.roomPref,
      created_at: now,
    },
    now,
  );
}

export function candidatesFor(userId: string, now = Date.now()): {
  candidates: CandidateCard[];
  baselinePick: string | null;
} {
  const db = getDb();
  const me = db.prepare(`SELECT * FROM seekers WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
  if (!me) return { candidates: [], baselinePick: null };
  return candidatesCore(userId, me, now);
}

function candidatesCore(userId: string, me: Record<string, unknown>, now = Date.now()): {
  candidates: CandidateCard[];
  baselinePick: string | null;
} {
  const db = getDb();
  const meUser = userRow(userId);
  if (!me || !meUser) return { candidates: [], baselinePick: null };
  const topo = lineTopology(String(me.line_id));
  if (!topo) return { candidates: [], baselinePick: null };
  const seeker = partyFrom(meUser, me);

  const decided = new Set(
    (db.prepare(`SELECT candidate_id FROM match_decisions WHERE seeker_id = ?`).all(userId) as { candidate_id: string }[]).map(
      (r) => r.candidate_id,
    ),
  );

  const cards: CandidateCard[] = [];
  const pool: MatchParty[] = [];

  // Other seekers on this line, not in a room, not already decided on.
  const rows = db
    .prepare(`SELECT * FROM seekers WHERE line_id = ? AND user_id != ?`)
    .all(String(me.line_id), userId) as Record<string, unknown>[];
  for (const s of rows) {
    const cid = String(s.user_id);
    if (decided.has(cid) || activeRoomFor(cid) || hasOutstandingReport(cid)) continue;
    const u = userRow(cid);
    if (!u) continue;
    const cand = partyFrom(u, s);
    pool.push(cand);
    // room type context = my stated preference (women-only pref filters candidates)
    const sharedIds = (seeker.groupIds ?? []).filter((g) => (cand.groupIds ?? []).includes(g));
    if (sharedIds.length > 0) {
      const gname = getDb().prepare(`SELECT name FROM groups WHERE id = ?`).get(sharedIds[0]) as { name: string } | undefined;
      cand.sharedGroupName = gname?.name ?? null;
    }
    const score = scoreCandidate({
      topo, seeker, candidate: cand,
      roomType: String(me.room_pref) as 'any' | 'women',
      seatsAvailable: ROOM_CAP - seeker.groupSize,
      now,
    });
    if (score.eligible)
      cards.push({
        kind: 'seeker',
        id: cid,
        score,
        seeded: cand.seeded,
        person: {
          displayName: cand.displayName,
          avatar: cand.avatar,
          destArea: cand.destArea,
          groupSize: cand.groupSize,
          phoneVerified: cand.phoneVerified,
          completedRooms: cand.completedRooms,
          rating: cand.rating,
        },
      });
  }

  // Forming rooms on this line with space. (Joining a room needs every member's
  // accept; in the prototype only all-SEEDED rooms auto-accept, so only those
  // are proposed as cards, an honest scope cut, documented in LIMITATIONS.md.)
  const rooms = db
    .prepare(`SELECT * FROM rooms WHERE line_id = ? AND status = 'forming'`)
    .all(String(me.line_id)) as Record<string, unknown>[];
  for (const r of rooms) {
    const rid = String(r.id);
    if (decided.has(rid)) continue;
    const members = db
      .prepare(`SELECT u.*, m.group_size AS m_group, m.dest_area AS m_dest FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ?`)
      .all(rid) as Record<string, unknown>[];
    if (members.length === 0 || !members.every((m) => Number(m.seeded) === 1)) continue;
    if (members.some((m) => activeRoomFor(userId) === rid)) continue;
    const occ = roomOccupancy(rid);
    if (occ + seeker.groupSize > ROOM_CAP) continue;
    // Score against the room's "hardest" member outcome, averaged for rank.
    let minEligible = true;
    let sum = 0;
    let firstFail: string | null = null;
    const reasons = new Set<string>();
    for (const m of members) {
      const cand = partyFrom(m, { station_id: r.origin_station_id, dest_area: m.m_dest, group_size: m.m_group, created_at: r.created_at });
      const sc = scoreCandidate({
        topo, seeker, candidate: cand,
        roomType: String(r.room_type) as 'any' | 'women' | 'employer',
        roomEmployerDomain: r.employer_domain ? String(r.employer_domain) : null,
        // members are already seated, the group-size fit for the SEEKER was
        // checked above (occ + seeker.groupSize <= CAP), so don't re-apply it here
        seatsAvailable: ROOM_CAP,
        now,
      });
      if (!sc.eligible) {
        minEligible = false;
        firstFail = sc.hardFail;
        break;
      }
      sum += sc.score;
      sc.reasons.forEach((x) => reasons.add(x));
    }
    // The seeker must also satisfy the ROOM's type gates (e.g. women-only).
    if (minEligible && String(r.room_type) === 'women') {
      if (seeker.gender !== 'woman') { minEligible = false; firstFail = 'women-only room'; }
      else if (seeker.completedRooms < 1 || !seeker.phoneVerified || hasOutstandingReport(userId)) {
        minEligible = false;
        firstFail = 'women-only rooms require a verified phone, ≥1 completed carpool and no outstanding reports';
      }
    }
    if (!minEligible) continue;
    cards.push({
      kind: 'room',
      id: rid,
      seeded: true,
      score: {
        candidate: seeker, // not used for room cards
        eligible: true,
        hardFail: firstFail,
        score: Math.min(1, sum / members.length + 0.05), // small bonus: joining an existing room fills cars faster
        reasons: [...reasons],
      },
      room: {
        destArea: String(r.dest_area),
        occupancy: occ,
        type: String(r.room_type),
        members: members.map((m) => ({ displayName: String(m.display_name), avatar: m.avatar ? String(m.avatar) : null })),
      },
    });
  }

  cards.sort((a, b) => b.score.score - a.score.score);
  const base = baselineMatch(seeker, pool);
  return { candidates: cards, baselinePick: base ? base.displayName : null };
}

// ---------- decisions + room formation ----------

export function decide(userId: string, candidateId: string, decision: 'accept' | 'skip', now = Date.now()) {
  const db = getDb();
  db.prepare(
    `INSERT INTO match_decisions (seeker_id, candidate_id, room_id, decision, created_at) VALUES (?, ?, NULL, ?, ?)
     ON CONFLICT(seeker_id, candidate_id) DO UPDATE SET decision = excluded.decision, created_at = excluded.created_at`,
  ).run(userId, candidateId, decision, now);
  if (decision === 'skip') return { matched: false as const };

  // Room card: all-seeded rooms auto-accept (SEEDED demo behaviour).
  const room = db.prepare(`SELECT * FROM rooms WHERE id = ? AND status = 'forming'`).get(candidateId) as
    | Record<string, unknown>
    | undefined;
  if (room) {
    return joinRoom(userId, String(room.id), now);
  }

  // Seeker card: check reciprocity. Seeded users auto-accept when we pass their
  // hard constraints (checked implicitly: the card was only shown if eligible).
  const candUser = userRow(candidateId);
  if (!candUser) return { matched: false as const };
  const seeded = Number(candUser.seeded) === 1;
  const reciprocal = db
    .prepare(`SELECT decision FROM match_decisions WHERE seeker_id = ? AND candidate_id = ?`)
    .get(candidateId, userId) as { decision: string } | undefined;
  if (seeded && !reciprocal) {
    db.prepare(
      `INSERT INTO match_decisions (seeker_id, candidate_id, room_id, decision, created_at) VALUES (?, ?, NULL, 'accept', ?)`,
    ).run(candidateId, userId, now);
  }
  const mutual = seeded || reciprocal?.decision === 'accept';
  if (!mutual) return { matched: false as const, pending: true };

  // Mutual accept → put both in a room (join an existing one or create).
  const myRoom = activeRoomFor(userId);
  const theirRoom = activeRoomFor(candidateId);
  if (myRoom && !theirRoom) return joinRoom(candidateId, myRoom, now, userId);
  if (theirRoom && !myRoom) return joinRoom(userId, theirRoom, now);
  if (myRoom && theirRoom) return { matched: false as const, pending: true }; // both already housed

  const mySeek = db.prepare(`SELECT * FROM seekers WHERE user_id = ?`).get(userId) as Record<string, unknown>;
  const theirSeek = db.prepare(`SELECT * FROM seekers WHERE user_id = ?`).get(candidateId) as Record<string, unknown>;
  if (!mySeek || !theirSeek) return { matched: false as const };
  const roomId = uid();
  const roomType = String(mySeek.room_pref) === 'women' && String(theirSeek.room_pref ?? 'any') !== 'any'
    ? 'women'
    : String(mySeek.room_pref) === 'women' && userRow(candidateId)?.gender === 'woman'
      ? 'women'
      : 'any';
  db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, meeting_point, created_at, expires_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, 'forming', ?, ?, ?, 0)`,
  ).run(
    roomId, String(mySeek.line_id), String(mySeek.station_id), String(mySeek.station_name),
    String(mySeek.dest_area), roomType,
    meetingPointFor(String(mySeek.station_id), String(mySeek.line_id)), now, now + 90 * 60_000,
  );
  const add = db.prepare(
    `INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  add.run(roomId, userId, Number(mySeek.group_size), String(mySeek.dest_area), now, 1);
  add.run(roomId, candidateId, Number(theirSeek.group_size), String(theirSeek.dest_area), now, 0);
  db.prepare(`DELETE FROM seekers WHERE user_id IN (?, ?)`).run(userId, candidateId);
  return { matched: true as const, roomId };
}

function joinRoom(userId: string, roomId: string, now: number, keepSeekerOf?: string) {
  const db = getDb();
  const seek = db.prepare(`SELECT * FROM seekers WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
  if (!seek) return { matched: false as const };
  const occ = roomOccupancy(roomId);
  if (occ + Number(seek.group_size) > ROOM_CAP) return { matched: false as const, full: true };
  db.prepare(
    `INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, ?, ?, ?, 0)`,
  ).run(roomId, userId, Number(seek.group_size), String(seek.dest_area), now);
  db.prepare(`DELETE FROM seekers WHERE user_id = ?`).run(userId);
  void keepSeekerOf;
  return { matched: true as const, roomId };
}

// ---------- room lifecycle ----------

export function departPropose(roomId: string, userId: string, mode: 'now' | 'at', at: number | null, now = Date.now()) {
  const db = getDb();
  const isMember = db.prepare(`SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?`).get(roomId, userId);
  if (!isMember) return { ok: false, error: 'not a member' };
  db.prepare(`UPDATE rooms SET status = 'departing', depart_mode = ?, depart_at = ?, depart_proposed_at = ? WHERE id = ? AND status = 'forming'`).run(
    mode, mode === 'at' ? at : now, now, roomId,
  );
  return { ok: true };
}

/**
 * SEEDED demo behaviour: when a real member proposes departure and every OTHER
 * member is a seeded demo user, the seeded side "confirms" 30s later, so the
 * two-step confirm flow is visible end-to-end without a second human. Rooms
 * with two or more real members always require a real second confirm.
 */
export function maybeSeededAutoConfirm(roomId: string, now = Date.now()) {
  const db = getDb();
  const room = db.prepare(`SELECT status, depart_proposed_at FROM rooms WHERE id = ?`).get(roomId) as
    | { status: string; depart_proposed_at: number | null }
    | undefined;
  if (room?.status !== 'departing' || !room.depart_proposed_at || now - room.depart_proposed_at < 30_000) return;
  const members = db
    .prepare(`SELECT u.seeded FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ?`)
    .all(roomId) as { seeded: number }[];
  const realCount = members.filter((m) => m.seeded !== 1).length;
  if (realCount <= 1 && members.length >= 2) {
    db.prepare(`UPDATE rooms SET status = 'departed', closed_at = ? WHERE id = ?`).run(now, roomId);
    crewHook(roomId, now);
    db.prepare(
      `UPDATE users SET completed_rooms = completed_rooms + 1, points = points + 10 WHERE id IN (SELECT user_id FROM room_members WHERE room_id = ?)`,
    ).run(roomId);
  }
}

/** Departed rooms become crews (v3 §7.2 My crew), dynamic import avoids a module cycle. */
function crewHook(roomId: string, now: number) {
  import('./regular.ts').then((m) => m.crewFromDepartedRoom(roomId, now)).catch(() => {});
}

export function departConfirm(roomId: string, userId: string, now = Date.now()) {
  const db = getDb();
  const isMember = db.prepare(`SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?`).get(roomId, userId);
  if (!isMember) return { ok: false, error: 'not a member' };
  const room = db.prepare(`SELECT status FROM rooms WHERE id = ?`).get(roomId) as { status: string } | undefined;
  if (room?.status !== 'departing') return { ok: false, error: 'no departure proposed' };
  db.prepare(`UPDATE rooms SET status = 'departed', closed_at = ? WHERE id = ?`).run(now, roomId);
  crewHook(roomId, now);
  // Departure = completion for everyone aboard (no-show tracking needs the
  // post-ride flow a prototype can't observe, noted in LIMITATIONS.md).
  db.prepare(
    `UPDATE users SET completed_rooms = completed_rooms + 1, points = points + 10 WHERE id IN (SELECT user_id FROM room_members WHERE room_id = ?)`,
  ).run(roomId);
  return { ok: true };
}

export function leaveRoom(roomId: string, userId: string, now = Date.now()) {
  const db = getDb();
  db.prepare(`DELETE FROM room_members WHERE room_id = ? AND user_id = ?`).run(roomId, userId);
  const left = db.prepare(`SELECT COUNT(*) AS n FROM room_members WHERE room_id = ?`).get(roomId) as { n: number };
  if (left.n === 0) db.prepare(`UPDATE rooms SET status = 'dissolved', closed_at = ? WHERE id = ?`).run(now, roomId);
  return { ok: true };
}

/** Any report dissolves the room immediately (§7.7). */
export function reportMember(roomId: string, fromUser: string, aboutUser: string, reason: string | null, now = Date.now()) {
  const db = getDb();
  db.prepare(`INSERT INTO abuse_reports (id, room_id, from_user, about_user, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    uid(), roomId, fromUser, aboutUser, reason, now,
  );
  db.prepare(`UPDATE rooms SET status = 'dissolved', closed_at = ? WHERE id = ?`).run(now, roomId);
  return { ok: true };
}

export function rateMember(roomId: string, fromUser: string, toUser: string, stars: number, now = Date.now()) {
  const db = getDb();
  const s = Math.max(1, Math.min(5, Math.round(stars)));
  const exists = db.prepare(`SELECT 1 FROM ratings WHERE room_id = ? AND from_user = ? AND to_user = ?`).get(roomId, fromUser, toUser);
  if (exists) return { ok: false, error: 'already rated' };
  db.prepare(`INSERT INTO ratings (room_id, from_user, to_user, stars, created_at) VALUES (?, ?, ?, ?, ?)`).run(roomId, fromUser, toUser, s, now);
  db.prepare(`UPDATE users SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?`).run(s, toUser);
  return { ok: true };
}

/**
 * Invite a matched candidate into an existing room. Records my accept and
 * notifies them; they join by tapping the notification, so a person is never
 * placed in a room they did not choose.
 */
export function inviteToRoom(roomId: string, byUserId: string, candidateId: string, now = Date.now()) {
  const db = getDb();
  const isMember = db.prepare(`SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?`).get(roomId, byUserId);
  if (!isMember) return { ok: false as const, error: 'not your room' };
  const occ = roomOccupancy(roomId);
  if (occ >= ROOM_CAP) return { ok: false as const, error: 'car is full' };
  db.prepare(
    `INSERT INTO match_decisions (seeker_id, candidate_id, room_id, decision, created_at) VALUES (?, ?, ?, 'accept', ?)
     ON CONFLICT(seeker_id, candidate_id) DO UPDATE SET decision = 'accept', room_id = excluded.room_id`,
  ).run(byUserId, candidateId, roomId, now);
  const room = db.prepare(`SELECT origin_station_name, dest_area FROM rooms WHERE id = ?`).get(roomId) as
    | { origin_station_name: string; dest_area: string }
    | undefined;
  const me = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(byUserId) as { display_name: string } | undefined;
  db.prepare(
    `INSERT INTO notifications (id, user_id, kind, title, body, room_id, created_at, seeded) VALUES (?, ?, 'crew-confirmed', ?, ?, ?, ?, 0)`,
  ).run(
    uid(), candidateId,
    `${me?.display_name ?? 'Someone'} wants to share a ride`,
    `${room?.origin_station_name ?? ''} to ${room?.dest_area ?? ''}. Join if you are heading that way.`,
    roomId, now,
  );
  return { ok: true as const, invited: true, roomId };
}
