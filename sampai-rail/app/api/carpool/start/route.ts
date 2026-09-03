import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { startRide } from '@/lib/groups';
import { upsertSeeker } from '@/lib/carpool';
import { lineTopology, meetingPointFor } from '@/lib/topology';
import { lineById } from '@/lib/lines';

export const dynamic = 'force-dynamic';

/**
 * The merged "Start a ride" action: creates the room, posts it to every group
 * the user belongs to, AND registers them as a seeker so AI matching runs at
 * the same time. The user picks a destination, not a distribution strategy.
 */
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
  if (!lineById(String(lineId))) return NextResponse.json({ error: 'unknown line' }, { status: 400 });
  const station = lineTopology(String(lineId))?.stations.find((s) => s.stopId === stationId);
  if (!station) return NextResponse.json({ error: 'unknown station' }, { status: 400 });
  const dest = String(destArea ?? '').trim();
  if (dest.length < 2) return NextResponse.json({ error: 'destination area required' }, { status: 400 });
  const size = Math.max(1, Math.min(4, Number(groupSize) || 1));

  const r = startRide({
    userId: String(user.id), lineId: String(lineId), stationId: station.stopId,
    stationName: station.name, destArea: dest, groupSize: size, roomPref: pref,
    meetingPoint: meetingPointFor(station.stopId, String(lineId)),
  });

  // Same action engages the matcher, so strangers on this line are proposed too.
  upsertSeeker({
    userId: String(user.id), lineId: String(lineId), stationId: station.stopId,
    stationName: station.name, destArea: dest, groupSize: size, roomPref: pref,
  });

  return NextResponse.json(r);
}
