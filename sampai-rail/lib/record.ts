/**
 * "Our measured record", the app's own community-confirmed disruption count,
 * from the incidents table produced by AI-1 clustering (never hand-entered).
 */
import { getDb } from './db.ts';

export interface MeasuredSummary {
  confirmedDisruptions: number;
  measuringSince: string | null; // ISO date of first stored report, null = none yet
  seededIncluded: boolean;
  perLine: { lineId: string; confirmed: number }[];
}

export function measuredDisruptionSummary(): MeasuredSummary {
  const db = getDb();
  const total = db
    .prepare(`SELECT COUNT(*) AS n FROM incidents WHERE status IN ('confirmed', 'recovering', 'resolved') AND confidence >= 0.35`)
    .get() as { n: number };
  const seeded = db.prepare(`SELECT COUNT(*) AS n FROM incidents WHERE seeded = 1`).get() as { n: number };
  const first = db.prepare(`SELECT MIN(created_at) AS t FROM reports`).get() as { t: number | null };
  const perLine = db
    .prepare(
      `SELECT line_id, COUNT(*) AS n FROM incidents WHERE status IN ('confirmed', 'recovering', 'resolved') AND confidence >= 0.35 GROUP BY line_id`,
    )
    .all() as { line_id: string; n: number }[];
  return {
    confirmedDisruptions: total.n,
    measuringSince: first.t ? new Date(first.t).toISOString().slice(0, 10) : null,
    seededIncluded: seeded.n > 0,
    perLine: perLine.map((r) => ({ lineId: r.line_id, confirmed: r.n })),
  };
}
