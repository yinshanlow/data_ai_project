import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  listGroups, createGroup, approveGroup, joinGroup,
  requestEmailVerification, confirmEmailVerification, leaveGroup,
} from '@/lib/groups';

export const dynamic = 'force-dynamic';

function me(deviceId: string) {
  return getDb().prepare(`SELECT id FROM users WHERE device_id = ?`).get(deviceId) as { id: string } | undefined;
}

export function GET(req: Request) {
  const url = new URL(req.url);
  const user = me(url.searchParams.get('device') ?? '');
  const lb = url.searchParams.get('leaderboard');
  if (lb) {
    // v4: per-group leaderboard, points from completed rides (10/ride).
    const rows = getDb()
      .prepare(
        `SELECT u.display_name, u.avatar, u.points, u.completed_rooms, u.seeded
         FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?
         ORDER BY u.points DESC LIMIT 10`,
      )
      .all(lb) as Record<string, unknown>[];
    return NextResponse.json({
      leaderboard: rows.map((r, i) => ({
        rank: i + 1, displayName: r.display_name, avatar: r.avatar,
        points: Number(r.points), completedRooms: Number(r.completed_rooms), seeded: Number(r.seeded) === 1,
      })),
    });
  }
  return NextResponse.json({ groups: listGroups(user?.id ?? null) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const user = me(body?.deviceId ?? '');
  if (!user) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  switch (body.action) {
    case 'create': {
      const okTypes = ['campus', 'employer', 'neighbourhood', 'event'];
      if (!okTypes.includes(body.type)) return NextResponse.json({ error: 'bad type' }, { status: 400 });
      if (!body.name || String(body.name).trim().length < 3) return NextResponse.json({ error: 'name required' }, { status: 400 });
      const id = createGroup({
        userId: user.id, name: String(body.name), type: body.type,
        description: body.description ? String(body.description) : undefined,
        domain: body.domain ? String(body.domain) : undefined,
        eventEndsAt: body.eventEndsAt ? Number(body.eventEndsAt) : undefined,
      });
      return NextResponse.json({ ok: true, id, status: 'pending' });
    }
    case 'approve': // prototype admin queue, no auth, labelled in UI + LIMITATIONS.md
      approveGroup(String(body.groupId));
      return NextResponse.json({ ok: true });
    case 'join':
      return NextResponse.json(joinGroup(String(body.groupId), user.id));
    case 'verify-request':
      return NextResponse.json(requestEmailVerification(String(body.groupId), user.id, String(body.email ?? '')));
    case 'verify-confirm':
      return NextResponse.json(confirmEmailVerification(String(body.groupId), user.id, String(body.code ?? '')));
    case 'leave':
      leaveGroup(String(body.groupId), user.id);
      return NextResponse.json({ ok: true });
    default:
      return NextResponse.json({ error: 'unknown action' }, { status: 400 });
  }
}
