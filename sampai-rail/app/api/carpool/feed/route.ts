import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { groupFeed, joinFeedRide, postRideToGroup, myGroupIds } from '@/lib/groups';
import { lineTopology, meetingPointFor } from '@/lib/topology';

export const dynamic = 'force-dynamic';

function me(deviceId: string) {
  return getDb().prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
}

/** The group feed, the carpool front door (v4 §7.1b). Members-only rides. */
export function GET(req: Request) {
  const url = new URL(req.url);
  const user = me(url.searchParams.get('device') ?? '');
  if (!user) return NextResponse.json({ feed: [], groupCount: 0 });
  return NextResponse.json({ feed: groupFeed(user.id), groupCount: myGroupIds(user.id).length });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const user = me(body?.deviceId ?? '');
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  if (body.action === 'join') {
    const r = joinFeedRide(String(body.roomId), user.id, Math.max(1, Math.min(4, Number(body.groupSize) || 1)));
    return NextResponse.json(r.ok ? { ...r, roomId: body.roomId } : r, { status: r.ok ? 200 : 400 });
  }
  if (body.action === 'post') {
    const station = lineTopology(String(body.lineId))?.stations.find((s) => s.stopId === body.stationId);
    if (!station) return NextResponse.json({ error: 'unknown station' }, { status: 400 });
    const dest = String(body.destArea ?? '').trim();
    if (dest.length < 2) return NextResponse.json({ error: 'destination required' }, { status: 400 });
    const r = postRideToGroup({
      userId: user.id, groupId: String(body.groupId), lineId: String(body.lineId),
      stationId: station.stopId, stationName: station.name, destArea: dest,
      groupSize: Math.max(1, Math.min(4, Number(body.groupSize) || 1)),
      departMode: body.departMode === 'at' ? 'at' : 'now',
      departAt: body.departAt ? Number(body.departAt) : null,
      meetingPoint: meetingPointFor(station.stopId, String(body.lineId)),
    });
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}
