import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { crewAvailability, inviteCrew, touchPresence } from '@/lib/regular';

export const dynamic = 'force-dynamic';

function me(deviceId: string) {
  return getDb().prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
}

export function GET(req: Request) {
  const url = new URL(req.url);
  const user = me(url.searchParams.get('device') ?? '');
  if (!user) return NextResponse.json({ crews: [] });
  touchPresence(user.id);
  return NextResponse.json({ crews: crewAvailability(user.id) });
}

/** One tap: ride again with a saved crew (v3 §7.2 My crew). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const user = me(body?.deviceId ?? '');
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  const r = inviteCrew(String(body.crewId), user.id, {
    lineId: body.lineId ? String(body.lineId) : undefined,
    stationId: body.stationId ? String(body.stationId) : undefined,
    destArea: body.destArea ? String(body.destArea) : undefined,
  });
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
