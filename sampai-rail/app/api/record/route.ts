import { NextResponse } from 'next/server';
import { measuredDisruptionSummary } from '@/lib/record';
import { lineStrandingScores } from '@/lib/ai/impact';
import { ensureSeeded } from '@/lib/seed';

export const dynamic = 'force-dynamic';

export function GET() {
  ensureSeeded();
  return NextResponse.json({
    measured: measuredDisruptionSummary(),
    stranding: lineStrandingScores(), // AI-3 whole-line failure table (or Unknown+reason)
  });
}
