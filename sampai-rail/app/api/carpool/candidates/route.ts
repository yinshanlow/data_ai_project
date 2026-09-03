import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { candidatesFor } from '@/lib/carpool';

export const dynamic = 'force-dynamic';

/** AI-4 proposals, one deck (§7.4), with the greedy-FCFS baseline shown for honesty (§9). */
export function GET(req: Request) {
  const url = new URL(req.url);
  const deviceId = url.searchParams.get('device') ?? '';
  const db = getDb();
  const user = db.prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
  if (!user) return NextResponse.json({ candidates: [], baselinePick: null });
  const { candidates, baselinePick } = candidatesFor(user.id);
  return NextResponse.json({
    baselinePick,
    candidates: candidates.map((c) => ({
      kind: c.kind,
      id: c.id,
      seeded: c.seeded,
      score: Math.round(c.score.score * 100),
      reasons: c.score.reasons,
      room: c.room ?? null,
      person:
        c.kind === 'seeker'
          ? {
              displayName: c.score.candidate.displayName,
              avatar: c.score.candidate.avatar,
              destArea: c.score.candidate.destArea,
              groupSize: c.score.candidate.groupSize,
              phoneVerified: c.score.candidate.phoneVerified,
              completedRooms: c.score.candidate.completedRooms,
              rating: c.score.candidate.rating,
            }
          : null,
    })),
  });
}
