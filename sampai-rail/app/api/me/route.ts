import { NextResponse } from 'next/server';
import { getDb, uid } from '@/lib/db';
import { GTFS_LINES } from '@/lib/lines';

export const dynamic = 'force-dynamic';

/**
 * Tiered profile (§8). The account is keyed to the device (no passwords in v1,
 * §12, trade-off noted in LIMITATIONS.md). full_name is returned ONLY to its
 * owner (this endpoint), never through any endpoint that serves other users.
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  const deviceId = url.searchParams.get('device');
  if (!deviceId) return NextResponse.json({ error: 'device required' }, { status: 400 });
  const db = getDb();
  const user = db.prepare(`SELECT * FROM users WHERE device_id = ?`).get(deviceId) as Record<string, unknown> | undefined;

  const consents: Record<string, boolean> = {};
  for (const row of db.prepare(`SELECT consent_key, granted FROM consents WHERE device_id = ?`).all(deviceId) as {
    consent_key: string;
    granted: number;
  }[])
    consents[row.consent_key] = row.granted === 1;

  // Tier 3, derived, never asked (§8). Only computed if history consent is on.
  let derived = null;
  if (consents.history) {
    const rows = db
      .prepare(`SELECT line_id, station_name, created_at FROM reports WHERE device_id = ? ORDER BY created_at DESC LIMIT 200`)
      .all(deviceId) as { line_id: string; station_name: string; created_at: number }[];
    const lineCounts = new Map<string, number>();
    const stationCounts = new Map<string, number>();
    const hourCounts = new Map<number, number>();
    for (const r of rows) {
      lineCounts.set(r.line_id, (lineCounts.get(r.line_id) ?? 0) + 1);
      stationCounts.set(r.station_name, (stationCounts.get(r.station_name) ?? 0) + 1);
      hourCounts.set(new Date(r.created_at).getHours(), (hourCounts.get(new Date(r.created_at).getHours()) ?? 0) + 1);
    }
    const top = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const stats = db
      .prepare(`SELECT agreements, disagreements FROM device_stats WHERE device_id = ?`)
      .get(deviceId) as { agreements: number; disagreements: number } | undefined;
    derived = {
      habitualLine: top(lineCounts),
      habitualStation: top(stationCounts),
      habitualHour: top(hourCounts),
      reportCount: rows.length,
      reliability:
        stats && stats.agreements + stats.disagreements >= 3
          ? Math.round((stats.agreements / (stats.agreements + stats.disagreements)) * 100)
          : null,
    };
  }

  return NextResponse.json({
    user: user
      ? {
          id: user.id,
          fullName: user.full_name,
          displayName: user.display_name,
          phone: user.phone,
          phoneVerified: Number(user.phone_verified) === 1,
          gender: user.gender,
          avatar: user.avatar,
          homeArea: user.home_area,
          workArea: user.work_area,
          usualLines: user.usual_lines ? JSON.parse(String(user.usual_lines)) : [],
          commuteAm: user.commute_am,
          commutePm: user.commute_pm,
          employer: user.employer,
          employerDomain: user.employer_domain,
          employerVerified: Number(user.employer_verified) === 1,
          language: user.language,
          bio: user.bio,
          interests: user.interests,
          music: user.music,
          travelMood: user.travel_mood,
          points: Number(user.points ?? 0),
          walkM: user.walk_m,
          completedRooms: Number(user.completed_rooms),
          noShows: Number(user.no_shows),
          rating: Number(user.rating_count) > 0 ? Number(user.rating_sum) / Number(user.rating_count) : null,
          ratingCount: Number(user.rating_count),
        }
      : null,
    consents,
    derived,
  });
}

/** Create or update the profile. Tier 1 fields validate; Tier 2 all optional. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.deviceId) return NextResponse.json({ error: 'deviceId required' }, { status: 400 });
  const db = getDb();
  const now = Date.now();
  const existing = db.prepare(`SELECT id FROM users WHERE device_id = ?`).get(body.deviceId) as { id: string } | undefined;

  const genderOk = [undefined, null, 'woman', 'man', 'other'];
  if (!genderOk.includes(body.gender)) return NextResponse.json({ error: 'bad gender' }, { status: 400 });
  if (body.usualLines && !Array.isArray(body.usualLines)) return NextResponse.json({ error: 'bad usualLines' }, { status: 400 });
  const validLines = new Set(GTFS_LINES.map((l) => l.id));
  const usualLines = body.usualLines ? (body.usualLines as string[]).filter((l) => validLines.has(l)) : undefined;
  const walkM = body.walkM === undefined ? undefined : Math.max(0, Math.min(800, Number(body.walkM) || 0));

  // Display name defaults to "First L." from the full name (§8 disclosure ladder).
  let displayName = body.displayName ? String(body.displayName).slice(0, 40) : undefined;
  if (!displayName && body.fullName) {
    const parts = String(body.fullName).trim().split(/\s+/);
    displayName = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
  }

  if (!existing) {
    if (!body.fullName || String(body.fullName).trim().length < 3)
      return NextResponse.json({ error: 'fullName required to create a profile' }, { status: 400 });
    const id = uid();
    db.prepare(
      `INSERT INTO users (id, device_id, full_name, display_name, gender, avatar, home_area, work_area, usual_lines, commute_am, commute_pm, employer, employer_domain, language, walk_m, created_at, seeded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    ).run(
      id, body.deviceId, String(body.fullName).slice(0, 120), displayName ?? 'Commuter',
      body.gender ?? null, body.avatar ? String(body.avatar).slice(0, 8) : null,
      body.homeArea ? String(body.homeArea).slice(0, 80) : null,
      body.workArea ? String(body.workArea).slice(0, 80) : null,
      usualLines ? JSON.stringify(usualLines) : null,
      body.commuteAm ? String(body.commuteAm).slice(0, 20) : null,
      body.commutePm ? String(body.commutePm).slice(0, 20) : null,
      body.employer ? String(body.employer).slice(0, 80) : null,
      body.employerDomain ? String(body.employerDomain).slice(0, 80) : null,
      body.language ?? null, walkM ?? null, now,
    );
    return NextResponse.json({ ok: true, created: true });
  }

  const sets: string[] = [];
  const vals: (string | number | null)[] = [];
  const map: Record<string, string> = {
    fullName: 'full_name', displayName: 'display_name', gender: 'gender', avatar: 'avatar',
    homeArea: 'home_area', workArea: 'work_area', commuteAm: 'commute_am', commutePm: 'commute_pm',
    employer: 'employer', employerDomain: 'employer_domain', language: 'language',
    bio: 'bio', interests: 'interests', music: 'music', travelMood: 'travel_mood',
  };
  for (const [k, col] of Object.entries(map)) {
    if (body[k] !== undefined) {
      sets.push(`${col} = ?`);
      vals.push(body[k] === null ? null : String(body[k]).slice(0, 120));
    }
  }
  if (displayName && body.fullName && !body.displayName) {
    sets.push(`display_name = ?`);
    vals.push(displayName);
  }
  if (usualLines !== undefined) {
    sets.push(`usual_lines = ?`);
    vals.push(JSON.stringify(usualLines));
  }
  if (walkM !== undefined) {
    sets.push(`walk_m = ?`);
    vals.push(walkM);
  }
  if (sets.length) db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE device_id = ?`).run(...vals, body.deviceId);
  return NextResponse.json({ ok: true, created: false });
}
