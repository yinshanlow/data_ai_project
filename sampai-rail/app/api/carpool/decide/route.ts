import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { decide, activeRoomFor, inviteToRoom } from '@/lib/carpool';

export const dynamic = 'force-dynamic';

/** Tinder-style decision (§7.4): a match needs BOTH sides to accept. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { deviceId, candidateId, decision } = body ?? {};
  if (!deviceId || !candidateId || !['accept', 'skip'].includes(decision))
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const db = getDb();
  const user = db.prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  // If I already have a room (I started the ride), accepting a candidate
  // INVITES them into it; they still have to tap Join, so both sides consent.
  const myRoom = activeRoomFor(user.id);
  if (myRoom && decision === 'accept') {
    const r = inviteToRoom(myRoom, user.id, String(candidateId));
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  const result = decide(user.id, String(candidateId), decision);
  return NextResponse.json(result);
}
