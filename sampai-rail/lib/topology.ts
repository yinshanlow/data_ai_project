/**
 * Line topology from GTFS: ordered station sequences and hop distances.
 * Used by AI-1 as the distance metric (station-position along the line) and
 * by the seed script to pick real adjacent stations.
 */
import { type GtfsStop, stopsForRoute } from './gtfs.ts';
import { lineById } from './lines.ts';

export interface LineTopology {
  lineId: string;
  /** All stations on the line (branch lines merged), each with a position index. */
  stations: GtfsStop[];
  /** stopId -> hop index along its route (branch-aware BFS distance basis). */
  index: Map<string, number>;
  /** adjacency by stopId (consecutive stops on any route of the line) */
  adjacent: Map<string, Set<string>>;
}

const cache = new Map<string, LineTopology>();

export function lineTopology(lineId: string): LineTopology | null {
  if (cache.has(lineId)) return cache.get(lineId)!;
  const line = lineById(lineId);
  if (!line || line.gtfsRouteIds.length === 0) return null;
  const stations: GtfsStop[] = [];
  const index = new Map<string, number>();
  const adjacent = new Map<string, Set<string>>();
  for (const rid of line.gtfsRouteIds) {
    const seq = stopsForRoute(rid);
    seq.forEach((s, i) => {
      if (!index.has(s.stopId)) {
        index.set(s.stopId, i);
        stations.push(s);
      }
      if (i > 0) {
        const prev = seq[i - 1].stopId;
        if (!adjacent.has(prev)) adjacent.set(prev, new Set());
        if (!adjacent.has(s.stopId)) adjacent.set(s.stopId, new Set());
        adjacent.get(prev)!.add(s.stopId);
        adjacent.get(s.stopId)!.add(prev);
      }
    });
  }
  const topo = { lineId, stations, index, adjacent };
  cache.set(lineId, topo);
  return topo;
}

/** BFS hop distance between two stations on a line. Infinity if unreachable. */
export function hopDistance(topo: LineTopology, a: string, b: string): number {
  if (a === b) return 0;
  const seen = new Set([a]);
  let frontier = [a];
  let d = 0;
  while (frontier.length) {
    d++;
    const next: string[] = [];
    for (const s of frontier) {
      for (const n of topo.adjacent.get(s) ?? []) {
        if (n === b) return d;
        if (!seen.has(n)) {
          seen.add(n);
          next.push(n);
        }
      }
    }
    frontier = next;
    if (d > 100) break;
  }
  return Infinity;
}

/** Meeting point suggestion from real GTFS coordinates (§7.5), public, well-lit, named. */
export function meetingPointFor(stationId: string, lineId: string): string {
  const topo = lineTopology(lineId);
  const s = topo?.stations.find((x) => x.stopId === stationId);
  if (!s) return 'Station main entrance (street level), public, well-lit. Suggestion only.';
  return `Main entrance, ${s.name} station (street level), public, well-lit. Suggested from GTFS coordinates (${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}); the room can change it.`;
}
