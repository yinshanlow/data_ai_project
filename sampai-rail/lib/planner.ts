/**
 * Journey planner (v3 §5.1), multimodal Dijkstra over the real GTFS data:
 * rail (LRT/MRT/Monorail from rapid-rail-kl) + BRT Sunway + Rapid KL buses +
 * MRT feeder buses (rapid-bus-kl). No external routing service, no key.
 *
 * Graph model:
 *   stop nodes  s:<stopId>
 *   ride nodes  r:<routeId>:<dir>:<idx>  (being aboard a service at a stop)
 *   board  s→r : half the route's scheduled headway (waiting), capped 15 min
 *   ride   r→r : real inter-stop seconds from stop_times
 *   alight r→s : 30 s
 *   walk   s→s : stops within 350 m, 1.2 m/s + 60 s buffer; same-name rail
 *                interchanges get a flat 120 s transfer edge
 *
 * Honest limits (shown in UI): schedule-based, not live (no train realtime
 * exists); walking uses straight-line distance; no fare tables exist in either
 * GTFS zip, so fares render Unknown rather than an invented number.
 */
import { busNetwork, railNetwork, type BusNetwork, type BusRoute } from './bus.ts';
import { GTFS_LINES } from './lines.ts';

export interface PlanStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  kind: 'rail' | 'bus';
}

interface Edge {
  to: string;
  sec: number;
  kind: 'board' | 'ride' | 'alight' | 'walk';
  routeId?: string;
}

interface Graph {
  edges: Map<string, Edge[]>;
  stops: Map<string, PlanStop>;
  routes: Map<string, BusRoute & { kind: 'rail' | 'bus' }>;
}

const g = globalThis as unknown as { __sampaiPlanner?: Graph | null };

function haversineM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function addEdge(gr: Graph, from: string, e: Edge) {
  if (!gr.edges.has(from)) gr.edges.set(from, []);
  gr.edges.get(from)!.push(e);
}

function addNetwork(gr: Graph, net: BusNetwork, kind: 'rail' | 'bus') {
  for (const s of net.stops) {
    // Rail/bus stop id namespaces don't collide (verified: rail "KJ21", bus numeric).
    if (!gr.stops.has(s.stopId))
      gr.stops.set(s.stopId, { id: s.stopId, name: s.name, lat: s.lat, lon: s.lon, kind });
  }
  for (const r of net.routes) {
    gr.routes.set(r.routeId, { ...r, kind });
    const board = Math.min(900, Math.round((r.headwaySecs ?? 900) / 2));
    for (const p of r.patterns) {
      for (let i = 0; i < p.stops.length; i++) {
        const ride = `r:${r.routeId}:${p.direction}:${i}`;
        const stop = `s:${p.stops[i].stopId}`;
        addEdge(gr, stop, { to: ride, sec: board, kind: 'board', routeId: r.routeId });
        addEdge(gr, ride, { to: stop, sec: 30, kind: 'alight', routeId: r.routeId });
        if (i + 1 < p.stops.length) {
          const dt = Math.max(30, p.stops[i + 1].sec - p.stops[i].sec);
          addEdge(gr, ride, { to: `r:${r.routeId}:${p.direction}:${i + 1}`, sec: dt, kind: 'ride', routeId: r.routeId });
        }
      }
    }
  }
}

function buildGraph(): Graph | null {
  const rail = railNetwork();
  const bus = busNetwork();
  if (!rail && !bus) return null;
  const gr: Graph = { edges: new Map(), stops: new Map(), routes: new Map() };
  if (rail) addNetwork(gr, rail, 'rail');
  if (bus) addNetwork(gr, bus, 'bus');

  // Walk transfers via spatial grid (~350 m).
  const CELL = 0.004; // ≈ 440 m
  const grid = new Map<string, PlanStop[]>();
  for (const s of gr.stops.values()) {
    const key = `${Math.floor(s.lat / CELL)}:${Math.floor(s.lon / CELL)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key)!.push(s);
  }
  for (const s of gr.stops.values()) {
    const cy = Math.floor(s.lat / CELL);
    const cx = Math.floor(s.lon / CELL);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        for (const t of grid.get(`${cy + dy}:${cx + dx}`) ?? []) {
          if (t.id === s.id) continue;
          const d = haversineM(s.lat, s.lon, t.lat, t.lon);
          if (d <= 350) addEdge(gr, `s:${s.id}`, { to: `s:${t.id}`, sec: Math.round(d / 1.2 + 60), kind: 'walk' });
        }
  }
  // Same-name rail interchanges (e.g. MASJID JAMEK on AG/PH and KJ): flat 120 s.
  const byName = new Map<string, PlanStop[]>();
  for (const s of gr.stops.values()) {
    if (s.kind !== 'rail') continue;
    const n = s.name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n)!.push(s);
  }
  for (const list of byName.values())
    for (const a of list)
      for (const b of list)
        if (a.id !== b.id) addEdge(gr, `s:${a.id}`, { to: `s:${b.id}`, sec: 120, kind: 'walk' });
  return gr;
}

export function plannerGraph(): Graph | null {
  if (g.__sampaiPlanner === undefined) g.__sampaiPlanner = buildGraph();
  return g.__sampaiPlanner;
}

// ---------- Dijkstra with a binary heap ----------

class Heap {
  a: { n: string; d: number }[] = [];
  push(n: string, d: number) {
    this.a.push({ n, d });
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.a[p].d <= this.a[i].d) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
    }
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop()!;
    if (this.a.length) {
      this.a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.a.length && this.a[l].d < this.a[m].d) m = l;
        if (r < this.a.length && this.a[r].d < this.a[m].d) m = r;
        if (m === i) break;
        [this.a[m], this.a[i]] = [this.a[i], this.a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.a.length;
  }
}

export interface PlanLeg {
  mode: 'walk' | 'rail' | 'bus' | 'brt' | 'feeder';
  routeId: string | null;
  routeName: string | null;
  color: string | null;
  fromName: string;
  toName: string;
  stops: number;
  minutes: number;
  lineId: string | null; // LetMeMove line id for rail legs (status lookup)
}

export interface PlanResult {
  found: boolean;
  reason?: string;
  totalMinutes: number;
  legs: PlanLeg[];
}

function lineIdForRoute(routeId: string): string | null {
  return GTFS_LINES.find((l) => l.gtfsRouteIds.includes(routeId))?.id ?? null;
}

export function planJourney(fromStopId: string, toStopId: string): PlanResult {
  const gr = plannerGraph();
  if (!gr) return { found: false, reason: 'GTFS data not downloaded', totalMinutes: 0, legs: [] };
  const src = `s:${fromStopId}`;
  const dst = `s:${toStopId}`;
  if (!gr.stops.has(fromStopId) || !gr.stops.has(toStopId))
    return { found: false, reason: 'unknown stop', totalMinutes: 0, legs: [] };

  const dist = new Map<string, number>([[src, 0]]);
  const prev = new Map<string, { from: string; edge: Edge }>();
  const done = new Set<string>();
  const heap = new Heap();
  heap.push(src, 0);
  while (heap.size) {
    const { n, d } = heap.pop();
    if (done.has(n)) continue;
    done.add(n);
    if (n === dst) break;
    for (const e of gr.edges.get(n) ?? []) {
      const nd = d + e.sec;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, { from: n, edge: e });
        heap.push(e.to, nd);
      }
    }
  }
  if (!dist.has(dst)) return { found: false, reason: 'no path in the network', totalMinutes: 0, legs: [] };

  // Reconstruct edge chain, then fold into legs.
  const chain: { from: string; edge: Edge }[] = [];
  let cur = dst;
  while (cur !== src) {
    const p = prev.get(cur)!;
    chain.unshift(p);
    cur = p.from;
  }
  const stopName = (nodeId: string) => gr.stops.get(nodeId.slice(2))?.name ?? nodeId;
  const legs: PlanLeg[] = [];
  let i = 0;
  while (i < chain.length) {
    const e = chain[i].edge;
    if (e.kind === 'walk') {
      let sec = e.sec;
      let j = i;
      while (j + 1 < chain.length && chain[j + 1].edge.kind === 'walk') {
        j++;
        sec += chain[j].edge.sec;
      }
      legs.push({
        mode: 'walk', routeId: null, routeName: null, color: null,
        fromName: stopName(chain[i].from), toName: stopName(chain[j].edge.to),
        stops: 0, minutes: Math.max(1, Math.round(sec / 60)), lineId: null,
      });
      i = j + 1;
    } else if (e.kind === 'board') {
      // board … ride* … alight
      const routeId = e.routeId!;
      let sec = e.sec;
      let stops = 0;
      let j = i + 1;
      while (j < chain.length && chain[j].edge.kind === 'ride') {
        sec += chain[j].edge.sec;
        stops++;
        j++;
      }
      let boardFrom = chain[i].from;
      let alightTo = j < chain.length && chain[j].edge.kind === 'alight' ? chain[j].edge.to : chain[j - 1].edge.to;
      if (j < chain.length && chain[j].edge.kind === 'alight') {
        sec += chain[j].edge.sec;
        j++;
      }
      const route = gr.routes.get(routeId);
      const mode: PlanLeg['mode'] =
        route?.kind === 'rail' ? 'rail' : route?.isBrt ? 'brt' : route?.isFeeder ? 'feeder' : 'bus';
      legs.push({
        mode,
        routeId,
        routeName: route ? `${route.shortName}` : routeId,
        color: route?.color ?? null,
        fromName: stopName(boardFrom),
        toName: stopName(alightTo),
        stops,
        minutes: Math.max(1, Math.round(sec / 60)),
        lineId: route?.kind === 'rail' ? lineIdForRoute(routeId) : null,
      });
      i = j;
    } else {
      i++; // stray alight (shouldn't happen)
    }
  }
  return { found: true, totalMinutes: Math.round(dist.get(dst)! / 60), legs };
}

/**
 * Station search. The planner graph still routes through bus stops internally
 * (that is how a rail leg connects to a feeder), but the PICKER only offers
 * rail stations: a commuter thinks in station names, and the 4,000-stop bus
 * list made the field unusable. Product-owner direction.
 */
export function searchStops(q: string, limit = 12): PlanStop[] {
  const gr = plannerGraph();
  if (!gr) return [];
  const needle = q.trim().toUpperCase();
  const all = [...gr.stops.values()].filter((s) => s.kind === 'rail');
  const hits = needle.length === 0 ? all : all.filter((s) => s.name.toUpperCase().includes(needle));
  hits.sort((a, b) => a.name.localeCompare(b.name));
  return hits.slice(0, limit);
}

/** Every rail station, for the picker's full dropdown. */
export function allStations(): PlanStop[] {
  const gr = plannerGraph();
  if (!gr) return [];
  return [...gr.stops.values()].filter((s) => s.kind === 'rail').sort((a, b) => a.name.localeCompare(b.name));
}
