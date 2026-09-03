import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { searchRides } from '@/lib/carpool';
import { lineTopology } from '@/lib/topology';
import { lineById } from '@/lib/lines';
import { myGroupIds } from '@/lib/groups';

export const dynamic = 'force-dynamic';

/**
 * Search before creating: returns rides already forming that fit the query,
 * ranked. Creates nothing. The user picks; starting a new ride is the
 * fallback when nothing fits.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { deviceId, lineId, stationId, destArea, groupSize, roomPref } = body ?? {};
  const db = getDb();
  const user = db.prepare(`SELECT * FROM users WHERE device_id = ?`).get(deviceId ?? '') as Record<string, unknown> | undefined;
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  if (!lineById(String(lineId))) return NextResponse.json({ error: 'unknown line' }, { status: 400 });
  const station = lineTopology(String(lineId))?.stations.find((s) => s.stopId === stationId);
  if (!station) return NextResponse.json({ error: 'unknown station' }, { status: 400 });
  const dest = String(destArea ?? '').trim();
  if (dest.length < 2) return NextResponse.json({ error: 'destination required' }, { status: 400 });
  const pref = roomPref === 'women' ? 'women' : 'any';
  if (pref === 'women' && user.gender !== 'woman')
    return NextResponse.json({ error: 'women_only_rooms_require_woman' }, { status: 403 });

  const { candidates, baselinePick } = searchRides(String(user.id), {
    lineId: String(lineId), stationId: station.stopId, stationName: station.name,
    destArea: dest, groupSize: Math.max(1, Math.min(4, Number(groupSize) || 1)), roomPref: pref,
  });

  const mine = new Set(myGroupIds(String(user.id)));
  const rides = candidates
    .filter((c) => c.kind === 'room')
    .map((c) => {
      const groups = (db.prepare(`SELECT group_id FROM room_groups WHERE room_id = ?`).all(c.id) as { group_id: string }[]).map((g) => g.group_id);
      const shared = groups.filter((g) => mine.has(g));
      const gname = shared.length
        ? (db.prepare(`SELECT name FROM groups WHERE id = ?`).get(shared[0]) as { name: string } | undefined)?.name ?? null
        : null;
      return {
        roomId: c.id,
        score: Math.round(c.score.score * 100),
        reasons: c.score.reasons,
        seeded: c.seeded,
        room: c.room,
        // In one of my groups: join in a tap. Otherwise it is a request.
        canJoinDirectly: shared.length > 0,
        groupName: gname,
      };
    });
  const people = candidates
    .filter((c) => c.kind === 'seeker')
    .map((c) => ({
      userId: c.id,
      score: Math.round(c.score.score * 100),
      reasons: c.score.reasons,
      seeded: c.seeded,
      person: c.person ?? null,
    }));

  return NextResponse.json({ rides, people, baselinePick });
}
