/**
 * Groups (v4 §7.1b), the organising primitive, borrowed from Flyte and
 * credited in DECISIONS.md. A ride is posted into a group; its feed is
 * visible to that group's members only. Trust comes from belonging, and
 * cold-start happens one group at a time (campus first, events strongest).
 *
 * Verification honesty: campus/employer groups verify by EMAIL DOMAIN, the
 * strongest genuinely enforceable gate. In this prototype the confirmation
 * code is shown on screen (no SMTP), clearly labelled; the matching logic
 * (domain must equal the group's registered domain) is exactly production's.
 * Everything else Flyte lacks, ratings, completion history, women-only,
 * share-my-trip, report-and-block, stays layered ON TOP of groups (§7.7).
 */
import { getDb, uid } from './db.ts';

export interface Group {
  id: string;
  name: string;
  type: 'campus' | 'employer' | 'neighbourhood' | 'line' | 'event';
  description: string | null;
  domain: string | null;
  lineId: string | null;
  eventEndsAt: number | null;
  status: 'pending' | 'active' | 'archived';
  seeded: boolean;
  memberCount: number;
  isMember?: boolean;
  domainVerified?: boolean;
}

function mapGroup(r: Record<string, unknown>, memberCount = 0): Group {
  return {
    id: String(r.id),
    name: String(r.name),
    type: String(r.type) as Group['type'],
    description: r.description ? String(r.description) : null,
    domain: r.domain ? String(r.domain) : null,
    lineId: r.line_id ? String(r.line_id) : null,
    eventEndsAt: r.event_ends_at ? Number(r.event_ends_at) : null,
    status: String(r.status) as Group['status'],
    seeded: Number(r.seeded) === 1,
    memberCount,
  };
}

/** Auto-archive expired event groups (time-boxed by design). */
export function archiveExpiredEvents(now = Date.now()) {
  getDb().prepare(`UPDATE groups SET status = 'archived' WHERE type = 'event' AND event_ends_at IS NOT NULL AND event_ends_at < ? AND status = 'active'`).run(now);
}

export function listGroups(userId: string | null, now = Date.now()): Group[] {
  archiveExpiredEvents(now);
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM groups WHERE status IN ('active', 'pending') ORDER BY created_at ASC`).all() as Record<string, unknown>[];
  return rows.map((r) => {
    const count = (db.prepare(`SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?`).get(String(r.id)) as { n: number }).n;
    const g = mapGroup(r, count);
    if (userId) {
      const m = db.prepare(`SELECT domain_verified FROM group_members WHERE group_id = ? AND user_id = ?`).get(g.id, userId) as
        | { domain_verified: number }
        | undefined;
      g.isMember = !!m;
      g.domainVerified = m ? m.domain_verified === 1 : false;
    }
    return g;
  });
}

export function myGroupIds(userId: string): string[] {
  return (getDb().prepare(`SELECT group_id FROM group_members WHERE user_id = ?`).all(userId) as { group_id: string }[]).map((r) => r.group_id);
}

/** Group creation goes to an admin review queue (Flyte vets theirs too). */
export function createGroup(args: {
  userId: string;
  name: string;
  type: Group['type'];
  description?: string;
  domain?: string;
  eventEndsAt?: number;
}): string {
  const id = uid();
  getDb()
    .prepare(
      `INSERT INTO groups (id, name, type, description, domain, event_ends_at, status, created_by, created_at, seeded)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, 0)`,
    )
    .run(id, args.name.slice(0, 60), args.type, args.description?.slice(0, 200) ?? null,
      args.domain?.toLowerCase() ?? null, args.eventEndsAt ?? null, args.userId, Date.now());
  return id;
}

/** Prototype admin queue: approve a pending group (labelled as such in UI; see LIMITATIONS.md). */
export function approveGroup(groupId: string) {
  getDb().prepare(`UPDATE groups SET status = 'active' WHERE id = ? AND status = 'pending'`).run(groupId);
}

/**
 * Join. Open types (neighbourhood/line/event) join directly. Domain types
 * (campus/employer) join unverified=false only via verifyEmail below.
 */
export function joinGroup(groupId: string, userId: string): { ok: boolean; needsDomain: boolean } {
  const db = getDb();
  const g = db.prepare(`SELECT type, domain, status FROM groups WHERE id = ?`).get(groupId) as
    | { type: string; domain: string | null; status: string }
    | undefined;
  if (!g || g.status !== 'active') return { ok: false, needsDomain: false };
  if ((g.type === 'campus' || g.type === 'employer') && g.domain) return { ok: false, needsDomain: true };
  db.prepare(`INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at, domain_verified) VALUES (?, ?, ?, 0)`).run(groupId, userId, Date.now());
  return { ok: true, needsDomain: false };
}

/** Step 1: request a code for a domain-gated group. Returns demo code (no SMTP, labelled in UI). */
export function requestEmailVerification(groupId: string, userId: string, email: string): { ok: boolean; error?: string; demoCode?: string } {
  const db = getDb();
  const g = db.prepare(`SELECT domain, status FROM groups WHERE id = ?`).get(groupId) as { domain: string | null; status: string } | undefined;
  if (!g || g.status !== 'active' || !g.domain) return { ok: false, error: 'not a domain-verified group' };
  const m = email.trim().toLowerCase().match(/^[^@\s]+@([^@\s]+)$/);
  if (!m) return { ok: false, error: 'invalid email' };
  if (m[1] !== g.domain) return { ok: false, error: `email domain must be @${g.domain}` };
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare(
    `INSERT INTO email_verifications (user_id, group_id, email, code, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, group_id) DO UPDATE SET email = excluded.email, code = excluded.code, created_at = excluded.created_at`,
  ).run(userId, groupId, email.trim().toLowerCase(), code, Date.now());
  return { ok: true, demoCode: code };
}

/** Step 2: confirm the code → membership with domain_verified = 1. */
export function confirmEmailVerification(groupId: string, userId: string, code: string): { ok: boolean; error?: string } {
  const db = getDb();
  const row = db.prepare(`SELECT code, created_at FROM email_verifications WHERE user_id = ? AND group_id = ?`).get(userId, groupId) as
    | { code: string; created_at: number }
    | undefined;
  if (!row || Date.now() - row.created_at > 15 * 60_000) return { ok: false, error: 'code expired' };
  if (String(code).trim() !== row.code) return { ok: false, error: 'wrong code' };
  db.prepare(`DELETE FROM email_verifications WHERE user_id = ? AND group_id = ?`).run(userId, groupId);
  db.prepare(
    `INSERT INTO group_members (group_id, user_id, joined_at, domain_verified) VALUES (?, ?, ?, 1)
     ON CONFLICT(group_id, user_id) DO UPDATE SET domain_verified = 1`,
  ).run(groupId, userId, Date.now());
  return { ok: true };
}

export function leaveGroup(groupId: string, userId: string) {
  getDb().prepare(`DELETE FROM group_members WHERE group_id = ? AND user_id = ?`).run(groupId, userId);
}

/**
 * "Line regulars" groups derive automatically from saved recurring trips
 * (v4 §7.1b table), no manual join needed; saving a trip on a line adds you.
 */
export function syncLineRegulars(userId: string, now = Date.now()) {
  const db = getDb();
  const lines = (db.prepare(`SELECT DISTINCT line_id FROM recurring_trips WHERE user_id = ? AND paused = 0`).all(userId) as { line_id: string }[]).map((r) => r.line_id);
  for (const lineId of lines) {
    let g = db.prepare(`SELECT id FROM groups WHERE type = 'line' AND line_id = ?`).get(lineId) as { id: string } | undefined;
    if (!g) {
      const id = uid();
      db.prepare(
        `INSERT INTO groups (id, name, type, description, line_id, status, created_at, seeded)
         VALUES (?, ?, 'line', 'Auto-derived from saved recurring trips on this line.', ?, 'active', ?, 0)`,
      ).run(id, `${lineId} morning crowd`, lineId, now);
      g = { id };
    }
    db.prepare(`INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at, domain_verified) VALUES (?, ?, ?, 0)`).run(g.id, userId, now);
  }
}

// ---------- the group feed (the front door, v4 §7.1b) ----------

export interface FeedRide {
  roomId: string;
  lineId: string;
  groupId: string;
  groupName: string;
  destArea: string;
  originStationName: string;
  mode: string;
  status: string;
  departMode: string | null;
  departAt: number | null;
  occupancy: number;
  seatsLeft: number;
  seeded: boolean;
  members: { displayName: string; avatar: string | null; rating: number | null }[];
}

/** Rides forming in MY groups, visible to members only (the Flyte rule). */
export function groupFeed(userId: string, now = Date.now()): FeedRide[] {
  const db = getDb();
  const gids = myGroupIds(userId);
  if (gids.length === 0) return [];
  const rooms = db
    .prepare(
      `SELECT DISTINCT r.*, g.name AS group_name
       FROM rooms r
       JOIN room_groups rg ON rg.room_id = r.id
       JOIN groups g ON g.id = rg.group_id
       WHERE rg.group_id IN (${gids.map(() => '?').join(',')}) AND r.status IN ('forming', 'departing') AND r.expires_at > ?
       ORDER BY r.created_at DESC LIMIT 20`,
    )
    .all(...gids, now) as Record<string, unknown>[];
  return rooms.map((r) => {
    const members = db
      .prepare(
        `SELECT u.display_name, u.avatar, u.rating_sum, u.rating_count, m.group_size FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ?`,
      )
      .all(String(r.id)) as Record<string, unknown>[];
    const occ = members.reduce((s, m) => s + Number(m.group_size), 0);
    return {
      roomId: String(r.id),
      lineId: String(r.line_id),
      groupId: String(r.group_id ?? ''),
      groupName: String(r.group_name),
      destArea: String(r.dest_area),
      originStationName: String(r.origin_station_name),
      mode: String(r.mode),
      status: String(r.status),
      departMode: r.depart_mode ? String(r.depart_mode) : null,
      departAt: r.depart_at ? Number(r.depart_at) : null,
      occupancy: occ,
      seatsLeft: Math.max(0, 4 - occ),
      seeded: Number(r.seeded) === 1,
      members: members.map((m) => ({
        displayName: String(m.display_name),
        avatar: m.avatar ? String(m.avatar) : null,
        rating: Number(m.rating_count) > 0 ? +(Number(m.rating_sum) / Number(m.rating_count)).toFixed(1) : null,
      })),
    };
  });
}

/**
 * One-tap join from the feed (v4 DoD 8a2). Posting a ride to a group is an
 * open invitation to that group, so feed joins skip mutual accept by design
 * (the Tinder flow with mutual accept remains for stranger matching).
 * Documented in DECISIONS.md.
 */
export function joinFeedRide(roomId: string, userId: string, groupSize = 1, now = Date.now()): { ok: boolean; error?: string } {
  const db = getDb();
  const room = db.prepare(`SELECT group_id, status, dest_area FROM rooms WHERE id = ?`).get(roomId) as
    | { group_id: string | null; status: string; dest_area: string }
    | undefined;
  if (!room || !['forming', 'departing'].includes(room.status)) return { ok: false, error: 'room closed' };
  // Two ways in, both consensual: you share a group with the ride (it was
  // posted to you), or a member of the room invited you personally.
  const mine = myGroupIds(userId);
  const shared = (db.prepare(`SELECT group_id FROM room_groups WHERE room_id = ?`).all(roomId) as { group_id: string }[]).some((g) =>
    mine.includes(g.group_id),
  );
  const invited = !!db
    .prepare(`SELECT 1 FROM match_decisions WHERE candidate_id = ? AND room_id = ? AND decision = 'accept'`)
    .get(userId, roomId);
  if (!shared && !invited) return { ok: false, error: 'members of the group, or invited people, only' };
  const occ = (db.prepare(`SELECT COALESCE(SUM(group_size),0) AS n FROM room_members WHERE room_id = ?`).get(roomId) as { n: number }).n;
  if (occ + groupSize > 4) return { ok: false, error: 'car is full' };
  db.prepare(
    `INSERT OR IGNORE INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, ?, ?, ?, 0)`,
  ).run(roomId, userId, groupSize, room.dest_area, now);
  return { ok: true };
}

/** Post a ride into a group (feed supply side). */
export function postRideToGroup(args: {
  userId: string;
  groupId: string;
  lineId: string;
  stationId: string;
  stationName: string;
  destArea: string;
  groupSize: number;
  departMode: 'now' | 'at';
  departAt: number | null;
  meetingPoint: string;
}): { ok: boolean; roomId?: string; error?: string } {
  const db = getDb();
  if (!myGroupIds(args.userId).includes(args.groupId)) return { ok: false, error: 'join the group first' };
  const now = Date.now();
  const roomId = uid();
  db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, mode, group_id, depart_mode, depart_at, meeting_point, created_at, expires_at, seeded)
     VALUES (?, ?, ?, ?, ?, 'any', 'forming', 'now', ?, ?, ?, ?, ?, ?, 0)`,
  ).run(
    roomId, args.lineId, args.stationId, args.stationName, args.destArea.slice(0, 80), args.groupId,
    args.departMode, args.departAt, args.meetingPoint, now, now + 90 * 60_000,
  );
  db.prepare(`INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, ?, ?, ?, 1)`).run(
    roomId, args.userId, args.groupSize, args.destArea.slice(0, 80), now,
  );
  db.prepare(`INSERT OR IGNORE INTO room_groups (room_id, group_id) VALUES (?, ?)`).run(roomId, args.groupId);
  return { ok: true, roomId };
}

/**
 * Start a ride (the merged flow). One action, because "post to my group" and
 * "let the AI find people" were never a decision a commuter should have to
 * make: the ride is posted to EVERY group the creator belongs to (members can
 * one-tap join, they are already trusted) and the creator is registered as a
 * seeker so the matcher proposes compatible strangers at the same time. Both
 * paths still end in mutual consent: group members choose to join, strangers
 * are invited and choose to accept.
 */
export function startRide(args: {
  userId: string;
  lineId: string;
  stationId: string;
  stationName: string;
  destArea: string;
  groupSize: number;
  roomPref: 'any' | 'women';
  meetingPoint: string;
}): { ok: true; roomId: string; groupIds: string[]; visibleTo: number } {
  const db = getDb();
  const now = Date.now();
  const roomId = uid();
  db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, mode, depart_mode, meeting_point, created_at, expires_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, 'forming', 'now', 'now', ?, ?, ?, 0)`,
  ).run(
    roomId, args.lineId, args.stationId, args.stationName, args.destArea.slice(0, 80),
    args.roomPref === 'women' ? 'women' : 'any', args.meetingPoint, now, now + 90 * 60_000,
  );
  db.prepare(`INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, ?, ?, ?, 1)`).run(
    roomId, args.userId, args.groupSize, args.destArea.slice(0, 80), now,
  );
  const groupIds = myGroupIds(args.userId);
  const ins = db.prepare(`INSERT OR IGNORE INTO room_groups (room_id, group_id) VALUES (?, ?)`);
  for (const g of groupIds) ins.run(roomId, g);

  // How many people can already see it (group members other than me).
  const visibleTo = groupIds.length
    ? (db
        .prepare(
          `SELECT COUNT(DISTINCT user_id) AS n FROM group_members WHERE group_id IN (${groupIds.map(() => '?').join(',')}) AND user_id != ?`,
        )
        .get(...groupIds, args.userId) as { n: number }).n
    : 0;
  return { ok: true, roomId, groupIds, visibleTo };
}
