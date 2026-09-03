/**
 * Reader + derived statistics for the locally-cached ridership_headline data.
 *
 * Source: https://api.data.gov.my/data-catalogue?id=ridership_headline
 * Licence: CC BY 4.0. Publisher caveat that the UI must display (§3.1):
 * values are "Number of trips, NOT number of unique individuals."
 *
 * Everything computed here is DERIVED provenance; the underlying rows are
 * OFFICIAL (published open data).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './gtfs.ts';

export type RidershipRow = { date: string } & Record<string, number | string>;

let cache: RidershipRow[] | null = null;

export function loadRidership(): RidershipRow[] {
  if (cache) return cache;
  const p = path.join(DATA_DIR, 'ridership_headline.json');
  if (!fs.existsSync(p)) return [];
  try {
    const rows: RidershipRow[] = JSON.parse(fs.readFileSync(p, 'utf8'));
    rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    cache = rows;
    return rows;
  } catch {
    return [];
  }
}

export function ridershipAvailable(): boolean {
  return loadRidership().length > 0;
}

export function latestRow(): RidershipRow | null {
  const rows = loadRidership();
  return rows.length ? rows[rows.length - 1] : null;
}

/** ISO date → is Saturday/Sunday (Malaysia's federal weekend in KL/Selangor). */
export function isWeekend(isoDate: string): boolean {
  const d = new Date(isoDate + 'T00:00:00Z');
  const dow = d.getUTCDay();
  return dow === 0 || dow === 6;
}

export interface WeekdayWeekendStat {
  field: string;
  weekdayMean: number;
  weekendMean: number;
  dropPct: number; // negative = weekend lower
  weekdayN: number;
  weekendN: number;
}

/**
 * Reproduces the build spec §2.5 computation: mean weekday vs weekend daily
 * trips per line over an inclusive date range (spec uses 2026-07-18 → 2026-07-31).
 * DERIVED from OFFICIAL open data.
 */
export function weekdayWeekendStats(
  fields: string[],
  from: string,
  to: string,
): WeekdayWeekendStat[] {
  const rows = loadRidership().filter((r) => r.date >= from && r.date <= to);
  return fields.map((field) => {
    const wk: number[] = [];
    const we: number[] = [];
    for (const r of rows) {
      const v = Number(r[field] ?? NaN);
      if (Number.isNaN(v)) continue;
      (isWeekend(String(r.date)) ? we : wk).push(v);
    }
    const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
    const weekdayMean = mean(wk);
    const weekendMean = mean(we);
    return {
      field,
      weekdayMean,
      weekendMean,
      dropPct: weekdayMean ? ((weekendMean - weekdayMean) / weekdayMean) * 100 : NaN,
      weekdayN: wk.length,
      weekendN: we.length,
    };
  });
}

/** Daily series for one field over the last n days of available data. */
export function recentSeries(field: string, nDays: number): { date: string; value: number }[] {
  const rows = loadRidership();
  return rows.slice(-nDays).map((r) => ({ date: String(r.date), value: Number(r[field] ?? 0) }));
}
