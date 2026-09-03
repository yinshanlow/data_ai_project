import { NextResponse } from 'next/server';
import { activePollFor } from '@/lib/ai/stall';
import { lineById } from '@/lib/lines';

export const dynamic = 'force-dynamic';

/**
 * §6.3, the push side of "AI notices, then asks". A real deployment would use
 * Web Push; in this prototype the client polls this endpoint and the poll
 * appears as an in-app banner. Targeting (who was asked and why) is identical
 * either way and is logged in push_polls.
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  const deviceId = url.searchParams.get('device');
  if (!deviceId) return NextResponse.json({ poll: null });
  const poll = activePollFor(deviceId);
  if (!poll) return NextResponse.json({ poll: null });
  const line = lineById(poll.lineId);
  return NextResponse.json({
    poll: {
      id: poll.id,
      lineId: poll.lineId,
      lineName: line?.nameEn ?? poll.lineId,
      reason: poll.reason,
      triggeredAt: poll.triggeredAt,
    },
  });
}
