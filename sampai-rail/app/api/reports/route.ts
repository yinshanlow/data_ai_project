import { NextResponse } from 'next/server';
import { getDb, uid } from '@/lib/db';
import { lineTopology } from '@/lib/topology';
import { lineById } from '@/lib/lines';
import { getTriageProvider } from '@/lib/ai/triage';
import { maybeTriggerPushPoll } from '@/lib/ai/stall';

export const dynamic = 'force-dynamic';

/**
 * The 15-second report (§6.2). No account required, a device UUID is the only
 * identity (Tier 0). Timestamps are server-side so client clocks cannot poison
 * clustering. Coordinates never reach this endpoint: the client resolves
 * "nearest station" on the device and sends only a station ID (§8 privacy).
 *
 * Anti-abuse: per-device rate limit (60s between reports, 12/day). Historical
 * agreement weighting happens in lib/status.ts; the >=2-devices escalation
 * gate lives there too.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'bad json' }, { status: 400 });
  const { deviceId, lineId, stationId, isDelayed, waitBand, couldBoard, freeText } = body as {
    deviceId?: string;
    lineId?: string;
    stationId?: string;
    isDelayed?: boolean;
    waitBand?: string | null;
    couldBoard?: string | null;
    freeText?: string | null;
  };
  if (!deviceId || typeof deviceId !== 'string' || deviceId.length > 64)
    return NextResponse.json({ error: 'deviceId required' }, { status: 400 });
  if (!lineId || !lineById(lineId)) return NextResponse.json({ error: 'unknown line' }, { status: 400 });
  const topo = lineTopology(lineId);
  const station = topo?.stations.find((s) => s.stopId === stationId);
  if (!station) return NextResponse.json({ error: 'unknown station for this line' }, { status: 400 });
  if (typeof isDelayed !== 'boolean') return NextResponse.json({ error: 'isDelayed required' }, { status: 400 });
  const okWait = [null, undefined, '<5', '5-15', '15-30', '30+'];
  const okBoard = [null, undefined, 'yes', 'full1', 'full2'];
  if (!okWait.includes(waitBand as never)) return NextResponse.json({ error: 'bad waitBand' }, { status: 400 });
  if (!okBoard.includes(couldBoard as never)) return NextResponse.json({ error: 'bad couldBoard' }, { status: 400 });

  const db = getDb();
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);

  // --- rate limit ---
  const stats = db.prepare(`SELECT last_report_at, reports_today, today FROM device_stats WHERE device_id = ?`).get(deviceId) as
    | { last_report_at: number | null; reports_today: number; today: string | null }
    | undefined;
  const todayCount = stats && stats.today === today ? stats.reports_today : 0;
  if (stats?.last_report_at && now - stats.last_report_at < 60_000) {
    return NextResponse.json(
      { error: 'rate_limited', retryInSeconds: Math.ceil((60_000 - (now - stats.last_report_at)) / 1000) },
      { status: 429 },
    );
  }
  if (todayCount >= 12) {
    return NextResponse.json({ error: 'daily_limit', message: 'Max 12 reports per device per day.' }, { status: 429 });
  }

  // AI-2 triage of free text (PII stripped inside the provider). The provider
  // is swappable; with no API key this is the deterministic offline fallback.
  const text = freeText ? String(freeText).slice(0, 500) : null;
  const triage = text ? await getTriageProvider().triage(text) : null;

  db.prepare(
    `INSERT INTO reports (id, device_id, line_id, station_id, station_name, is_delayed, wait_band, could_board, free_text, triage_json, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
  ).run(
    uid(), deviceId, lineId, station.stopId, station.name,
    isDelayed ? 1 : 0, waitBand ?? null, couldBoard ?? null,
    text, triage ? JSON.stringify(triage) : null, now,
  );

  // §6.3: after every report, check whether the stall pattern crossed threshold
  //, if so, push the yes/no poll to users likely on this line.
  const poll = maybeTriggerPushPoll(lineId, now);
  db.prepare(
    `INSERT INTO device_stats (device_id, last_report_at, reports_today, today)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(device_id) DO UPDATE SET last_report_at = ?, reports_today = ?, today = ?`,
  ).run(deviceId, now, todayCount + 1, today, now, todayCount + 1, today);

  // Confirmation that the contribution mattered (§6.2): rank at this station.
  const windowMin = 10;
  const atStation = db
    .prepare(`SELECT COUNT(*) AS n FROM reports WHERE station_id = ? AND line_id = ? AND created_at >= ?`)
    .get(station.stopId, lineId, now - windowMin * 60_000) as { n: number };

  return NextResponse.json({
    ok: true,
    rankAtStation: atStation.n,
    stationName: station.name,
    windowMinutes: windowMin,
    pushPollTriggered: poll ? { lineId: poll.lineId, reason: poll.reason } : null,
  });
}
