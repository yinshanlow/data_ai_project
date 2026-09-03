import { NextResponse } from 'next/server';
import { searchStops, allStations } from '@/lib/planner';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get('q') ?? '';
  if (url.searchParams.get('all') === '1') return NextResponse.json({ stops: allStations() });
  return NextResponse.json({ stops: searchStops(q, 20) });
}
