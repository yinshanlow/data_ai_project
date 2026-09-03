import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { lineTopology } from '@/lib/topology';
import { upsertSeeker } from '@/lib/carpool';

export const dynamic = 'force-dynamic';

/** The three questions (§7.3), nothing more. Gates re-checked server-side. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { deviceId, lineId, stationId, destArea, groupSize, roomPref } = body ?? {};
  if (!deviceId) return NextResponse.json({ error: 'deviceId required' }, { status: 400 });
  const db = getDb();
  const user = db.prepare(`SELECT * FROM users WHERE device_id = ?`).get(deviceId) as Record<string, unknown> | undefined;
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  if (Number(user.phone_verified) !== 1) return NextResponse.json({ error: 'phone_required' }, { status: 403 });
  if (!user.gender) return NextResponse.json({ error: 'gender_required' }, { status: 403 });
  const pref = roomPref === 'women' ? 'women' : 'any';
  if (pref === 'women' && user.gender !== 'woman')
    return NextResponse.json({ error: 'women_only_rooms_require_woman' }, { status: 403 });

  // v3 §7.2: carpool is ALWAYS available, a disruption amplifies it, never
  // unlocks it. (The v2 gate that lived here was removed in the v3 pivot.)
  const topo = lineTopology(String(lineId));
  const station = topo?.stations.find((s) => s.stopId === stationId);
  if (!station) return NextResponse.json({ error: 'unknown station' }, { status: 400 });
  const dest = String(destArea ?? '').trim().slice(0, 80);
  if (dest.length < 2) return NextResponse.json({ error: 'destination area required' }, { status: 400 });
  const size = Math.max(1, Math.min(4, Number(groupSize) || 1));

  upsertSeeker({
    userId: String(user.id), lineId: String(lineId), stationId: station.stopId,
    stationName: station.name, destArea: dest, groupSize: size, roomPref: pref,
  });
  return NextResponse.json({ ok: true });
}
