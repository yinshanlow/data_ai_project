/**
 * Timetables (v3 §5.4), the thing PULSE deleted and users revolted over.
 *
 * The Prasarana rail feed is frequency-based (GTFS frequencies.txt): the
 * published schedule is service bands ("every 3 min, 06:00-09:00"), not
 * per-train times, the UI says so honestly. From bands + per-stop offsets we
 * derive, per station and direction: FIRST and LAST train, the band table,
 * and "next departure" estimates (schedule-based, badged OFFICIAL with an
 * estimate caveat, no train realtime exists).
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseCsv } from './csv.ts';
import { GTFS_LINES } from './lines.ts';

const RAIL_DIR = path.join(process.cwd(), 'data', 'gtfs');

export interface Band {
  startSec: number;
  endSec: number;
  headwaySecs: number;
}
export interface DirectionSchedule {
  routeId: string;
  direction: number;
  headsign: string | null;
  /** per service id (MonFri / Sat / Sun) */
  bands: Record<string, Band[]>;
  /** stopId -> seconds offset from pattern origin */
  offsets: Map<string, number>;
}

const g = globalThis as unknown as { __sampaiSched?: Map<string, DirectionSchedule[]> | null };

function hmsToSec(hms: string): number {
  const [h, m, s] = hms.split(':').map(Number);
  return h * 3600 + m * 60 + (s || 0);
}
export function secToHm(sec: number): string {
  const h = Math.floor(sec / 3600) % 24;
  const m = Math.floor((sec % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** route_id -> schedules per direction */
function build(): Map<string, DirectionSchedule[]> | null {
  if (!fs.existsSync(path.join(RAIL_DIR, 'frequencies.txt'))) return null;
  const [fh, ...freqRows] = parseCsv(fs.readFileSync(path.join(RAIL_DIR, 'frequencies.txt'), 'utf8'));
  const fi = Object.fromEntries(fh.map((c, i) => [c, i]));
  const [th, ...tripRows] = parseCsv(fs.readFileSync(path.join(RAIL_DIR, 'trips.txt'), 'utf8'));
  const ti = Object.fromEntries(th.map((c, i) => [c, i]));
  const [sth, ...stRows] = parseCsv(fs.readFileSync(path.join(RAIL_DIR, 'stop_times.txt'), 'utf8'));
  const sti = Object.fromEntries(sth.map((c, i) => [c, i]));

  const tripMeta = new Map<string, { routeId: string; serviceId: string; direction: number; headsign: string | null }>();
  for (const r of tripRows)
    tripMeta.set(r[ti.trip_id], {
      routeId: r[ti.route_id],
      serviceId: r[ti.service_id],
      direction: Number(r[ti.direction_id] || 0),
      headsign: r[ti.trip_headsign] || null,
    });

  const offsetsByTrip = new Map<string, Map<string, number>>();
  const t0ByTrip = new Map<string, number>();
  for (const r of stRows) {
    const trip = r[sti.trip_id];
    const sec = hmsToSec(r[sti.arrival_time]);
    if (!offsetsByTrip.has(trip)) offsetsByTrip.set(trip, new Map());
    if (!t0ByTrip.has(trip) || sec < t0ByTrip.get(trip)!) t0ByTrip.set(trip, sec);
    offsetsByTrip.get(trip)!.set(r[sti.stop_id], sec);
  }

  const out = new Map<string, DirectionSchedule[]>();
  for (const r of freqRows) {
    const trip = r[fi.trip_id];
    const meta = tripMeta.get(trip);
    const offs = offsetsByTrip.get(trip);
    if (!meta || !offs) continue;
    const t0 = t0ByTrip.get(trip)!;
    if (!out.has(meta.routeId)) out.set(meta.routeId, []);
    let dir = out.get(meta.routeId)!.find((d) => d.direction === meta.direction);
    if (!dir) {
      dir = { routeId: meta.routeId, direction: meta.direction, headsign: meta.headsign, bands: {}, offsets: new Map() };
      out.get(meta.routeId)!.push(dir);
    }
    for (const [stopId, sec] of offs) if (!dir.offsets.has(stopId)) dir.offsets.set(stopId, sec - t0);
    if (!dir.bands[meta.serviceId]) dir.bands[meta.serviceId] = [];
    dir.bands[meta.serviceId].push({
      startSec: hmsToSec(r[fi.start_time]),
      endSec: hmsToSec(r[fi.end_time]),
      headwaySecs: Number(r[fi.headway_secs]),
    });
  }
  for (const list of out.values())
    for (const d of list) for (const b of Object.values(d.bands)) b.sort((x, y) => x.startSec - y.startSec);
  return out;
}

export function railSchedules(): Map<string, DirectionSchedule[]> | null {
  if (g.__sampaiSched === undefined) g.__sampaiSched = build();
  return g.__sampaiSched;
}

export function serviceIdForDate(d = new Date()): string {
  const day = d.getDay();
  return day === 0 ? 'Sun' : day === 6 ? 'Sat' : 'MonFri';
}

export interface StationTimetable {
  lineId: string;
  routeId: string;
  direction: number;
  headsign: string | null;
  serviceId: string;
  firstTrain: string; // HH:MM at THIS station
  lastTrain: string;
  bands: { from: string; to: string; everyMin: number }[];
  /** minutes until next scheduled departure, if service is running now */
  nextInMin: number | null;
  currentHeadwayMin: number | null;
}

/** Everything the Station screen needs for one station. */
export function stationTimetables(stopId: string, now = new Date()): StationTimetable[] {
  const sched = railSchedules();
  if (!sched) return [];
  const serviceId = serviceIdForDate(now);
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const out: StationTimetable[] = [];
  for (const line of GTFS_LINES) {
    for (const rid of line.gtfsRouteIds) {
      for (const dir of sched.get(rid) ?? []) {
        const off = dir.offsets.get(stopId);
        if (off === undefined) continue;
        const bands = dir.bands[serviceId] ?? [];
        if (bands.length === 0) continue;
        const first = Math.min(...bands.map((b) => b.startSec)) + off;
        const last = Math.max(...bands.map((b) => b.endSec)) + off;
        const active = bands.find((b) => nowSec >= b.startSec + off && nowSec <= b.endSec + off);
        out.push({
          lineId: line.id,
          routeId: rid,
          direction: dir.direction,
          headsign: dir.headsign,
          serviceId,
          firstTrain: secToHm(first),
          lastTrain: secToHm(last),
          bands: bands.map((b) => ({
            from: secToHm(b.startSec + off),
            to: secToHm(b.endSec + off),
            everyMin: Math.round(b.headwaySecs / 60),
          })),
          nextInMin: active ? Math.max(0, Math.round(active.headwaySecs / 2 / 60)) : null,
          currentHeadwayMin: active ? Math.round(active.headwaySecs / 60) : null,
        });
      }
    }
  }
  return out;
}

/** Nearby bus stops (incl. MRT feeders) within radius, the rail↔bus link. */
import { busNetwork } from './bus.ts';

export function nearbyBusStops(lat: number, lon: number, radiusM = 300) {
  const net = busNetwork();
  if (!net) return [];
  const routesByStop = new Map<string, Set<string>>();
  for (const r of net.routes)
    for (const p of r.patterns)
      for (const s of p.stops) {
        if (!routesByStop.has(s.stopId)) routesByStop.set(s.stopId, new Set());
        routesByStop.get(s.stopId)!.add(`${r.shortName}${r.isFeeder ? '·feeder' : r.isBrt ? '·brt' : ''}`);
      }
  const R = 6371000;
  const out: { stopId: string; name: string; distanceM: number; routes: string[] }[] = [];
  for (const s of net.stops) {
    const dLat = ((s.lat - lat) * Math.PI) / 180;
    const dLon = ((s.lon - lon) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((lat * Math.PI) / 180) * Math.cos((s.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    const d = 2 * R * Math.asin(Math.sqrt(h));
    if (d <= radiusM)
      out.push({ stopId: s.stopId, name: s.name, distanceM: Math.round(d), routes: [...(routesByStop.get(s.stopId) ?? [])] });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM).slice(0, 6);
}
