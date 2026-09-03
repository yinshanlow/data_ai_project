/**
 * Reader for the locally-cached GTFS Static feed (Rapid Rail KL).
 *
 * The cache is produced by `npm run fetch:data` (scripts/fetch-data.ts), which
 * downloads the real zip from:
 *   https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl
 *
 * Rule §0.1: if the cache is missing, functions return null / empty and the UI
 * must explain that the download has not happened, never invent topology.
 */
import fs from 'node:fs';
import path from 'node:path';
import { csvToObjects } from './csv.ts';

export const DATA_DIR = path.join(process.cwd(), 'data');
export const GTFS_DIR = path.join(DATA_DIR, 'gtfs');

export interface GtfsRoute {
  routeId: string;
  shortName: string;
  longName: string;
  color: string; // hex without '#'
  textColor: string;
  category: string;
}

export interface GtfsStop {
  isOku?: boolean;
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  routeId: string;
  category: string;
}

export interface HeadwayBand {
  tripId: string;
  startTime: string;
  endTime: string;
  headwaySecs: number;
}

function readGtfsFile(name: string): string | null {
  const p = path.join(GTFS_DIR, name);
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, 'utf8');
}

export function gtfsAvailable(): boolean {
  return (
    readGtfsFile('routes.txt') !== null &&
    readGtfsFile('stops.txt') !== null
  );
}

let routesCache: GtfsRoute[] | null = null;
export function loadRoutes(): GtfsRoute[] {
  if (routesCache) return routesCache;
  const text = readGtfsFile('routes.txt');
  if (!text) return [];
  routesCache = csvToObjects(text)
    .filter((r) => r.status !== 'invalid')
    .map((r) => ({
      routeId: r.route_id,
      shortName: r.route_short_name,
      longName: r.route_long_name,
      color: r.route_color || '888888',
      textColor: r.route_text_color || 'FFFFFF',
      category: r.category,
    }));
  return routesCache;
}

let stopsCache: GtfsStop[] | null = null;
export function loadStops(): GtfsStop[] {
  if (stopsCache) return stopsCache;
  const text = readGtfsFile('stops.txt');
  if (!text) return [];
  stopsCache = csvToObjects(text)
    .filter((s) => s.status !== 'invalid' && s.stop_id)
    .map((s) => ({
      stopId: s.stop_id,
      name: s.stop_name,
      lat: parseFloat(s.stop_lat),
      lon: parseFloat(s.stop_lon),
      routeId: s.route_id,
      category: s.category,
      isOku: s.isOKU === 'true', // wheelchair/OKU accessibility flag in the real feed
    }));
  return stopsCache;
}

export function stopsForRoute(routeId: string): GtfsStop[] {
  // stop_times.txt is authoritative for which stops a route serves. The feed's
  // stops.txt route_id column is inconsistent for the Kajang line (routes.txt
  // and trips.txt say "KGL", stops.txt says "MRT"), a real-data quirk, so we
  // only fall back to that column when a route has no trips in stop_times.
  const order = stopOrderFromStopTimes(routeId);
  const all = loadStops();
  const stops = order
    ? all.filter((s) => order.has(s.stopId))
    : all.filter((s) => s.routeId === routeId);
  if (order) {
    stops.sort((a, b) => (order.get(a.stopId) ?? 0) - (order.get(b.stopId) ?? 0));
  } else {
    stops.sort((a, b) => {
      const na = parseInt(a.stopId.replace(/^\D+/, ''), 10) || 0;
      const nb = parseInt(b.stopId.replace(/^\D+/, ''), 10) || 0;
      return na - nb;
    });
  }
  return stops;
}

let stopTimesCache: Record<string, string>[] | null = null;
let tripsCache: Record<string, string>[] | null = null;

function loadStopTimes(): Record<string, string>[] {
  if (!stopTimesCache) {
    const text = readGtfsFile('stop_times.txt');
    stopTimesCache = text ? csvToObjects(text) : [];
  }
  return stopTimesCache;
}

function loadTrips(): Record<string, string>[] {
  if (!tripsCache) {
    const text = readGtfsFile('trips.txt');
    tripsCache = text ? csvToObjects(text) : [];
  }
  return tripsCache;
}

function stopOrderFromStopTimes(routeId: string): Map<string, number> | null {
  const trips = loadTrips().filter((t) => t.route_id === routeId);
  if (trips.length === 0) return null;
  const tripId = trips[0].trip_id;
  const rows = loadStopTimes().filter((st) => st.trip_id === tripId);
  if (rows.length === 0) return null;
  const order = new Map<string, number>();
  for (const r of rows) order.set(r.stop_id, parseInt(r.stop_sequence, 10));
  return order;
}

/** Scheduled headway bands for a route, from frequencies.txt (OFFICIAL). */
export function headwaysForRoute(routeId: string): HeadwayBand[] {
  const text = readGtfsFile('frequencies.txt');
  if (!text) return [];
  const tripIds = new Set(
    loadTrips()
      .filter((t) => t.route_id === routeId)
      .map((t) => t.trip_id),
  );
  return csvToObjects(text)
    .filter((f) => tripIds.has(f.trip_id))
    .map((f) => ({
      tripId: f.trip_id,
      startTime: f.start_time,
      endTime: f.end_time,
      headwaySecs: parseInt(f.headway_secs, 10),
    }));
}

/**
 * A compact weekday headway summary for the Now board: the band covering the
 * morning peak and the widest off-peak band, from a Mon-Fri service trip.
 */
export function headwaySummary(routeIds: string[]): { peakSecs: number; offPeakSecs: number } | null {
  const bands = routeIds.flatMap((r) => headwaysForRoute(r)).filter((b) => /monfri/i.test(b.tripId));
  if (bands.length === 0) return null;
  let peak: number | null = null;
  let offPeak: number | null = null;
  for (const b of bands) {
    const startH = parseInt(b.startTime.split(':')[0], 10);
    if (startH >= 6 && startH < 9) peak = peak === null ? b.headwaySecs : Math.min(peak, b.headwaySecs);
    else offPeak = offPeak === null ? b.headwaySecs : Math.max(offPeak, b.headwaySecs);
  }
  if (peak === null && offPeak === null) return null;
  return { peakSecs: peak ?? offPeak!, offPeakSecs: offPeak ?? peak! };
}

export interface DataMeta {
  gtfs?: { fetchedAt: string; url: string; files: string[] };
  ridership?: { fetchedAt: string; url: string; rows: number; earliest: string; latest: string };
  od?: { fetchedAt: string; url: string; rows: number; file: string };
}

export function loadDataMeta(): DataMeta | null {
  const p = path.join(DATA_DIR, 'meta.json');
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}
