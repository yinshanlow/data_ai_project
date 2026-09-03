import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { notificationsFor, markNotificationRead } from '@/lib/regular';

export const dynamic = 'force-dynamic';

function me(deviceId: string) {
  return getDb().prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
}

export function GET(req: Request) {
  const url = new URL(req.url);
  const user = me(url.searchParams.get('device') ?? '');
  if (!user) return NextResponse.json({ notifications: [] });
  return NextResponse.json({ notifications: notificationsFor(user.id) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const user = me(body?.deviceId ?? '');
  if (!user) return NextResponse.json({ error: 'no user' }, { status: 403 });
  markNotificationRead(String(body.id), user.id);
  return NextResponse.json({ ok: true });
}
