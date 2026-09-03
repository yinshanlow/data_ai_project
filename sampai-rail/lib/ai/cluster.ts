/**
 * AI-1, Turn scattered commuter reports into a line status (§9 AI-1).
 *
 * Method: DBSCAN over the station-position × time plane. The distance metric
 * uses real line topology (BFS hops between stations from GTFS stop sequences)
 * for the spatial axis, and minutes for the time axis. NO reports ("my train
 * is fine") inside the cluster's segment count as contradicting evidence and
 * reduce confidence, a cluster of NOs at adjacent stations is evidence
 * against a disruption, which fixed-threshold systems ignore.
 *
 * We implement DBSCAN directly (~40 lines) rather than reusing a geo library:
 * @turf/clusters-dbscan clusters lat/lon with haversine distance, but the
 * correct metric here is topological (hops along the line), not geographic,
 * two stations 500m apart on different lines are not neighbours.
 *
 * Honesty requirement (§9): the baseline (lib/ai/baseline.ts) is computed on
 * every request and shown in the UI next to this output. Precision/recall of
 * both against the seeded scenario is reported on the Line screen; real-world
 * validation is impossible without ground truth (no official incident log
 * exists, that absence is documented on the Why screen).
 */
import { type LineTopology, hopDistance } from '../topology.ts';

export interface ReportPoint {
  id: string;
  stationId: string;
  stationName: string;
  isDelayed: boolean;
  deviceId: string;
  createdAt: number; // unix ms
  waitBand: string | null;
  /** Reporter reliability weight, 0.25-1.5 (historical agreement with consensus). */
  weight: number;
}

export interface ClusterResult {
  found: boolean;
  /** Reports in the main cluster (YES reports only). */
  members: ReportPoint[];
  /** NO reports inside the cluster's segment+time bounds, contradicting evidence. */
  contradictions: ReportPoint[];
  stationSpan: { from: string; to: string; stationIds: string[] } | null;
  distinctDevices: number;
  distinctStations: number;
  windowMinutes: number;
  weightedSize: number;
}

// DBSCAN parameters, chosen for a ~40-minute report window on an urban line:
// eps 2.5 means "within ~2 stations and ~9 minutes" combined; minPts 3 means
// a cluster needs at least 3 reports to exist at all.
const EPS = 2.5;
const MIN_PTS = 3;
const MINUTES_PER_HOP = 6; // one station hop "costs" the same as 6 minutes

function dist(topo: LineTopology, a: ReportPoint, b: ReportPoint): number {
  const hops = hopDistance(topo, a.stationId, b.stationId);
  if (!Number.isFinite(hops)) return Infinity;
  const dtMin = Math.abs(a.createdAt - b.createdAt) / 60_000;
  return hops + dtMin / MINUTES_PER_HOP;
}

export function clusterReports(
  topo: LineTopology,
  reports: ReportPoint[],
  now: number,
): ClusterResult {
  const yes = reports.filter((r) => r.isDelayed);
  const no = reports.filter((r) => !r.isDelayed);

  // --- DBSCAN over YES reports ---
  const labels = new Map<string, number>(); // report id -> cluster id (-1 noise)
  let clusterId = 0;
  const neighbours = (p: ReportPoint) => yes.filter((q) => q.id !== p.id && dist(topo, p, q) <= EPS);

  for (const p of yes) {
    if (labels.has(p.id)) continue;
    const nbrs = neighbours(p);
    if (nbrs.length + 1 < MIN_PTS) {
      labels.set(p.id, -1); // noise (may be claimed by a cluster later)
      continue;
    }
    clusterId++;
    labels.set(p.id, clusterId);
    const queue = [...nbrs];
    while (queue.length) {
      const q = queue.pop()!;
      const prev = labels.get(q.id);
      if (prev === -1) labels.set(q.id, clusterId); // border point
      if (prev !== undefined && prev !== -1) continue;
      labels.set(q.id, clusterId);
      const qn = neighbours(q);
      if (qn.length + 1 >= MIN_PTS) queue.push(...qn.filter((x) => !labels.has(x.id)));
    }
  }

  // Pick the largest cluster by reliability-weighted size.
  const byCluster = new Map<number, ReportPoint[]>();
  for (const p of yes) {
    const c = labels.get(p.id)!;
    if (c === -1) continue;
    if (!byCluster.has(c)) byCluster.set(c, []);
    byCluster.get(c)!.push(p);
  }
  let best: ReportPoint[] = [];
  let bestW = 0;
  for (const members of byCluster.values()) {
    const w = members.reduce((s, m) => s + m.weight, 0);
    if (w > bestW) {
      bestW = w;
      best = members;
    }
  }

  if (best.length === 0) {
    return {
      found: false,
      members: [],
      contradictions: [],
      stationSpan: null,
      distinctDevices: 0,
      distinctStations: 0,
      windowMinutes: 0,
      weightedSize: 0,
    };
  }

  // Cluster bounds: station segment (min..max index) and time window.
  const idxs = best.map((m) => topo.index.get(m.stationId) ?? 0);
  const lo = Math.min(...idxs);
  const hi = Math.max(...idxs);
  const tMin = Math.min(...best.map((m) => m.createdAt));
  const stationIds = topo.stations
    .filter((s) => {
      const i = topo.index.get(s.stopId) ?? -1;
      return i >= lo && i <= hi;
    })
    .map((s) => s.stopId);

  // Contradictions: NO reports inside the segment (±1 hop) in the last 15 min.
  const contradictions = no.filter((r) => {
    if (now - r.createdAt > 15 * 60_000) return false;
    return stationIds.some((sid) => hopDistance(topo, sid, r.stationId) <= 1);
  });

  const first = best.reduce((a, b) => (a.createdAt < b.createdAt ? a : b));
  const last = best.reduce((a, b) => (a.createdAt > b.createdAt ? a : b));
  const nameOf = (sid: string) => topo.stations.find((s) => s.stopId === sid)?.name ?? sid;

  return {
    found: true,
    members: best,
    contradictions,
    stationSpan: {
      from: nameOf(topo.stations.find((s) => (topo.index.get(s.stopId) ?? -1) === lo)?.stopId ?? first.stationId),
      to: nameOf(topo.stations.find((s) => (topo.index.get(s.stopId) ?? -1) === hi)?.stopId ?? last.stationId),
      stationIds,
    },
    distinctDevices: new Set(best.map((m) => m.deviceId)).size,
    distinctStations: new Set(best.map((m) => m.stationId)).size,
    windowMinutes: Math.max(1, Math.round((Math.max(...best.map((m) => m.createdAt)) - tMin) / 60_000)),
    weightedSize: bestW,
  };
}
