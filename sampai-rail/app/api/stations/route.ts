import { NextResponse } from 'next/server';
import { lineTopology } from '@/lib/topology';
import { lineById } from '@/lib/lines';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const url = new URL(req.url);
  const lineId = url.searchParams.get('line') ?? '';
  if (!lineById(lineId)) return NextResponse.json({ error: 'unknown line' }, { status: 400 });
  const topo = lineTopology(lineId);
  if (!topo) {
    return NextResponse.json({
      available: false,
      reason: 'No GTFS topology for this line (feed not downloaded, or line not in the Prasarana feed).',
    });
  }
  return NextResponse.json({
    available: true,
    stations: topo.stations.map((s) => ({ stopId: s.stopId, name: s.name, lat: s.lat, lon: s.lon })),
  });
}
