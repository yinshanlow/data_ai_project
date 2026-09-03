/**
 * The status engine: reads reports from the DB, runs AI-1 clustering and the
 * baseline, decides each line's status, and records incident transitions.
 *
 * Status ladder (§6.1): Normal → Reports coming in → Confirmed disruption → Recovering
 *
 * Anti-abuse gate (§6.2): a status never escalates past "Reports coming in"
 * unless the cluster contains reports from >= 2 distinct devices.
 */
import { getDb, uid } from './db.ts';
import { lineTopology } from './topology.ts';
import { clusterReports, type ReportPoint, type ClusterResult } from './ai/cluster.ts';
import { baselineStatus, type BaselineResult } from './ai/baseline.ts';
import { GTFS_LINES, lineById } from './lines.ts';
import { triageOffline, incidentSummaries, type Cause } from './ai/triage.ts';

export type LineStatus = 'normal' | 'reports-coming-in' | 'confirmed' | 'recovering';

export interface LineStatusResult {
  lineId: string;
  status: LineStatus;
  confidence: number; // 0..1
  explanation: string;
  cluster: {
    reports: number;
    stations: number;
    devices: number;
    windowMinutes: number;
    contradictions: number;
    from: string | null;
    to: string | null;
  };
  baseline: BaselineResult & { label: string };
  lastOfficial: { text: string; publishedAt: number; ageMinutes: number; seeded: boolean } | null;
  activeIncidentId: string | null;
  computedAt: number;
}

const REPORT_WINDOW_MIN = 45;

/** Reporter reliability weight from historical agreement with consensus (§8 Tier 3). */
function deviceWeight(agreements: number, disagreements: number): number {
  const total = agreements + disagreements;
  if (total < 3) return 1; // not enough history to judge either way
  const rate = agreements / total;
  return Math.max(0.25, Math.min(1.5, 0.25 + rate * 1.25));
}

function loadReports(lineId: string, now: number): ReportPoint[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.id, r.station_id, r.station_name, r.is_delayed, r.device_id, r.created_at, r.wait_band,
              COALESCE(ds.agreements, 0) AS agreements, COALESCE(ds.disagreements, 0) AS disagreements
       FROM reports r LEFT JOIN device_stats ds ON ds.device_id = r.device_id
       WHERE r.line_id = ? AND r.created_at >= ?
       ORDER BY r.created_at ASC`,
    )
    .all(lineId, now - REPORT_WINDOW_MIN * 60_000) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    stationId: String(r.station_id),
    stationName: String(r.station_name),
    isDelayed: Number(r.is_delayed) === 1,
    deviceId: String(r.device_id),
    createdAt: Number(r.created_at),
    waitBand: r.wait_band ? String(r.wait_band) : null,
    weight: deviceWeight(Number(r.agreements), Number(r.disagreements)),
  }));
}

/**
 * Confidence: starts from weighted cluster size, grows with distinct stations
 * and devices (independent corroboration), shrinks with contradicting NO
 * reports. Formula kept deliberately readable, it is displayed in the UI.
 */
function confidenceScore(c: ClusterResult): number {
  if (!c.found) return 0;
  const evidence =
    0.12 * Math.min(c.weightedSize, 10) + // more (reliable) reports
    0.08 * Math.min(c.distinctStations, 5) + // spread across stations
    0.10 * Math.min(c.distinctDevices, 5); // independent devices
  const contradictionPenalty =
    c.contradictions.length / Math.max(1, c.members.length + c.contradictions.length);
  return Math.max(0, Math.min(1, evidence * (1 - 0.6 * contradictionPenalty)));
}

function explain(c: ClusterResult, status: LineStatus): string {
  if (!c.found || c.members.length === 0) {
    return status === 'normal'
      ? 'No delay reports in the last 45 minutes.'
      : 'Isolated reports, no cluster yet.';
  }
  const span =
    c.stationSpan && c.stationSpan.from !== c.stationSpan.to
      ? ` between ${c.stationSpan.from} and ${c.stationSpan.to}`
      : c.stationSpan
        ? ` at ${c.stationSpan.from}`
        : '';
  const contra =
    c.contradictions.length === 0
      ? 'no contradicting reports'
      : `${c.contradictions.length} contradicting report${c.contradictions.length > 1 ? 's' : ''}`;
  const head =
    status === 'confirmed' ? 'Confirmed' : status === 'recovering' ? 'Recovering' : 'Forming';
  return `${head}: ${c.members.length} reports from ${c.distinctStations} station${
    c.distinctStations > 1 ? 's' : ''
  }${span} in ${c.windowMinutes} minutes, ${contra}.`;
}

export function computeLineStatus(lineId: string, now = Date.now()): LineStatusResult {
  const db = getDb();
  const topo = lineTopology(lineId);
  const reports = topo ? loadReports(lineId, now) : [];
  const cluster = topo
    ? clusterReports(topo, reports, now)
    : ({ found: false, members: [], contradictions: [], stationSpan: null, distinctDevices: 0, distinctStations: 0, windowMinutes: 0, weightedSize: 0 } as ClusterResult);
  const base = baselineStatus(reports, now);

  // Recent YES pressure in the last 20 minutes decides between active and recovering.
  const recentYes = reports.filter((r) => r.isDelayed && now - r.createdAt <= 20 * 60_000);
  const recentNo = reports.filter((r) => !r.isDelayed && now - r.createdAt <= 12 * 60_000);

  let status: LineStatus = 'normal';
  const confidence = confidenceScore(cluster);
  if (cluster.found && cluster.distinctDevices >= 2 && confidence >= 0.35 && recentYes.length > 0) {
    status = 'confirmed';
  } else if (cluster.found || recentYes.length > 0) {
    // Escalation gate §6.2: single-device clusters stay here no matter the size.
    status = 'reports-coming-in';
  }

  // Recovering: an incident was confirmed in the last hour, but YES pressure
  // stopped and NO reports (service resumed) outnumber recent YES.
  const lastIncident = db
    .prepare(
      `SELECT id, status, started_at FROM incidents
       WHERE line_id = ? AND started_at >= ? ORDER BY started_at DESC LIMIT 1`,
    )
    .get(lineId, now - 60 * 60_000) as { id: string; status: string } | undefined;
  if (
    status !== 'confirmed' &&
    lastIncident &&
    (lastIncident.status === 'confirmed' || lastIncident.status === 'recovering') &&
    recentNo.length >= 2 &&
    recentYes.length === 0
  ) {
    status = 'recovering';
  }

  const explanation = explain(cluster, status);

  // --- Record incident transitions ---
  let activeIncidentId: string | null = null;
  const open = db
    .prepare(`SELECT id, status FROM incidents WHERE line_id = ? AND resolved_at IS NULL ORDER BY started_at DESC LIMIT 1`)
    .get(lineId) as { id: string; status: string } | undefined;
  if (status === 'normal') {
    if (open) {
      db.prepare(`UPDATE incidents SET status = 'resolved', resolved_at = ?, updated_at = ? WHERE id = ?`).run(now, now, open.id);
      settleReporterReliability(lineId, open.id, now);
    }
  } else {
    if (!open) {
      activeIncidentId = uid();
      if (status === 'confirmed') fireSurge(lineId);
      db.prepare(
        `INSERT INTO incidents (id, line_id, status, confidence, explanation, method, station_from, station_to, started_at, updated_at, seeded)
         VALUES (?, ?, ?, ?, ?, 'dbscan', ?, ?, ?, ?, 0)`,
      ).run(
        activeIncidentId,
        lineId,
        status,
        confidence,
        explanation,
        cluster.stationSpan?.from ?? null,
        cluster.stationSpan?.to ?? null,
        now,
        now,
      );
    } else {
      activeIncidentId = open.id;
      if (status === 'confirmed' && open.status !== 'confirmed') fireSurge(lineId);
      db.prepare(
        `UPDATE incidents SET status = ?, confidence = ?, explanation = ?, station_from = COALESCE(?, station_from), station_to = COALESCE(?, station_to), updated_at = ? WHERE id = ?`,
      ).run(status, confidence, explanation, cluster.stationSpan?.from ?? null, cluster.stationSpan?.to ?? null, now, open.id);
    }
    // AI-2: dominant cause across the cluster's triaged free text (majority of
    // non-'unspecified' votes; never invented), plus one-line summaries in EN+BM.
    if (status === 'confirmed' && activeIncidentId) {
      const ids = cluster.members.map((m) => m.id);
      const causeRows = ids.length
        ? (db
            .prepare(
              `SELECT free_text, triage_json, wait_band FROM reports WHERE id IN (${ids.map(() => '?').join(',')})`,
            )
            .all(...ids) as { free_text: string | null; triage_json: string | null; wait_band: string | null }[])
        : [];
      const votes = new Map<string, number>();
      let maxWait: string | null = null;
      const waitOrder = ['<5', '5-15', '15-30', '30+'];
      for (const r of causeRows) {
        const t = r.triage_json
          ? (JSON.parse(r.triage_json) as { cause: Cause })
          : r.free_text
            ? triageOffline(r.free_text)
            : null;
        if (t && t.cause !== 'unspecified') votes.set(t.cause, (votes.get(t.cause) ?? 0) + 1);
        if (r.wait_band && (!maxWait || waitOrder.indexOf(r.wait_band) > waitOrder.indexOf(maxWait))) maxWait = r.wait_band;
      }
      let cause: Cause = 'unspecified';
      let top = 0;
      for (const [c, n] of votes) if (n > top) { top = n; cause = c as Cause; }
      const line = lineById(lineId);
      const sums = incidentSummaries({
        lineName: line?.nameEn ?? lineId,
        from: cluster.stationSpan?.from ?? null,
        to: cluster.stationSpan?.to ?? null,
        cause,
        reports: cluster.members.length,
        maxWaitBand: maxWait,
      });
      db.prepare(`UPDATE incidents SET cause = ?, summary_en = ?, summary_ms = ? WHERE id = ?`).run(cause, sums.en, sums.ms, activeIncidentId);
    }
  }

  const notice = db
    .prepare(`SELECT text, published_at, seeded FROM official_notices WHERE line_id = ? ORDER BY published_at DESC LIMIT 1`)
    .get(lineId) as { text: string; published_at: number; seeded: number } | undefined;

  return {
    lineId,
    status,
    confidence,
    explanation,
    cluster: {
      reports: cluster.members.length,
      stations: cluster.distinctStations,
      devices: cluster.distinctDevices,
      windowMinutes: cluster.windowMinutes,
      contradictions: cluster.contradictions.length,
      from: cluster.stationSpan?.from ?? null,
      to: cluster.stationSpan?.to ?? null,
    },
    baseline: {
      ...base,
      label: base.disrupted
        ? `Baseline (3+ in 10 min at one station): DISRUPTED via ${base.triggerStation}`
        : `Baseline (3+ in 10 min at one station): normal (max ${base.count} at ${base.triggerStation ?? 'any station'})`,
    },
    lastOfficial: notice
      ? {
          text: notice.text,
          publishedAt: notice.published_at,
          ageMinutes: Math.round((now - notice.published_at) / 60_000),
          seeded: notice.seeded === 1,
        }
      : null,
    activeIncidentId,
    computedAt: now,
  };
}

/**
 * Reporter reliability settlement (§8 Tier 3): when an incident resolves,
 * YES reports during its window count as agreeing with consensus,
 * NO reports inside the window as disagreeing. Coarse but honest, and it
 * only ever adjusts weights within [0.25, 1.5], never bans anyone.
 */
function settleReporterReliability(lineId: string, incidentId: string, now: number) {
  const db = getDb();
  const inc = db
    .prepare(`SELECT started_at, resolved_at FROM incidents WHERE id = ?`)
    .get(incidentId) as { started_at: number; resolved_at: number } | undefined;
  if (!inc) return;
  const rows = db
    .prepare(`SELECT device_id, is_delayed FROM reports WHERE line_id = ? AND created_at BETWEEN ? AND ?`)
    .all(lineId, inc.started_at - 10 * 60_000, inc.resolved_at ?? now) as { device_id: string; is_delayed: number }[];
  const up = db.prepare(
    `INSERT INTO device_stats (device_id, agreements, disagreements) VALUES (?, ?, ?)
     ON CONFLICT(device_id) DO UPDATE SET agreements = agreements + excluded.agreements, disagreements = disagreements + excluded.disagreements`,
  );
  for (const r of rows) {
    if (Number(r.is_delayed) === 1) up.run(r.device_id, 1, 0);
    else up.run(r.device_id, 0, 1);
  }
}

/** v3 §7.2 disruption surge, the highest-value push in the product. Dynamic import avoids a cycle. */
function fireSurge(lineId: string) {
  import('./regular.ts').then((m) => m.surgeNotify(lineId)).catch(() => {});
}

export function allLineStatuses(now = Date.now()): LineStatusResult[] {
  return GTFS_LINES.map((l) => computeLineStatus(l.id, now));
}
