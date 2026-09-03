import { NextResponse } from 'next/server';
import { gtfsAvailable, loadRoutes, stopsForRoute, headwaySummary, loadDataMeta } from '@/lib/gtfs';
import { GTFS_LINES } from '@/lib/lines';

export const dynamic = 'force-dynamic';

/** Line topology from the real GTFS Static feed, OFFICIAL provenance. */
export function GET() {
  if (!gtfsAvailable()) {
    return NextResponse.json({
      available: false,
      reason:
        'GTFS Static has not been downloaded. Run `npm run fetch:data`. No feed, no board, this app never invents topology.',
    });
  }
  const routes = loadRoutes();
  const meta = loadDataMeta();
  return NextResponse.json({
    available: true,
    fetchedAt: meta?.gtfs?.fetchedAt ?? null,
    lines: GTFS_LINES.map((l) => {
      const gtfsRoutes = routes.filter((r) => l.gtfsRouteIds.includes(r.routeId));
      const stops = l.gtfsRouteIds.flatMap((rid) => stopsForRoute(rid));
      return {
        id: l.id,
        nameEn: l.nameEn,
        shortName: l.shortName,
        color: gtfsRoutes[0]?.color ?? null,
        textColor: gtfsRoutes[0]?.textColor ?? null,
        routeLongNames: gtfsRoutes.map((r) => r.longName),
        stopCount: stops.length,
        headway: headwaySummary(l.gtfsRouteIds),
        caveats: l.caveats ?? [],
      };
    }),
  });
}
