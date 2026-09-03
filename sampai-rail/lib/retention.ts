/**
 * PDPA retention limits, enforced in code, not in a policy page (§8):
 *  - room chat + membership: purged 24h after the room closes
 *  - device identifier on reports: nulled after 90 days (the report itself,
 *    station + line + time, is retained as the research dataset)
 *  - expired OTPs: purged after 10 minutes
 * Runs as a sweep piggybacked on API traffic, throttled to once per 10 min.
 */
import { getDb } from './db.ts';

const g = globalThis as unknown as { __sampaiLastSweep?: number };

export function runRetention(now = Date.now()): void {
  if (g.__sampaiLastSweep && now - g.__sampaiLastSweep < 10 * 60_000) return;
  g.__sampaiLastSweep = now;
  const db = getDb();

  // close out expired rooms first (90-minute lifetime, §7.5)
  db.prepare(
    `UPDATE rooms SET status = 'expired', closed_at = ? WHERE status IN ('forming', 'departing') AND expires_at < ?`,
  ).run(now, now);

  // chat + membership purge 24h after close
  const closed = db
    .prepare(`SELECT id FROM rooms WHERE closed_at IS NOT NULL AND closed_at < ?`)
    .all(now - 24 * 3600_000) as { id: string }[];
  for (const r of closed) {
    db.prepare(`DELETE FROM messages WHERE room_id = ?`).run(r.id);
    db.prepare(`DELETE FROM room_members WHERE room_id = ?`).run(r.id);
  }

  // device IDs age off reports after 90 days
  db.prepare(`UPDATE reports SET device_id = 'purged' WHERE device_id != 'purged' AND created_at < ?`).run(
    now - 90 * 24 * 3600_000,
  );

  db.prepare(`DELETE FROM otps WHERE created_at < ?`).run(now - 10 * 60_000);
}
