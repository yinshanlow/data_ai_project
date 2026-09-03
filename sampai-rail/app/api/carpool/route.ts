import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { allLineStatuses } from '@/lib/status';
import { activeRoomFor } from '@/lib/carpool';
import { touchPresence } from '@/lib/regular';

export const dynamic = 'force-dynamic';

/** Carpool gate + my state. The entry is dormant unless a disruption is confirmed (§7.2). */
export function GET(req: Request) {
  const url = new URL(req.url);
  const deviceId = url.searchParams.get('device') ?? '';
  const db = getDb();
  const statuses = allLineStatuses();
  const disrupted = statuses.filter((s) => s.status === 'confirmed').map((s) => s.lineId);
  const user = db.prepare(`SELECT id, gender, phone_verified, display_name FROM users WHERE device_id = ?`).get(deviceId) as
    | { id: string; gender: string | null; phone_verified: number; display_name: string }
    | undefined;
  if (user) touchPresence(user.id); // presence heartbeat: the app polls this endpoint
  const seeker = user
    ? (getDb().prepare(`SELECT line_id, station_id, station_name, dest_area, group_size, room_pref FROM seekers WHERE user_id = ?`).get(user.id) as Record<string, unknown> | undefined)
    : undefined;
  return NextResponse.json({
    disruptedLines: disrupted,
    gate: {
      hasProfile: !!user,
      phoneVerified: user ? user.phone_verified === 1 : false,
      genderSet: user ? !!user.gender : false,
    },
    me: user ? { userId: user.id, displayName: user.display_name, gender: user.gender } : null,
    myRoomId: user ? activeRoomFor(user.id) : null,
    seeker: seeker ?? null,
  });
}
