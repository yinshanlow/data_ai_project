/**
 * §6.3, "AI notices a stuck train, then asks."
 *
 * There is no vehicle-position feed for KV rail, so a stall is detected from
 * REPORT PATTERNS, before AI-1's full confirmation threshold is reached:
 *   1. >=2 YES reports at the same or adjacent stations within 12 minutes, and
 *   2. no NO reports ("train moving") from stations further down the line in
 *      the same window, and/or
 *   3. wait-time answers escalating across successive reports at one station.
 *
 * When the pattern crosses threshold, the app pushes the yes/no question to
 * users known to be on or near the line, profile "usual line" matches, plus
 * devices that reported on this line recently, instead of waiting for them to
 * open the app. Each trigger is logged in push_polls with its reason and
 * target list, so the loop is auditable.
 */
import { getDb, uid } from '../db.ts';
import { lineTopology, hopDistance } from '../topology.ts';

const WINDOW_MIN = 12;
const COOLDOWN_MIN = 30;

const WAIT_ORDER: Record<string, number> = { '<5': 0, '5-15': 1, '15-30': 2, '30+': 3 };

export interface StallCheck {
  stalled: boolean;
  reason: string | null;
}

export function detectStall(lineId: string, now = Date.now()): StallCheck {
  const topo = lineTopology(lineId);
  if (!topo) return { stalled: false, reason: null };
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT station_id, station_name, is_delayed, wait_band, device_id, created_at
       FROM reports WHERE line_id = ? AND created_at >= ? ORDER BY created_at ASC`,
    )
    .all(lineId, now - WINDOW_MIN * 60_000) as {
    station_id: string;
    station_name: string;
    is_delayed: number;
    wait_band: string | null;
    device_id: string;
    created_at: number;
  }[];

  const yes = rows.filter((r) => r.is_delayed === 1);
  const no = rows.filter((r) => r.is_delayed === 0);
  if (yes.length < 2) return { stalled: false, reason: null };

  // Pattern 1: >=2 YES at same/adjacent stations from distinct devices.
  let pair: [typeof yes[0], typeof yes[0]] | null = null;
  outer: for (let i = 0; i < yes.length; i++) {
    for (let j = i + 1; j < yes.length; j++) {
      if (yes[i].device_id === yes[j].device_id) continue;
      if (hopDistance(topo, yes[i].station_id, yes[j].station_id) <= 1) {
        pair = [yes[i], yes[j]];
        break outer;
      }
    }
  }

  // Pattern 3: escalating waits at one station (any device order, by time).
  let escalating: string | null = null;
  const byStation = new Map<string, typeof yes>();
  for (const r of yes) {
    if (!byStation.has(r.station_id)) byStation.set(r.station_id, []);
    byStation.get(r.station_id)!.push(r);
  }
  for (const [sid, rs] of byStation) {
    const bands = rs.filter((r) => r.wait_band).map((r) => WAIT_ORDER[r.wait_band!] ?? 0);
    if (bands.length >= 2 && bands[bands.length - 1] > bands[0]) {
      escalating = rs[0].station_name;
      break;
    }
  }

  if (!pair && !escalating) return { stalled: false, reason: null };

  // Pattern 2 (veto): NO reports further down the line in the window mean
  // trains ARE progressing, weigh against, require the pair AND escalation.
  const anchor = pair ? pair[0].station_id : yes[0].station_id;
  const onwardNo = no.filter((r) => {
    const d = hopDistance(topo, anchor, r.station_id);
    return Number.isFinite(d) && d >= 2;
  });
  if (onwardNo.length > 0 && !(pair && escalating)) {
    return { stalled: false, reason: null };
  }

  const reasons: string[] = [];
  if (pair)
    reasons.push(
      pair[0].station_id === pair[1].station_id
        ? `2+ delay reports at ${pair[0].station_name} within ${WINDOW_MIN} min from distinct devices`
        : `2+ delay reports at adjacent stations (${pair[0].station_name}, ${pair[1].station_name}) within ${WINDOW_MIN} min from distinct devices`,
    );
  if (escalating) reasons.push(`wait times escalating across successive reports at ${escalating}`);
  reasons.push(
    onwardNo.length === 0
      ? 'no onward-progress reports from stations further down the line'
      : `${onwardNo.length} onward-progress report(s) weighed against`,
  );
  return { stalled: true, reason: reasons.join('; ') };
}

/**
 * Trigger the push poll if a stall is detected and no poll was already sent
 * for this line in the last 30 minutes. Returns the poll if created.
 * Targeting: users whose Tier-2 "usual lines" include this line, plus devices
 * that reported on this line in the last 7 days (Tier-3 habitual signal).
 */
export function maybeTriggerPushPoll(lineId: string, now = Date.now()) {
  const db = getDb();
  const recent = db
    .prepare(`SELECT id FROM push_polls WHERE line_id = ? AND triggered_at >= ? LIMIT 1`)
    .get(lineId, now - COOLDOWN_MIN * 60_000);
  if (recent) return null;

  const check = detectStall(lineId, now);
  if (!check.stalled) return null;

  const profileTargets = db
    .prepare(`SELECT id FROM users WHERE usual_lines LIKE ?`)
    .all(`%"${lineId}"%`) as { id: string }[];
  const deviceTargets = db
    .prepare(`SELECT DISTINCT device_id FROM reports WHERE line_id = ? AND created_at >= ?`)
    .all(lineId, now - 7 * 24 * 3600_000) as { device_id: string }[];
  const targets = [
    ...profileTargets.map((u) => `user:${u.id}`),
    ...deviceTargets.map((d) => `device:${d.device_id}`),
  ];

  const poll = {
    id: uid(),
    lineId,
    reason: check.reason!,
    triggeredAt: now,
    targets,
  };
  db.prepare(
    `INSERT INTO push_polls (id, line_id, reason, triggered_at, target_user_ids, seeded) VALUES (?, ?, ?, ?, ?, 0)`,
  ).run(poll.id, lineId, poll.reason, now, JSON.stringify(targets));
  return poll;
}

/** Active poll (last 30 min) targeting this device, if any. */
export function activePollFor(deviceId: string, now = Date.now()) {
  const db = getDb();
  const rows = db
    .prepare(`SELECT id, line_id, reason, triggered_at, target_user_ids FROM push_polls WHERE triggered_at >= ? ORDER BY triggered_at DESC`)
    .all(now - COOLDOWN_MIN * 60_000) as Record<string, unknown>[];
  for (const r of rows) {
    const targets = JSON.parse(String(r.target_user_ids)) as string[];
    if (targets.includes(`device:${deviceId}`)) {
      return { id: String(r.id), lineId: String(r.line_id), reason: String(r.reason), triggeredAt: Number(r.triggered_at) };
    }
  }
  return null;
}
