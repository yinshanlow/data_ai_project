/**
 * Bus network layer (v3 §5): parses the rapid-bus-kl GTFS Static cache into a
 * compact network summary, routes, stops, per-route ordered stop patterns
 * with cumulative travel seconds, and headways. The summary is cached to
 * data/cache/bus_network.json and rebuilt whenever the GTFS download is newer.
 *
 * MRT feeder buses (route ids beginning with "T") are tagged first-class,
 * they are the real alternative when a train line dies (v3 §5.3).
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseCsv } from './csv.ts';

const BUS_DIR = path.join(process.cwd(), 'data', 'gtfs-bus');
const CACHE = path.join(process.cwd(), 'data', 'cache', 'bus_network.json');
const RAIL_DIR = path.join(process.cwd(), 'data', 'gtfs');

export interface BusStop {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
}
export interface BusPattern {
  tripId: string;
  direction: number;
  /** ordered stop ids with cumulative seconds from pattern start */
  stops: { stopId: string; sec: number }[];
}
export interface BusRoute {
  routeId: string;
  shortName: string;
  longName: string;
  color: string | null;
  isBrt: boolean;
  isFeeder: boolean;
  headwaySecs: number | null; // mean scheduled headway across frequencies rows
  patterns: BusPattern[]; // longest pattern per direction
}
export interface BusNetwork {
  builtAt: string;
  routes: BusRoute[];
  stops: BusStop[];
}

export function busGtfsAvailable(): boolean {
  return fs.existsSync(path.join(BUS_DIR, 'routes.txt'));
}

function read(name: string, dir = BUS_DIR): string[][] {
  return parseCsv(fs.readFileSync(path.join(dir, name), 'utf8'));
}

function hmsToSec(hms: string): number {
  const [h, m, s] = hms.split(':').map(Number);
  return h * 3600 + m * 60 + (s || 0);
}

export function networkFromDir(dir: string): BusNetwork {
  const [rh, ...routeRows] = read('routes.txt', dir);
  const rIdx = Object.fromEntries(rh.map((c, i) => [c, i]));
  const [sh, ...stopRows] = read('stops.txt', dir);
  const sIdx = Object.fromEntries(sh.map((c, i) => [c, i]));
  const [th, ...tripRows] = read('trips.txt', dir);
  const tIdx = Object.fromEntries(th.map((c, i) => [c, i]));
  const [fh, ...freqRows] = read('frequencies.txt', dir);
  const fIdx = Object.fromEntries(fh.map((c, i) => [c, i]));
  const [stH, ...stRows] = read('stop_times.txt', dir);
  const stIdx = Object.fromEntries(stH.map((c, i) => [c, i]));

  const stops: BusStop[] = stopRows.map((r) => ({
    stopId: r[sIdx.stop_id],
    name: r[sIdx.stop_name],
    lat: Number(r[sIdx.stop_lat]),
    lon: Number(r[sIdx.stop_lon]),
  }));

  // trip -> ordered stop_times
  const byTrip = new Map<string, { stopId: string; seq: number; sec: number }[]>();
  for (const r of stRows) {
    const tripId = r[stIdx.trip_id];
    if (!byTrip.has(tripId)) byTrip.set(tripId, []);
    byTrip.get(tripId)!.push({
      stopId: r[stIdx.stop_id],
      seq: Number(r[stIdx.stop_sequence]),
      sec: hmsToSec(r[stIdx.arrival_time]),
    });
  }
  for (const list of byTrip.values()) list.sort((a, b) => a.seq - b.seq);

  // headways per trip -> per route (mean of frequencies rows)
  const headByTrip = new Map<string, number[]>();
  for (const r of freqRows) {
    const tripId = r[fIdx.trip_id];
    if (!headByTrip.has(tripId)) headByTrip.set(tripId, []);
    headByTrip.get(tripId)!.push(Number(r[fIdx.headway_secs]));
  }

  const routes: BusRoute[] = [];
  const tripsByRoute = new Map<string, string[][]>();
  for (const r of tripRows) {
    const routeId = r[tIdx.route_id];
    if (!tripsByRoute.has(routeId)) tripsByRoute.set(routeId, []);
    tripsByRoute.get(routeId)!.push(r);
  }
  for (const r of routeRows) {
    const routeId = r[rIdx.route_id];
    const trips = tripsByRoute.get(routeId) ?? [];
    // longest trip per direction = the canonical pattern
    const best = new Map<number, { tripId: string; stops: { stopId: string; sec: number }[] }>();
    const headways: number[] = [];
    for (const t of trips) {
      const tripId = t[tIdx.trip_id];
      const dir = Number(t[tIdx.direction_id] || 0);
      const sts = byTrip.get(tripId);
      if (!sts || sts.length < 2) continue;
      headways.push(...(headByTrip.get(tripId) ?? []));
      const cur = best.get(dir);
      if (!cur || sts.length > cur.stops.length) {
        const t0 = sts[0].sec;
        best.set(dir, { tripId, stops: sts.map((x) => ({ stopId: x.stopId, sec: x.sec - t0 })) });
      }
    }
    if (best.size === 0) continue;
    routes.push({
      routeId,
      shortName: r[rIdx.route_short_name],
      longName: r[rIdx.route_long_name],
      color: r[rIdx.route_color] || null,
      isBrt: routeId.startsWith('B'),
      isFeeder: routeId.startsWith('T'),
      headwaySecs: headways.length ? Math.round(headways.reduce((a, b) => a + b, 0) / headways.length) : null,
      patterns: [...best.entries()].map(([direction, p]) => ({ tripId: p.tripId, direction, stops: p.stops })),
    });
  }
  return { builtAt: new Date().toISOString(), routes, stops };
}

const g = globalThis as unknown as { __sampaiBusNet?: BusNetwork | null };

export function busNetwork(): BusNetwork | null {
  if (g.__sampaiBusNet !== undefined) return g.__sampaiBusNet;
  if (!busGtfsAvailable()) {
    g.__sampaiBusNet = null;
    return null;
  }
  try {
    const gtfsMtime = fs.statSync(path.join(BUS_DIR, 'routes.txt')).mtimeMs;
    if (fs.existsSync(CACHE) && fs.statSync(CACHE).mtimeMs > gtfsMtime) {
      g.__sampaiBusNet = JSON.parse(fs.readFileSync(CACHE, 'utf8')) as BusNetwork;
      return g.__sampaiBusNet;
    }
  } catch {}
  const net = networkFromDir(BUS_DIR);
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify(net));
  g.__sampaiBusNet = net;
  return net;
}

const gr = globalThis as unknown as { __sampaiRailNet?: BusNetwork | null };

/** Rail patterns with real travel seconds, from the rail GTFS (same builder). */
export function railNetwork(): BusNetwork | null {
  if (gr.__sampaiRailNet !== undefined) return gr.__sampaiRailNet;
  if (!fs.existsSync(path.join(RAIL_DIR, 'routes.txt'))) {
    gr.__sampaiRailNet = null;
    return null;
  }
  gr.__sampaiRailNet = networkFromDir(RAIL_DIR);
  return gr.__sampaiRailNet;
}
