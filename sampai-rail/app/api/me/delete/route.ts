import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * "Delete my account" (§8), a working button. Deletes the account row
 * (including full legal name), room memberships, messages, consents, OTPs and
 * device stats. Reports are anonymised (device link severed) rather than
 * deleted: station+line+time is the research dataset and holds no personal
 * data once unlinked, this is stated in PRIVACY.md.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { deviceId } = body ?? {};
  if (!deviceId) return NextResponse.json({ error: 'deviceId required' }, { status: 400 });
  const db = getDb();
  const user = db.prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
  if (user) {
    db.prepare(`DELETE FROM messages WHERE user_id = ?`).run(user.id);
    db.prepare(`DELETE FROM room_members WHERE user_id = ?`).run(user.id);
    db.prepare(`DELETE FROM match_decisions WHERE seeker_id = ? OR candidate_id = ?`).run(user.id, user.id);
    db.prepare(`DELETE FROM ratings WHERE from_user = ? OR to_user = ?`).run(user.id, user.id);
    db.prepare(`DELETE FROM users WHERE id = ?`).run(user.id);
  }
  db.prepare(`DELETE FROM consents WHERE device_id = ?`).run(deviceId);
  db.prepare(`DELETE FROM otps WHERE device_id = ?`).run(deviceId);
  db.prepare(`DELETE FROM device_stats WHERE device_id = ?`).run(deviceId);
  db.prepare(`UPDATE reports SET device_id = 'deleted' WHERE device_id = ?`).run(deviceId);
  return NextResponse.json({ ok: true });
}
