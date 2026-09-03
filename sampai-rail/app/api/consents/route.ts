import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Granular consent (§8): 'profile' | 'location' | 'history', per device. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { deviceId, key, granted } = body ?? {};
  if (!deviceId || !['profile', 'location', 'history'].includes(key) || typeof granted !== 'boolean')
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const db = getDb();
  db.prepare(
    `INSERT INTO consents (device_id, consent_key, granted, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(device_id, consent_key) DO UPDATE SET granted = excluded.granted, updated_at = excluded.updated_at`,
  ).run(deviceId, key, granted ? 1 : 0, Date.now());
  return NextResponse.json({ ok: true });
}
