import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { computeLineStatus } from '@/lib/status';
import { lineTopology } from '@/lib/topology';
import { lineById } from '@/lib/lines';
import { headwaySummary } from '@/lib/gtfs';
import { weekdayWeekendStats } from '@/lib/ridership';
import { ensureSeeded } from '@/lib/seed';
import { segmentImpact, odAvailable } from '@/lib/ai/impact';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const line = lineById(id);
  if (!line) return NextResponse.json({ error: 'unknown line' }, { status: 404 });
  ensureSeeded();
  const db = getDb();
  const now = Date.now();
  const topo = lineTopology(id);
  const status = topo ? computeLineStatus(id, now) : null;

  const reports = db
    .prepare(
      `SELECT id, station_name, is_delayed, wait_band, could_board, free_text, triage_json, created_at, seeded
       FROM reports WHERE line_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 200`,
    )
    .all(id, now - 24 * 3600_000) as Record<string, unknown>[];

  const notices = db
    .prepare(`SELECT text, published_at, seeded FROM official_notices WHERE line_id = ? AND published_at >= ? ORDER BY published_at DESC`)
    .all(id, now - 24 * 3600_000) as Record<string, unknown>[];

  // AI-2 surface: active incident summaries + cause histogram from triage.
  const activeInc = db
    .prepare(`SELECT cause, summary_en, summary_ms FROM incidents WHERE line_id = ? AND resolved_at IS NULL ORDER BY started_at DESC LIMIT 1`)
    .get(id) as { cause: string | null; summary_en: string | null; summary_ms: string | null } | undefined;
  const causeCounts: Record<string, number> = {};
  for (const r of reports) {
    if (!r.triage_json) continue;
    try {
      const t = JSON.parse(String(r.triage_json)) as { cause?: string };
      if (t.cause) causeCounts[t.cause] = (causeCounts[t.cause] ?? 0) + 1;
    } catch {}
  }

  const measured = db
    .prepare(`SELECT COUNT(*) AS n, MIN(started_at) AS since FROM incidents WHERE line_id = ? AND status != 'reports-coming-in'`)
    .get(id) as { n: number; since: number | null };
  const measuredSeeded = db
    .prepare(`SELECT COUNT(*) AS n FROM incidents WHERE line_id = ? AND seeded = 1`)
    .get(id) as { n: number };

  // Weekday mean for the cost meter (DERIVED, same computation as §4).
  let weekdayMean: number | null = null;
  if (line.ridershipField) {
    const s = weekdayWeekendStats([line.ridershipField], '2026-07-18', '2026-07-31')[0];
    if (s && !Number.isNaN(s.weekdayMean)) weekdayMean = Math.round(s.weekdayMean);
  }

  // Cost meter (§6.4), every input and step is exposed for the disclosure UI.
  let costMeter = null;
  const active = db
    .prepare(`SELECT started_at FROM incidents WHERE line_id = ? AND resolved_at IS NULL AND status = 'confirmed' ORDER BY started_at DESC LIMIT 1`)
    .get(id) as { started_at: number } | undefined;
  if (active && weekdayMean) {
    const durationMin = Math.max(1, Math.round((now - active.started_at) / 60_000));
    const serviceMinutes = 1050; // ~06:00-23:30 service day
    const affectedTrips = Math.round(weekdayMean * (durationMin / serviceMinutes));
    const grabSoloRm = 18; // OFFICIAL, Grab's own worked example (10km/30min)
    costMeter = {
      durationMin,
      weekdayMean,
      serviceMinutes,
      affectedTrips,
      grabSoloRm,
      excessSpendIfAllSwitchRm: affectedTrips * grabSoloRm,
      splitFourRm: 4.5,
    };
  }

  // AI-3: impact of the currently-confirmed segment, from real OD data.
  const activeSeg = db
    .prepare(`SELECT station_from, station_to FROM incidents WHERE line_id = ? AND resolved_at IS NULL AND status = 'confirmed' ORDER BY started_at DESC LIMIT 1`)
    .get(id) as { station_from: string | null; station_to: string | null } | undefined;
  const impact = activeSeg?.station_from
    ? segmentImpact(id, activeSeg.station_from, activeSeg.station_to ?? activeSeg.station_from)
    : { available: false, reason: odAvailable().ok ? 'no active confirmed segment' : odAvailable().reason, segment: null, affectedDailyTrips: 0, strandedDailyTrips: 0, affectedPairs: 0, strandedPairs: 0, topStrandedDestinations: [], odWindow: null };

  return NextResponse.json({
    impact,
    id: line.id,
    nameEn: line.nameEn,
    shortName: line.shortName,
    caveats: line.caveats ?? [],
    hasGtfs: !!topo,
    status,
    headway: topo ? headwaySummary(line.gtfsRouteIds) : null,
    stations: topo ? topo.stations.map((s) => ({ stopId: s.stopId, name: s.name })) : [],
    reports: reports.map((r) => ({
      id: r.id,
      stationName: r.station_name,
      isDelayed: Number(r.is_delayed) === 1,
      waitBand: r.wait_band,
      couldBoard: r.could_board,
      freeText: r.free_text,
      createdAt: Number(r.created_at),
      seeded: Number(r.seeded) === 1,
    })),
    notices: notices.map((n) => ({ text: n.text, publishedAt: Number(n.published_at), seeded: Number(n.seeded) === 1 })),
    incident: activeInc
      ? { cause: activeInc.cause, summaryEn: activeInc.summary_en, summaryMs: activeInc.summary_ms }
      : null,
    causeCounts,
    triageProvider: process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'offline-deterministic',
    mkbf: line.mkbf ?? null,
    cilisosDisruptions: line.cilisosDisruptions ?? null,
    measured: { count: measured.n, since: measured.since, seededIncluded: measuredSeeded.n > 0 },
    weekdayMean,
    costMeter,
  });
}
