import { NextResponse } from 'next/server';
import { planJourney } from '@/lib/planner';
import { computeLineStatus } from '@/lib/status';
import { lineById } from '@/lib/lines';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const url = new URL(req.url);
  const from = url.searchParams.get('from') ?? '';
  const to = url.searchParams.get('to') ?? '';
  const plan = planJourney(from, to);

  // Disruption check per rail leg (v3 §5.1): warn + offer carpool.
  const warnings: { lineId: string; lineName: string; status: string; explanation: string }[] = [];
  if (plan.found) {
    const seen = new Set<string>();
    for (const leg of plan.legs) {
      if (!leg.lineId || seen.has(leg.lineId)) continue;
      seen.add(leg.lineId);
      const st = computeLineStatus(leg.lineId);
      if (st.status !== 'normal') {
        warnings.push({
          lineId: leg.lineId,
          lineName: lineById(leg.lineId)?.nameEn ?? leg.lineId,
          status: st.status,
          explanation: st.explanation,
        });
      }
    }
  }

  return NextResponse.json({
    ...plan,
    warnings,
    // No fare_attributes/fare_rules exist in either GTFS zip (verified at
    // download time), an honest Unknown beats an invented fare (rule §1).
    fare: {
      available: false,
      reason: 'The Prasarana GTFS feeds carry no fare tables; LetMeMove does not invent numbers.',
      my50Note: 'Unlimited on Rapid KL rail, BRT and buses for RM50/30 days (My50, OFFICIAL).',
    },
  });
}
