/**
 * The dumb baseline AI-1 must beat (§9): a fixed threshold,
 * "3+ YES reports in 10 minutes at one station" => disruption.
 * Ignores NO reports, station adjacency, device distinctness and reliability.
 * Kept permanently and shown in the UI next to the real engine's output.
 */
import type { ReportPoint } from './cluster.ts';

export interface BaselineResult {
  disrupted: boolean;
  triggerStation: string | null;
  count: number;
}

export function baselineStatus(reports: ReportPoint[], now: number): BaselineResult {
  const recent = reports.filter((r) => r.isDelayed && now - r.createdAt <= 10 * 60_000);
  const byStation = new Map<string, ReportPoint[]>();
  for (const r of recent) {
    if (!byStation.has(r.stationId)) byStation.set(r.stationId, []);
    byStation.get(r.stationId)!.push(r);
  }
  let best: { station: string; n: number } | null = null;
  for (const [sid, rs] of byStation) {
    if (!best || rs.length > best.n) best = { station: rs[0].stationName ?? sid, n: rs.length };
  }
  if (best && best.n >= 3) return { disrupted: true, triggerStation: best.station, count: best.n };
  return { disrupted: false, triggerStation: best?.station ?? null, count: best?.n ?? 0 };
}
