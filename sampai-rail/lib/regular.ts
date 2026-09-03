/**
 * Regular mode + crews + surge (v3 §7.2).
 *
 * - Recurring trips: saved once, matched ahead of time.
 * - AI-4 BATCH regime: unlike the online matcher (arrivals under time
 *   pressure), the batch matcher optimises for STABLE crews, groups whose
 *   members overlap on the most days of the week, rather than the best
 *   single-day fit. Greedy set formation over pair scores; a group must share
 *   station-adjacency, destination overlap, and at least one common day.
 * - Crews: created automatically when a room departs with 2+ members; one tap
 *   re-invites the whole crew into a new room.
 * - Disruption surge: when a line is CONFIRMED down, users with a recurring
 *   trip on it get the highest-value push, "your usual crew is forming a
 *   Right-now ride", wired to a pre-warmed room.
 */
import { getDb, uid } from './db.ts';
import { lineTopology, hopDistance, meetingPointFor } from './topology.ts';
import { lineById } from './lines.ts';

// ---------- recurring trips ----------

export interface RecurringTrip {
  id: string;
  userId: string;
  lineId: string;
  originStationId: string;
  originStationName: string;
  destArea: string;
  days: string;
  windowStart: string;
  windowEnd: string;
  paused: boolean;
  seeded: boolean;
}

export function recurringTripsFor(userId: string): RecurringTrip[] {
  const rows = getDb().prepare(`SELECT * FROM recurring_trips WHERE user_id = ? ORDER BY created_at ASC`).all(userId) as Record<string, unknown>[];
  return rows.map(mapTrip);
}
function mapTrip(r: Record<string, unknown>): RecurringTrip {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    lineId: String(r.line_id),
    originStationId: String(r.origin_station_id),
    originStationName: String(r.origin_station_name),
    destArea: String(r.dest_area),
    days: String(r.days),
    windowStart: String(r.window_start),
    windowEnd: String(r.window_end),
    paused: Number(r.paused) === 1,
    seeded: Number(r.seeded) === 1,
  };
}

export function saveRecurringTrip(args: Omit<RecurringTrip, 'id' | 'paused' | 'seeded'>): string {
  const id = uid();
  getDb()
    .prepare(
      `INSERT INTO recurring_trips (id, user_id, line_id, origin_station_id, origin_station_name, dest_area, days, window_start, window_end, created_at, seeded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    )
    .run(id, args.userId, args.lineId, args.originStationId, args.originStationName, args.destArea, args.days, args.windowStart, args.windowEnd, Date.now());
  return id;
}

export function setTripPaused(tripId: string, userId: string, paused: boolean) {
  getDb().prepare(`UPDATE recurring_trips SET paused = ? WHERE id = ? AND user_id = ?`).run(paused ? 1 : 0, tripId, userId);
}
export function deleteTrip(tripId: string, userId: string) {
  getDb().prepare(`DELETE FROM recurring_trips WHERE id = ? AND user_id = ?`).run(tripId, userId);
}

// ---------- AI-4 batch regime ----------

function destOverlap(a: string, b: string): number {
  const norm = (s: string) => s.toLowerCase().replace(/\b(area|kawasan)\b/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const ta = new Set(norm(a));
  const tb = new Set(norm(b));
  if (!ta.size || !tb.size) return 0;
  let c = 0;
  for (const t of ta) if (tb.has(t)) c++;
  return c / Math.max(ta.size, tb.size);
}
function sharedDays(a: string, b: string): number {
  return [...a].filter((d) => b.includes(d)).length;
}
function windowOverlapMin(a: RecurringTrip, b: RecurringTrip): number {
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  return Math.min(toMin(a.windowEnd), toMin(b.windowEnd)) - Math.max(toMin(a.windowStart), toMin(b.windowStart));
}

/**
 * Match one user's recurring trip into a crew, ahead of time. Greedy: score
 * all compatible other trips, take the best up to a car of 4, create a
 * 'regular' room scheduled at the window start of the next matching day.
 * Stability first: shared days count 2× destination fit in the score.
 */
export function batchMatch(tripId: string, now = Date.now()): { roomId: string | null; matchedTrips: number } {
  const db = getDb();
  const trip = db.prepare(`SELECT * FROM recurring_trips WHERE id = ?`).get(tripId) as Record<string, unknown> | undefined;
  if (!trip) return { roomId: null, matchedTrips: 0 };
  const me = mapTrip(trip);
  const topo = lineTopology(me.lineId);
  if (!topo) return { roomId: null, matchedTrips: 0 };
  const others = (db
    .prepare(`SELECT * FROM recurring_trips WHERE line_id = ? AND user_id != ? AND paused = 0`)
    .all(me.lineId, me.userId) as Record<string, unknown>[]).map(mapTrip);

  const scored = others
    .map((o) => {
      const hops = hopDistance(topo, me.originStationId, o.originStationId);
      const days = sharedDays(me.days, o.days);
      const win = windowOverlapMin(me, o);
      const dest = destOverlap(me.destArea, o.destArea);
      // hard constraints: <=1 stop apart, >=1 shared day, overlapping window, some destination fit
      if (!Number.isFinite(hops) || hops > 1 || days === 0 || win < 15 || dest === 0) return null;
      // stability-first scoring (batch regime): shared days dominate
      return { o, score: 0.4 * (days / 5) * 2 + 0.3 * dest + 0.2 * (win / 120) + 0.1 * (1 - hops) };
    })
    .filter(Boolean) as { o: RecurringTrip; score: number }[];
  scored.sort((a, b) => b.score - a.score);
  const crew = scored.slice(0, 3); // + me = car of 4
  if (crew.length === 0) return { roomId: null, matchedTrips: 0 };

  // Schedule at the window start of the next day both sides share.
  const todayIso = ((new Date(now).getDay() + 6) % 7) + 1; // ISO 1=Mon
  let addDays = 0;
  for (let i = 1; i <= 7; i++) {
    const d = ((todayIso - 1 + i) % 7) + 1;
    if (me.days.includes(String(d)) && crew.some((c) => c.o.days.includes(String(d)))) {
      addDays = i;
      break;
    }
  }
  const depart = new Date(now + addDays * 86_400_000);
  depart.setHours(Number(me.windowStart.slice(0, 2)), Number(me.windowStart.slice(3, 5)), 0, 0);

  const roomId = uid();
  db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, mode, depart_mode, depart_at, meeting_point, created_at, expires_at, seeded)
     VALUES (?, ?, ?, ?, ?, 'any', 'forming', 'regular', 'at', ?, ?, ?, ?, 0)`,
  ).run(
    roomId, me.lineId, me.originStationId, me.originStationName, me.destArea,
    depart.getTime(), meetingPointFor(me.originStationId, me.lineId), now,
    depart.getTime() + 90 * 60_000,
  );
  const add = db.prepare(`INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, 1, ?, ?, ?)`);
  add.run(roomId, me.userId, me.destArea, now, 1);
  for (const c of crew) add.run(roomId, c.o.userId, c.o.destArea, now, 0);

  // Crew-confirmed notification for every member (v3 §7.2A push).
  const line = lineById(me.lineId)?.nameEn ?? me.lineId;
  const when = `${me.windowStart} ${['','Mon','Tue','Wed','Thu','Fri','Sat','Sun'][((depart.getDay()+6)%7)+1]}`;
  const note = db.prepare(
    `INSERT INTO notifications (id, user_id, kind, title, body, room_id, created_at, seeded) VALUES (?, ?, 'crew-confirmed', ?, ?, ?, ?, 0)`,
  );
  for (const uid2 of [me.userId, ...crew.map((c) => c.o.userId)])
    note.run(uid(), uid2, 'Your crew is confirmed', `${line} → ${me.destArea}, ${when}. ${1 + crew.length} of 4 aboard.`, roomId, now);
  return { roomId, matchedTrips: crew.length };
}

// ---------- crews ----------

/** Called when a room departs: its members become (or refresh) a crew. */
export function crewFromDepartedRoom(roomId: string, now = Date.now()) {
  const db = getDb();
  const room = db.prepare(`SELECT line_id, dest_area FROM rooms WHERE id = ?`).get(roomId) as { line_id: string; dest_area: string } | undefined;
  const members = (db.prepare(`SELECT user_id FROM room_members WHERE room_id = ?`).all(roomId) as { user_id: string }[]).map((m) => m.user_id);
  if (!room || members.length < 2) return;
  // Existing crew with the same member set? Refresh instead of duplicating.
  const key = [...members].sort().join('|');
  const crews = db.prepare(`SELECT id FROM crews`).all() as { id: string }[];
  for (const c of crews) {
    const ms = (db.prepare(`SELECT user_id FROM crew_members WHERE crew_id = ?`).all(c.id) as { user_id: string }[])
      .map((m) => m.user_id).sort().join('|');
    if (ms === key) return;
  }
  const crewId = uid();
  db.prepare(`INSERT INTO crews (id, name, line_id, dest_area, created_at, seeded) VALUES (?, ?, ?, ?, ?, 0)`).run(
    crewId, `Crew to ${room.dest_area}`, room.line_id, room.dest_area, now,
  );
  const add = db.prepare(`INSERT INTO crew_members (crew_id, user_id) VALUES (?, ?)`);
  for (const m of members) add.run(crewId, m);
}

export function crewsFor(userId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.line_id, c.dest_area, c.seeded FROM crews c JOIN crew_members m ON m.crew_id = c.id WHERE m.user_id = ?`,
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map((c) => ({
    id: String(c.id),
    name: String(c.name),
    lineId: c.line_id ? String(c.line_id) : null,
    destArea: c.dest_area ? String(c.dest_area) : null,
    seeded: Number(c.seeded) === 1,
    members: (getDb()
      .prepare(`SELECT u.id, u.display_name, u.avatar, u.rating_sum, u.rating_count, u.completed_rooms, u.seeded FROM crew_members m JOIN users u ON u.id = m.user_id WHERE m.crew_id = ?`)
      .all(String(c.id)) as Record<string, unknown>[]).map((u) => ({
      userId: String(u.id),
      displayName: String(u.display_name),
      avatar: u.avatar ? String(u.avatar) : null,
      rating: Number(u.rating_count) > 0 ? +(Number(u.rating_sum) / Number(u.rating_count)).toFixed(1) : null,
      completedRooms: Number(u.completed_rooms),
      seeded: Number(u.seeded) === 1,
    })),
  }));
}

/** One tap: re-invite the whole crew into a fresh room (v3 §7.2 My crew). */
export function rideAgain(crewId: string, byUserId: string, now = Date.now()): string | null {
  const db = getDb();
  const crew = db.prepare(`SELECT * FROM crews WHERE id = ?`).get(crewId) as Record<string, unknown> | undefined;
  if (!crew) return null;
  const members = (db.prepare(`SELECT user_id FROM crew_members WHERE crew_id = ?`).all(crewId) as { user_id: string }[]).map((m) => m.user_id);
  if (!members.includes(byUserId)) return null;
  const lineId = crew.line_id ? String(crew.line_id) : 'kelana-jaya';
  // origin: the initiator's habitual station if known, else the crew line's first station
  const topo = lineTopology(lineId);
  const origin = topo?.stations[Math.floor((topo.stations.length - 1) / 2)];
  if (!origin) return null;
  const roomId = uid();
  db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, mode, meeting_point, created_at, expires_at, seeded)
     VALUES (?, ?, ?, ?, ?, 'any', 'forming', 'now', ?, ?, ?, 0)`,
  ).run(
    roomId, lineId, origin.stopId, origin.name, String(crew.dest_area ?? 'City centre'),
    meetingPointFor(origin.stopId, lineId), now, now + 90 * 60_000,
  );
  const add = db.prepare(`INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, 1, ?, ?, ?)`);
  for (const m of members) add.run(roomId, m, String(crew.dest_area ?? ''), now, m === byUserId ? 1 : 0);
  return roomId;
}

// ---------- disruption surge ----------

/**
 * Fired when a line's status transitions to CONFIRMED (called from the status
 * engine). Every user with an active recurring trip on the line gets the
 * surge push, wired to a pre-warmed Right-now room at their origin station.
 */
export function surgeNotify(lineId: string, now = Date.now()) {
  const db = getDb();
  // one surge per line per 60 min
  const recent = db
    .prepare(`SELECT 1 FROM notifications WHERE kind = 'surge' AND body LIKE ? AND created_at >= ? LIMIT 1`)
    .get(`%[${lineId}]%`, now - 60 * 60_000);
  if (recent) return;
  const trips = (db.prepare(`SELECT * FROM recurring_trips WHERE line_id = ? AND paused = 0`).all(lineId) as Record<string, unknown>[]).map(mapTrip);
  if (trips.length === 0) return;
  const line = lineById(lineId)?.nameEn ?? lineId;
  const note = db.prepare(
    `INSERT INTO notifications (id, user_id, kind, title, body, room_id, created_at, seeded) VALUES (?, ?, 'surge', ?, ?, ?, ?, ?)`,
  );
  for (const t of trips) {
    // pre-warm: a forming Right-now room at the trip's origin, reused if one exists
    const existing = db
      .prepare(`SELECT id FROM rooms WHERE line_id = ? AND origin_station_id = ? AND status = 'forming' AND mode = 'now' ORDER BY created_at DESC LIMIT 1`)
      .get(lineId, t.originStationId) as { id: string } | undefined;
    let roomId = existing?.id ?? null;
    if (!roomId) {
      roomId = uid();
      db.prepare(
        `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, mode, meeting_point, created_at, expires_at, seeded)
         VALUES (?, ?, ?, ?, ?, 'any', 'forming', 'now', ?, ?, ?, 0)`,
      ).run(roomId, lineId, t.originStationId, t.originStationName, t.destArea, meetingPointFor(t.originStationId, lineId), now, now + 90 * 60_000);
    }
    note.run(
      uid(), t.userId,
      `${line} is down`,
      `Your usual crew is forming a Right-now ride from ${t.originStationName} to ${t.destArea}, join? [${lineId}]`,
      roomId, now, t.seeded ? 1 : 0,
    );
  }
}

export function notificationsFor(userId: string, now = Date.now()) {
  const rows = getDb()
    .prepare(`SELECT id, kind, title, body, room_id, created_at, read FROM notifications WHERE user_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 10`)
    .all(userId, now - 24 * 3600_000) as Record<string, unknown>[];
  return rows.map((n) => ({
    id: String(n.id),
    kind: String(n.kind),
    title: String(n.title),
    body: String(n.body).replace(/ \[[a-z-]+\]$/, ''),
    roomId: n.room_id ? String(n.room_id) : null,
    createdAt: Number(n.created_at),
    read: Number(n.read) === 1,
  }));
}
export function markNotificationRead(id: string, userId: string) {
  getDb().prepare(`UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?`).run(id, userId);
}

// ---------- presence: who is online and can actually join right now ----------

/** A user counts as ONLINE if the app has seen them in the last 5 minutes. */
export const ONLINE_WINDOW_MS = 5 * 60_000;

export function touchPresence(userId: string, now = Date.now()) {
  getDb().prepare(`UPDATE users SET last_seen_at = ? WHERE id = ?`).run(now, userId);
}

export function isOnline(lastSeenAt: number | null, now = Date.now()): boolean {
  return !!lastSeenAt && now - lastSeenAt <= ONLINE_WINDOW_MS;
}

export interface CrewAvailability {
  crewId: string;
  name: string;
  destArea: string | null;
  lineId: string | null;
  seeded: boolean;
  members: {
    userId: string;
    displayName: string;
    avatar: string | null;
    rating: number | null;
    completedRooms: number;
    online: boolean;
    seeded: boolean;
  }[];
  onlineCount: number;
}

/**
 * Crew-first carpooling: before matching strangers, check whether the people
 * you already ride with are online. Only online members can be invited, since
 * an invitation to someone who is not holding their phone is what leaves three
 * people waiting for a fourth.
 */
export function crewAvailability(userId: string, now = Date.now()): CrewAvailability[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.line_id, c.dest_area, c.seeded FROM crews c JOIN crew_members m ON m.crew_id = c.id WHERE m.user_id = ?`,
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map((c) => {
    const members = (db
      .prepare(
        `SELECT u.id, u.display_name, u.avatar, u.rating_sum, u.rating_count, u.completed_rooms, u.last_seen_at, u.seeded
         FROM crew_members m JOIN users u ON u.id = m.user_id WHERE m.crew_id = ? AND u.id != ?`,
      )
      .all(String(c.id), userId) as Record<string, unknown>[]).map((u) => ({
      userId: String(u.id),
      displayName: String(u.display_name),
      avatar: u.avatar ? String(u.avatar) : null,
      rating: Number(u.rating_count) > 0 ? +(Number(u.rating_sum) / Number(u.rating_count)).toFixed(1) : null,
      completedRooms: Number(u.completed_rooms),
      online: isOnline(u.last_seen_at === null ? null : Number(u.last_seen_at), now),
      seeded: Number(u.seeded) === 1,
    }));
    return {
      crewId: String(c.id),
      name: String(c.name),
      destArea: c.dest_area ? String(c.dest_area) : null,
      lineId: c.line_id ? String(c.line_id) : null,
      seeded: Number(c.seeded) === 1,
      members,
      onlineCount: members.filter((m) => m.online).length,
    };
  });
}

/**
 * Invite the ONLINE members of a crew into a fresh room. They are notified and
 * must join themselves, so "in the room" means they actually said yes, not
 * that we assumed it.
 */
export function inviteCrew(crewId: string, byUserId: string, args: { lineId?: string; stationId?: string; stationName?: string; destArea?: string }, now = Date.now()) {
  const db = getDb();
  const crews = crewAvailability(byUserId, now);
  const crew = crews.find((c) => c.crewId === crewId);
  if (!crew) return { ok: false as const, error: 'not your crew' };
  const online = crew.members.filter((m) => m.online);
  if (online.length === 0) return { ok: false as const, error: 'nobody in this crew is online right now' };

  const lineId = args.lineId ?? crew.lineId ?? 'kelana-jaya';
  const topo = lineTopology(lineId);
  const station =
    (args.stationId && topo?.stations.find((s) => s.stopId === args.stationId)) ||
    topo?.stations[Math.floor((topo.stations.length - 1) / 2)];
  if (!station) return { ok: false as const, error: 'no station' };
  const dest = args.destArea ?? crew.destArea ?? 'City centre';

  const roomId = uid();
  db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, mode, meeting_point, created_at, expires_at, seeded)
     VALUES (?, ?, ?, ?, ?, 'any', 'forming', 'now', ?, ?, ?, 0)`,
  ).run(roomId, lineId, station.stopId, station.name, dest, meetingPointFor(station.stopId, lineId), now, now + 90 * 60_000);
  db.prepare(`INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, 1, ?, ?, 1)`).run(
    roomId, byUserId, dest, now,
  );

  const me = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(byUserId) as { display_name: string } | undefined;
  const note = db.prepare(
    `INSERT INTO notifications (id, user_id, kind, title, body, room_id, created_at, seeded) VALUES (?, ?, 'crew-confirmed', ?, ?, ?, ?, 0)`,
  );
  for (const m of online)
    note.run(
      uid(), m.userId,
      `${me?.display_name ?? 'Someone'} wants to ride`,
      `${station.name} to ${dest}. Join if you are heading that way.`,
      roomId, now,
    );
  return { ok: true as const, roomId, invited: online.length };
}
