import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { recurringTripsFor, saveRecurringTrip, setTripPaused, deleteTrip, batchMatch } from '@/lib/regular';
import { lineTopology } from '@/lib/topology';
import { lineById } from '@/lib/lines';
import { syncLineRegulars } from '@/lib/groups';

export const dynamic = 'force-dynamic';

function me(deviceId: string) {
  return getDb().prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
}

export function GET(req: Request) {
  const url = new URL(req.url);
  const user = me(url.searchParams.get('device') ?? '');
  if (!user) return NextResponse.json({ trips: [] });
  return NextResponse.json({ trips: recurringTripsFor(user.id) });
}

/** Create / pause / delete / match, Regular mode (v3 §7.2A). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const user = me(body?.deviceId ?? '');
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  const action = body.action ?? 'create';

  if (action === 'create') {
    const { lineId, stationId, destArea, days, windowStart, windowEnd } = body;
    if (!lineById(lineId)) return NextResponse.json({ error: 'unknown line' }, { status: 400 });
    const station = lineTopology(lineId)?.stations.find((s) => s.stopId === stationId);
    if (!station) return NextResponse.json({ error: 'unknown station' }, { status: 400 });
    if (!/^[1-7]{1,7}$/.test(String(days))) return NextResponse.json({ error: 'bad days' }, { status: 400 });
    if (!/^\d{2}:\d{2}$/.test(String(windowStart)) || !/^\d{2}:\d{2}$/.test(String(windowEnd)))
      return NextResponse.json({ error: 'bad window' }, { status: 400 });
    const dest = String(destArea ?? '').trim().slice(0, 80);
    if (dest.length < 2) return NextResponse.json({ error: 'destination required' }, { status: 400 });
    const id = saveRecurringTrip({
      userId: user.id, lineId, originStationId: station.stopId, originStationName: station.name,
      destArea: dest, days: String(days), windowStart, windowEnd,
    });
    syncLineRegulars(user.id); // auto-membership of the line-regulars group (v4 §7.1b)
    return NextResponse.json({ ok: true, id });
  }
  if (action === 'pause' || action === 'resume') {
    setTripPaused(String(body.tripId), user.id, action === 'pause');
    return NextResponse.json({ ok: true });
  }
  if (action === 'delete') {
    deleteTrip(String(body.tripId), user.id);
    return NextResponse.json({ ok: true });
  }
  if (action === 'match') {
    const r = batchMatch(String(body.tripId));
    return NextResponse.json({ ok: true, ...r });
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}
