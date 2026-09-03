import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** "Download my data" (§8), a working button, not a mailto link. */
export function GET(req: Request) {
  const url = new URL(req.url);
  const deviceId = url.searchParams.get('device');
  if (!deviceId) return NextResponse.json({ error: 'device required' }, { status: 400 });
  const db = getDb();
  const user = db.prepare(`SELECT * FROM users WHERE device_id = ?`).get(deviceId) ?? null;
  const reports = db
    .prepare(`SELECT line_id, station_id, station_name, is_delayed, wait_band, could_board, free_text, created_at FROM reports WHERE device_id = ?`)
    .all(deviceId);
  const consents = db.prepare(`SELECT consent_key, granted, updated_at FROM consents WHERE device_id = ?`).all(deviceId);
  const stats = db.prepare(`SELECT * FROM device_stats WHERE device_id = ?`).get(deviceId) ?? null;
  const userId = (user as { id?: string } | null)?.id;
  const rooms = userId
    ? db
        .prepare(
          `SELECT r.id, r.dest_area, r.status, r.created_at, m.group_size FROM rooms r JOIN room_members m ON m.room_id = r.id WHERE m.user_id = ?`,
        )
        .all(userId)
    : [];
  const body = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      note: 'Everything LetMeMove holds about this device and account. Precise coordinates are never collected, so none appear here.',
      user,
      consents,
      reports,
      deviceStats: stats,
      rooms,
    },
    null,
    2,
  );
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="sampai-my-data.json"',
    },
  });
}
