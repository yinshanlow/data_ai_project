import { NextResponse } from 'next/server';
import { loadDataMeta, gtfsAvailable } from '@/lib/gtfs';
import {
  ridershipAvailable,
  weekdayWeekendStats,
  latestRow,
} from '@/lib/ridership';
import { LINES } from '@/lib/lines';

export const dynamic = 'force-dynamic';

/**
 * DERIVED statistics computed live from the locally-cached open data.
 * Reproduces the §2.5 weekday/weekend computation (18-31 July 2026).
 */
export function GET() {
  const meta = loadDataMeta();
  const available = ridershipAvailable();
  if (!available) {
    return NextResponse.json({
      available: false,
      gtfsAvailable: gtfsAvailable(),
      meta,
      reason:
        'ridership_headline has not been downloaded. Run `npm run fetch:data`. This app never substitutes fake data.',
    });
  }
  const fields = LINES.filter((l) => l.ridershipField).map((l) => l.ridershipField!) as string[];
  const stats = weekdayWeekendStats(fields, '2026-07-18', '2026-07-31');
  const byField = Object.fromEntries(stats.map((s) => [s.field, s]));
  const latest = latestRow();
  return NextResponse.json({
    available: true,
    gtfsAvailable: gtfsAvailable(),
    meta,
    weekdayWeekend: {
      from: '2026-07-18',
      to: '2026-07-31',
      lines: LINES.filter((l) => l.ridershipField && l.id !== 'shah-alam').map((l) => ({
        id: l.id,
        nameEn: l.nameEn,
        ...byField[l.ridershipField!],
      })),
      lrt3Excluded: true,
    },
    latestDay: latest
      ? {
          date: latest.date,
          lines: LINES.filter((l) => l.ridershipField).map((l) => ({
            id: l.id,
            nameEn: l.nameEn,
            trips: Number(latest[l.ridershipField!] ?? NaN),
          })),
        }
      : null,
  });
}
