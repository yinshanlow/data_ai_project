import { NextResponse } from 'next/server';
import { getDb, uid } from '@/lib/db';
import { roomOccupancy, departPropose, departConfirm, leaveRoom, reportMember, rateMember, maybeSeededAutoConfirm } from '@/lib/carpool';

export const dynamic = 'force-dynamic';

const CAP = 4;
const GRAB_SOLO_RM = 18; // OFFICIAL, Grab's own published 10km/30min example

function viewer(deviceId: string) {
  return getDb().prepare(`SELECT id, display_name FROM users WHERE device_id = ?`).get(deviceId) as
    | { id: string; display_name: string }
    | undefined;
}

/**
 * Room payload, disclosure-ladder-aware (§8): members see display name,
 * avatar, verified badge, rating; phone numbers appear ONLY after departure is
 * confirmed, ONLY to members. full_name is never in any payload.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const me = viewer(url.searchParams.get('device') ?? '');
  const db = getDb();
  maybeSeededAutoConfirm(id); // SEEDED demo behaviour, see lib/carpool.ts
  const room = db.prepare(`SELECT * FROM rooms WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!room) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const members = db
    .prepare(
      `SELECT u.id, u.display_name, u.avatar, u.phone, u.phone_verified, u.rating_sum, u.rating_count,
              u.completed_rooms, u.no_shows, u.seeded, m.group_size, m.dest_area, m.is_creator
       FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? ORDER BY m.joined_at ASC`,
    )
    .all(id) as Record<string, unknown>[];
  const isMember = !!me && members.some((m) => m.id === me.id);
  const departed = String(room.status) === 'departed';
  const occ = roomOccupancy(id);
  const msgs = isMember
    ? (db
        .prepare(
          `SELECT ms.id, ms.user_id, ms.text, ms.created_at, ms.seeded, u.display_name, u.avatar
           FROM messages ms JOIN users u ON u.id = ms.user_id WHERE ms.room_id = ? ORDER BY ms.created_at ASC LIMIT 100`,
        )
        .all(id) as Record<string, unknown>[])
    : [];
  return NextResponse.json({
    id,
    status: room.status,
    roomType: room.room_type,
    lineId: room.line_id,
    originStationName: room.origin_station_name,
    destArea: room.dest_area,
    meetingPoint: room.meeting_point,
    departMode: room.depart_mode,
    departAt: room.depart_at,
    createdAt: room.created_at,
    expiresAt: room.expires_at,
    seeded: Number(room.seeded) === 1,
    occupancy: occ,
    seatsNeeded: Math.max(0, CAP - occ),
    isMember,
    myUserId: me?.id ?? null,
    costSplit: {
      soloRm: GRAB_SOLO_RM, // OFFICIAL
      perPersonRm: occ > 0 ? +(GRAB_SOLO_RM / occ).toFixed(2) : GRAB_SOLO_RM, // DERIVED
      savingRm: occ > 0 ? +(GRAB_SOLO_RM - GRAB_SOLO_RM / occ).toFixed(2) : 0,
    },
    members: members.map((m) => ({
      userId: m.id,
      displayName: m.display_name,
      avatar: m.avatar,
      groupSize: Number(m.group_size),
      destArea: m.dest_area,
      isCreator: Number(m.is_creator) === 1,
      phoneVerified: Number(m.phone_verified) === 1,
      rating: Number(m.rating_count) > 0 ? +(Number(m.rating_sum) / Number(m.rating_count)).toFixed(1) : null,
      completedRooms: Number(m.completed_rooms),
      seeded: Number(m.seeded) === 1,
      // ladder step 3: phones only after departure confirmed, only to members
      phone: departed && isMember ? m.phone : null,
    })),
    moments: (db
      .prepare(`SELECT m.id, m.text, m.created_at, m.seeded, u.display_name, u.avatar FROM moments m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? ORDER BY m.created_at ASC`)
      .all(id) as Record<string, unknown>[]).map((x) => ({
      id: x.id, text: x.text, displayName: x.display_name, avatar: x.avatar, createdAt: Number(x.created_at), seeded: Number(x.seeded) === 1,
    })),
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const { deviceId, action } = body ?? {};
  const me = viewer(deviceId ?? '');
  if (!me) return NextResponse.json({ error: 'profile_required' }, { status: 403 });
  const db = getDb();
  const isMember = db.prepare(`SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?`).get(id, me.id);
  if (!isMember) return NextResponse.json({ error: 'not a member' }, { status: 403 });

  switch (action) {
    case 'depart':
      return NextResponse.json(departPropose(id, me.id, body.mode === 'at' ? 'at' : 'now', body.at ? Number(body.at) : null));
    case 'confirm':
      return NextResponse.json(departConfirm(id, me.id));
    case 'leave':
      return NextResponse.json(leaveRoom(id, me.id));
    case 'report':
      return NextResponse.json(reportMember(id, me.id, String(body.aboutUserId ?? ''), body.reason ? String(body.reason) : null));
    case 'rate':
      return NextResponse.json(rateMember(id, me.id, String(body.toUserId ?? ''), Number(body.stars)));
    case 'moment': {
      // v4 Moments: post-ride layer, only after departure, members only.
      const room = db.prepare(`SELECT status, group_id FROM rooms WHERE id = ?`).get(id) as { status: string; group_id: string | null };
      if (room.status !== 'departed') return NextResponse.json({ error: 'moments are posted after the ride' }, { status: 400 });
      const text = String(body.text ?? '').trim().slice(0, 280);
      if (!text) return NextResponse.json({ error: 'empty' }, { status: 400 });
      db.prepare(`INSERT INTO moments (id, room_id, group_id, user_id, text, created_at, seeded) VALUES (?, ?, ?, ?, ?, ?, 0)`).run(
        uid(), id, room.group_id, me.id, text, Date.now(),
      );
      return NextResponse.json({ ok: true });
    }
    case 'meeting': {
      const mp = String(body.meetingPoint ?? '').trim().slice(0, 200);
      if (!mp) return NextResponse.json({ error: 'empty' }, { status: 400 });
      db.prepare(`UPDATE rooms SET meeting_point = ? WHERE id = ?`).run(`${mp} (changed by the room)`, id);
      return NextResponse.json({ ok: true });
    }
    default:
      return NextResponse.json({ error: 'unknown action' }, { status: 400 });
  }
}
