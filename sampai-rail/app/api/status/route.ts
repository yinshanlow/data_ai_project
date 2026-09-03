import { NextResponse } from 'next/server';
import { allLineStatuses } from '@/lib/status';
import { ensureSeeded } from '@/lib/seed';
import { runRetention } from '@/lib/retention';
import { gtfsAvailable } from '@/lib/gtfs';

export const dynamic = 'force-dynamic';

/** Per-line community status computed by AI-1 on every poll (cheap at this scale). */
export function GET() {
  if (!gtfsAvailable()) {
    return NextResponse.json({
      available: false,
      reason:
        'GTFS Static has not been downloaded, so line topology (and therefore clustering) is unavailable. Run `npm run fetch:data`.',
    });
  }
  ensureSeeded(); // first-run demo scenario (§10); no-op once any report exists
  runRetention(); // PDPA retention sweep (§8), throttled internally
  return NextResponse.json({ available: true, statuses: allLineStatuses() });
}
