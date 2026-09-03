import { NextResponse } from 'next/server';
import { loadStops } from '@/lib/gtfs';
import { lineTopology } from '@/lib/topology';
import { GTFS_LINES, lineById } from '@/lib/lines';
import { stationTimetables, nearbyBusStops } from '@/lib/schedule';
import { computeLineStatus } from '@/lib/status';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const stop = loadStops().find((s) => s.stopId === id);
  if (!stop) return NextResponse.json({ error: 'unknown station' }, { status: 404 });

  const lines = GTFS_LINES.filter((l) => lineTopology(l.id)?.stations.some((s) => s.stopId === id));
  const norm = (n: string) => n.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  // Interchanges: same-name stations on OTHER lines (feed has no transfers.txt).
  const interchanges = loadStops()
    .filter((s) => s.stopId !== id && norm(s.name) === norm(stop.name))
    .map((s) => {
      const line = GTFS_LINES.find((l) => lineTopology(l.id)?.stations.some((x) => x.stopId === s.stopId));
      return line ? { stopId: s.stopId, lineId: line.id, lineName: line.nameEn, shortName: line.shortName } : null;
    })
    .filter(Boolean);

  // What commuters reported here, the point of tapping a station.
  const reports = (getDb()
    .prepare(
      `SELECT id, line_id, is_delayed, wait_band, could_board, free_text, created_at, seeded
       FROM reports WHERE station_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 20`,
    )
    .all(id, Date.now() - 24 * 3600_000) as Record<string, unknown>[]).map((r) => ({
    id: r.id,
    lineId: r.line_id,
    isDelayed: Number(r.is_delayed) === 1,
    waitBand: r.wait_band,
    couldBoard: r.could_board,
    freeText: r.free_text,
    createdAt: Number(r.created_at),
    seeded: Number(r.seeded) === 1,
  }));

  return NextResponse.json({
    reports,
    stopId: stop.stopId,
    name: stop.name,
    lat: stop.lat,
    lon: stop.lon,
    isOku: stop.isOku ?? null, // OFFICIAL accessibility flag from the feed
    lines: lines.map((l) => ({
      id: l.id,
      shortName: l.shortName,
      nameEn: l.nameEn,
      status: computeLineStatus(l.id).status,
    })),
    interchanges,
    timetables: stationTimetables(id),
    nearbyBusStops: nearbyBusStops(stop.lat, stop.lon),
    lineNames: Object.fromEntries(GTFS_LINES.map((l) => [l.id, lineById(l.id)?.nameEn])),
  });
}
