/**
 * AI-3, disruption impact model (§9 AI-3).
 *
 * A network graph is built from GTFS topology: every line's station sequence
 * contributes edges; stations sharing a normalised name across lines become
 * interchange edges (a documented heuristic, the Prasarana feed ships no
 * transfers.txt). Demand comes from the real `ridership_od_rapidrail_daily`
 * aggregate produced by scripts/fetch-od.ts.
 *
 * For a failed segment we answer, per the spec:
 *   - how many daily trips are AFFECTED (shortest path lengthened or lost)
 *   - which OD pairs have NO ALTERNATIVE PATH at all (stranded)
 *   - a per-line STRANDING SCORE: share of that line's demand with no
 *     substitute route if the whole line fails
 *   - the destinations about to have the most stranded people, what lets the
 *     carpool side pre-warm.
 *
 * KNOWN LIMIT (stated in the UI, never papered over): the OD data has no
 * time-of-day dimension, so everything here is daily, not peak-hour.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GTFS_LINES } from '../lines.ts';
import { lineTopology } from '../topology.ts';

const OD_PATH = path.join(process.cwd(), 'data', 'cache', 'od_aggregate.json');

interface OdAggregate {
  aggregatedAt: string;
  window: { since: string; latestDateSeen: string };
  stationNames: Record<string, string>;
  pairs: { o: string; d: string; mean: number }[];
}

/**
 * "KJ01" (OD) vs "KJ1" (GTFS) → both normalise to "KJ1".
 * The OD dataset prefixes the Putrajaya line "PYL" where GTFS uses "PY".
 */
const PREFIX_ALIAS: Record<string, string> = { PYL: 'PY' };
function normCode(code: string): string {
  const m = code.trim().toUpperCase().match(/^([A-Z]+)0*(\d+)$/);
  if (!m) return code.trim().toUpperCase();
  const prefix = PREFIX_ALIAS[m[1]] ?? m[1];
  return `${prefix}${m[2]}`;
}
function normName(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

interface Graph {
  nodes: Set<string>;
  adj: Map<string, Set<string>>;
  nameOf: Map<string, string>;
}

const g = globalThis as unknown as {
  __sampaiImpact?: { graph: Graph; od: OdAggregate | null };
  __sampaiStranding?: LineStranding[];
};

function addEdge(gr: Graph, a: string, b: string) {
  if (!gr.adj.has(a)) gr.adj.set(a, new Set());
  if (!gr.adj.has(b)) gr.adj.set(b, new Set());
  gr.adj.get(a)!.add(b);
  gr.adj.get(b)!.add(a);
}

function buildGraph(): Graph {
  const gr: Graph = { nodes: new Set(), adj: new Map(), nameOf: new Map() };
  const byName = new Map<string, string[]>();
  for (const line of GTFS_LINES) {
    const topo = lineTopology(line.id);
    if (!topo) continue;
    for (const s of topo.stations) {
      const code = normCode(s.stopId);
      gr.nodes.add(code);
      gr.nameOf.set(code, s.name);
      const nn = normName(s.name);
      if (!byName.has(nn)) byName.set(nn, []);
      if (!byName.get(nn)!.includes(code)) byName.get(nn)!.push(code);
    }
    for (const [a, nbrs] of topo.adjacent) for (const b of nbrs) addEdge(gr, normCode(a), normCode(b));
  }
  // Interchange heuristic: same normalised station name on different lines.
  for (const codes of byName.values())
    for (let i = 0; i < codes.length; i++)
      for (let j = i + 1; j < codes.length; j++) addEdge(gr, codes[i], codes[j]);
  return gr;
}

export function odAvailable(): { ok: boolean; reason: string | null } {
  if (fs.existsSync(OD_PATH)) return { ok: true, reason: null };
  return {
    ok: false,
    reason:
      'The station-pair OD dataset (~183 MB) has not been downloaded. Run `npm run fetch:od`, until then, impact is Unknown.',
  };
}

function load(): { graph: Graph; od: OdAggregate | null } {
  if (!g.__sampaiImpact) {
    const od = fs.existsSync(OD_PATH) ? (JSON.parse(fs.readFileSync(OD_PATH, 'utf8')) as OdAggregate) : null;
    g.__sampaiImpact = { graph: buildGraph(), od };
  }
  return g.__sampaiImpact;
}

function bfsDist(gr: Graph, from: string, removed?: Set<string>): Map<string, number> {
  const dist = new Map<string, number>([[from, 0]]);
  let frontier = [from];
  let d = 0;
  const blocked = (a: string, b: string) => removed?.has(`${a}|${b}`) || removed?.has(`${b}|${a}`);
  while (frontier.length) {
    d++;
    const next: string[] = [];
    for (const n of frontier)
      for (const m of gr.adj.get(n) ?? [])
        if (!dist.has(m) && !blocked(n, m)) {
          dist.set(m, d);
          next.push(m);
        }
    frontier = next;
  }
  return dist;
}

export interface SegmentImpact {
  available: boolean;
  reason: string | null;
  segment: { from: string; to: string; stations: number } | null;
  affectedDailyTrips: number;
  strandedDailyTrips: number;
  affectedPairs: number;
  strandedPairs: number;
  topStrandedDestinations: { station: string; trips: number }[];
  odWindow: string | null;
}

/** Impact of losing the segment between two named stations (inclusive) on a line. */
export function segmentImpact(lineId: string, fromName: string, toName: string): SegmentImpact {
  const avail = odAvailable();
  const { graph, od } = load();
  const topo = lineTopology(lineId);
  const empty: SegmentImpact = {
    available: false, reason: avail.reason ?? 'no topology', segment: null,
    affectedDailyTrips: 0, strandedDailyTrips: 0, affectedPairs: 0, strandedPairs: 0,
    topStrandedDestinations: [], odWindow: null,
  };
  if (!avail.ok || !od || !topo) return empty;

  const seq = topo.stations;
  const iFrom = seq.findIndex((s) => s.name === fromName);
  const iTo = seq.findIndex((s) => s.name === toName);
  if (iFrom < 0 || iTo < 0) return { ...empty, reason: `segment endpoints not found on line (${fromName}-${toName})` };
  const lo = Math.min(iFrom, iTo);
  const hi = Math.max(iFrom, iTo);
  const segCodes = seq.slice(lo, hi + 1).map((s) => normCode(s.stopId));
  const removed = new Set<string>();
  for (let i = 0; i < segCodes.length - 1; i++) removed.add(`${segCodes[i]}|${segCodes[i + 1]}`);
  if (removed.size === 0 && segCodes.length === 1) {
    const code = segCodes[0];
    for (const nb of graph.adj.get(code) ?? []) removed.add(`${code}|${nb}`);
  }

  let affectedTrips = 0;
  let strandedTrips = 0;
  let affectedPairs = 0;
  let strandedPairs = 0;
  const strandedByDest = new Map<string, number>();

  const byOrigin = new Map<string, { d: string; mean: number }[]>();
  for (const p of od.pairs) {
    const o = normCode(p.o);
    const d = normCode(p.d);
    if (!graph.nodes.has(o) || !graph.nodes.has(d) || o === d) continue;
    if (!byOrigin.has(o)) byOrigin.set(o, []);
    byOrigin.get(o)!.push({ d, mean: p.mean });
  }
  for (const [o, dests] of byOrigin) {
    const base = bfsDist(graph, o);
    const cut = bfsDist(graph, o, removed);
    for (const { d, mean } of dests) {
      const b = base.get(d);
      const c = cut.get(d);
      if (b === undefined) continue; // never connected in the graph, a data quirk, not this incident
      if (c === undefined) {
        strandedPairs++;
        strandedTrips += mean;
        affectedPairs++;
        affectedTrips += mean;
        strandedByDest.set(d, (strandedByDest.get(d) ?? 0) + mean);
      } else if (c > b) {
        affectedPairs++;
        affectedTrips += mean;
      }
    }
  }

  return {
    available: true,
    reason: null,
    segment: { from: fromName, to: toName, stations: segCodes.length },
    affectedDailyTrips: Math.round(affectedTrips),
    strandedDailyTrips: Math.round(strandedTrips),
    affectedPairs,
    strandedPairs,
    topStrandedDestinations: [...strandedByDest.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([code, trips]) => ({ station: graph.nameOf.get(code) ?? code, trips: Math.round(trips) })),
    odWindow: `${od.window.since} → ${od.window.latestDateSeen}`,
  };
}

export interface LineStranding {
  lineId: string;
  lineDailyTrips: number;
  strandedIfLineFails: number;
  strandingScore: number | null;
}

/** Whole-line-failure stranding score per line, the Record-screen table. */
export function lineStrandingScores(): {
  available: boolean;
  reason: string | null;
  scores: LineStranding[];
  odWindow: string | null;
} {
  const avail = odAvailable();
  const { graph, od } = load();
  if (!avail.ok || !od) return { available: false, reason: avail.reason, scores: [], odWindow: null };
  if (g.__sampaiStranding)
    return { available: true, reason: null, scores: g.__sampaiStranding, odWindow: `${od.window.since} → ${od.window.latestDateSeen}` };

  const scores: LineStranding[] = [];
  for (const line of GTFS_LINES) {
    const topo = lineTopology(line.id);
    if (!topo) continue;
    const lineCodes = new Set(topo.stations.map((s) => normCode(s.stopId)));
    const removed = new Set<string>();
    for (const [a, nbrs] of topo.adjacent) for (const b of nbrs) removed.add(`${normCode(a)}|${normCode(b)}`);
    let lineTrips = 0;
    let stranded = 0;
    const byOrigin = new Map<string, { d: string; mean: number }[]>();
    for (const p of od.pairs) {
      const o = normCode(p.o);
      const d = normCode(p.d);
      if (!lineCodes.has(o) && !lineCodes.has(d)) continue;
      if (!graph.nodes.has(o) || !graph.nodes.has(d) || o === d) continue;
      lineTrips += p.mean;
      if (!byOrigin.has(o)) byOrigin.set(o, []);
      byOrigin.get(o)!.push({ d, mean: p.mean });
    }
    for (const [o, dests] of byOrigin) {
      const base = bfsDist(graph, o);
      const cut = bfsDist(graph, o, removed);
      for (const { d, mean } of dests) {
        if (base.get(d) !== undefined && cut.get(d) === undefined) stranded += mean;
      }
    }
    scores.push({
      lineId: line.id,
      lineDailyTrips: Math.round(lineTrips),
      strandedIfLineFails: Math.round(stranded),
      // null = the OD dataset carries no demand for this line (e.g. LRT3 Shah
      // Alam, which opened 29 Jun 2026 and is not yet in the OD publication),
      // shown as Unknown, never as a fake 0% (§2.1).
      strandingScore: lineTrips > 0 ? +(stranded / lineTrips).toFixed(3) : null,
    });
  }
  g.__sampaiStranding = scores;
  return { available: true, reason: null, scores, odWindow: `${od.window.since} → ${od.window.latestDateSeen}` };
}
