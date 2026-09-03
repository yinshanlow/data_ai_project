import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { parseCsv } from '@/lib/csv';
import { GTFS_LINES } from '@/lib/lines';
import { loadRoutes } from '@/lib/gtfs';
import { lineTopology } from '@/lib/topology';

export const dynamic = 'force-dynamic';

/**
 * Rail line geometry for the interactive map (v3 §5.5), from the real GTFS
 * shapes.txt. Points are downsampled (every 3rd), visually identical at city
 * zoom, a third of the payload.
 */
interface LineShape {
  lineId: string;
  color: string | null;
  paths: [number, number][][]; // one per direction/branch shape
  stations: { id: string; name: string; lat: number; lon: number }[];
}

const g = globalThis as unknown as { __sampaiShapes?: LineShape[] | null };

function build(): LineShape[] | null {
  const p = path.join(process.cwd(), 'data', 'gtfs', 'shapes.txt');
  const t = path.join(process.cwd(), 'data', 'gtfs', 'trips.txt');
  if (!fs.existsSync(p) || !fs.existsSync(t)) return null;
  const [sh, ...rows] = parseCsv(fs.readFileSync(p, 'utf8'));
  const si = Object.fromEntries(sh.map((c, i) => [c, i]));
  const byShape = new Map<string, { lat: number; lon: number; seq: number }[]>();
  for (const r of rows) {
    const id = r[si.shape_id];
    if (!byShape.has(id)) byShape.set(id, []);
    byShape.get(id)!.push({ lon: Number(r[si.shape_pt_lon]), lat: Number(r[si.shape_pt_lat]), seq: Number(r[si.shape_pt_sequence]) });
  }
  for (const pts of byShape.values()) pts.sort((a, b) => a.seq - b.seq);
  const [th, ...trips] = parseCsv(fs.readFileSync(t, 'utf8'));
  const ti = Object.fromEntries(th.map((c, i) => [c, i]));
  const shapesByRoute = new Map<string, Set<string>>();
  for (const r of trips) {
    const route = r[ti.route_id];
    const shape = r[ti.shape_id];
    if (!shape) continue;
    if (!shapesByRoute.has(route)) shapesByRoute.set(route, new Set());
    shapesByRoute.get(route)!.add(shape);
  }
  const routeColors = new Map(loadRoutes().map((r) => [r.routeId, r.color]));
  return GTFS_LINES.map((line) => {
    const topo = lineTopology(line.id);
    const shapeIds = new Set<string>();
    for (const rid of line.gtfsRouteIds) for (const s of shapesByRoute.get(rid) ?? []) shapeIds.add(s);
    return {
      lineId: line.id,
      color: routeColors.get(line.gtfsRouteIds[0]) ?? '888888',
      paths: [...shapeIds].map((sid) =>
        (byShape.get(sid) ?? []).filter((_, i) => i % 3 === 0).map((pt) => [pt.lat, pt.lon] as [number, number]),
      ),
      stations: (topo?.stations ?? []).map((s) => ({ id: s.stopId, name: s.name, lat: s.lat, lon: s.lon })),
    };
  });
}

export function GET() {
  if (g.__sampaiShapes === undefined) g.__sampaiShapes = build();
  if (!g.__sampaiShapes)
    return NextResponse.json({ available: false, reason: 'GTFS shapes not downloaded, run npm run fetch:data' });
  return NextResponse.json({ available: true, lines: g.__sampaiShapes });
}
