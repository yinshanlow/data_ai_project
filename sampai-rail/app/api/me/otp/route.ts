import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Phone verification (§8 Tier 1). No SMS provider exists in this prototype, so
 * the OTP is returned in the response and shown in the UI with an explicit
 * "demo" label, the verification logic (code match, 10-min expiry, verified
 * flag) is exactly what production would run behind an SMS gateway.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { deviceId, phone, code } = body ?? {};
  if (!deviceId) return NextResponse.json({ error: 'deviceId required' }, { status: 400 });
  const db = getDb();

  if (code !== undefined) {
    // verify step
    const row = db.prepare(`SELECT phone, code, created_at FROM otps WHERE device_id = ?`).get(deviceId) as
      | { phone: string; code: string; created_at: number }
      | undefined;
    if (!row || Date.now() - row.created_at > 10 * 60_000)
      return NextResponse.json({ error: 'expired', message: 'Code expired, request a new one.' }, { status: 400 });
    if (String(code).trim() !== row.code) return NextResponse.json({ error: 'wrong_code' }, { status: 400 });
    db.prepare(`UPDATE users SET phone = ?, phone_verified = 1 WHERE device_id = ?`).run(row.phone, deviceId);
    db.prepare(`DELETE FROM otps WHERE device_id = ?`).run(deviceId);
    return NextResponse.json({ ok: true, verified: true });
  }

  // request step
  if (!phone || !/^\+?6?0?1[0-9][- ]?[0-9]{3,4}[- ]?[0-9]{4}$/.test(String(phone).trim()))
    return NextResponse.json({ error: 'bad_phone', message: 'Enter a Malaysian mobile number, e.g. 012-345 6789.' }, { status: 400 });
  const user = db.prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId);
  if (!user) return NextResponse.json({ error: 'no_profile' }, { status: 400 });
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare(
    `INSERT INTO otps (device_id, phone, code, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(device_id) DO UPDATE SET phone = excluded.phone, code = excluded.code, created_at = excluded.created_at`,
  ).run(deviceId, String(phone).trim(), otp, Date.now());
  // demoCode is returned because there is no SMS gateway, labelled in the UI.
  return NextResponse.json({ ok: true, demoCode: otp });
}
