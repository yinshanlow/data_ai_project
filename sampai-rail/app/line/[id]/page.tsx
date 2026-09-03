'use client';
/**
 * Surface 2, Line (§6.4): status + the reports behind it, 24h timeline,
 * reliability record vs published figures, stations with report-from-here,
 * and the cost meter with a full "How is this calculated?" disclosure.
 */
import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { StatusPill } from '@/components/StatusPill';
import { Source } from '@/components/Source';
import { MKBF } from '@/lib/evidence';
import { useI18n } from '@/lib/i18n';
import { Icon } from '@/components/icons';
import { useRouter } from 'next/navigation';

interface LineDetail {
  id: string;
  nameEn: string;
  shortName: string;
  caveats: string[];
  hasGtfs: boolean;
  status: {
    status: string;
    confidence: number;
    explanation: string;
    cluster: { reports: number; stations: number; devices: number; windowMinutes: number; contradictions: number; from: string | null; to: string | null };
    baseline: { disrupted: boolean; label: string };
    lastOfficial: { text: string; publishedAt: number; ageMinutes: number; seeded: boolean } | null;
  } | null;
  headway: { peakSecs: number; offPeakSecs: number } | null;
  incident: { cause: string | null; summaryEn: string | null; summaryMs: string | null } | null;
  impact: {
    available: boolean;
    reason: string | null;
    segment: { from: string; to: string; stations: number } | null;
    affectedDailyTrips: number;
    strandedDailyTrips: number;
    affectedPairs: number;
    strandedPairs: number;
    topStrandedDestinations: { station: string; trips: number }[];
    odWindow: string | null;
  };
  causeCounts: Record<string, number>;
  triageProvider: string;
  stations: { stopId: string; name: string }[];
  reports: {
    id: string;
    stationName: string;
    isDelayed: boolean;
    waitBand: string | null;
    couldBoard: string | null;
    freeText: string | null;
    createdAt: number;
    seeded: boolean;
  }[];
  notices: { text: string; publishedAt: number; seeded: boolean }[];
  mkbf: { valueKm: number; targetKm: number; asOf: string } | null;
  cilisosDisruptions: number | null;
  measured: { count: number; since: number | null; seededIncluded: boolean };
  weekdayMean: number | null;
  costMeter: {
    durationMin: number;
    weekdayMean: number;
    serviceMinutes: number;
    affectedTrips: number;
    grabSoloRm: number;
    excessSpendIfAllSwitchRm: number;
    splitFourRm: number;
  } | null;
}

function ago(ts: number): string {
  const min = Math.round((Date.now() - ts) / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ${min % 60}m ago`;
}

export default function LinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useI18n();
  const router = useRouter();
  const [d, setD] = useState<LineDetail | null>(null);
  const [showCalc, setShowCalc] = useState(false);
  const [showStations, setShowStations] = useState(false);
  const [lines, setLines] = useState<{ id: string; color: string | null }[]>([]);

  useEffect(() => {
    fetch('/api/lines').then((r) => r.json()).then((x) => x.available && setLines(x.lines)).catch(() => {});
  }, []);
  useEffect(() => {
    const poll = () =>
      fetch(`/api/line/${id}`)
        .then((r) => r.json())
        .then(setD)
        .catch(() => {});
    poll();
    const t = setInterval(poll, 10_000);
    return () => clearInterval(t);
  }, [id]);

  const backControl = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
        aria-label={t('common.back')}
        className="flex shrink-0 items-center justify-center rounded-lg border"
        style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
      >
        <Icon name="back" size={20} />
      </button>
    </div>
  );

  if (!d)
    return (
      <div className="space-y-3">
        {backControl}
        <p className="text-sm" style={{ color: 'var(--ink3)' }}>{t('common.loading')}</p>
      </div>
    );

  const pctOfTarget = d.mkbf ? Math.round((d.mkbf.valueKm / d.mkbf.targetKm) * 100) : null;
  const confirmed = d.status?.status === 'confirmed';
  const lineHex = (lines.find((l) => l.id === d.id)?.color ?? '888888').toUpperCase();

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link
          href="/"
          aria-label={t('line.back')}
          className="flex shrink-0 items-center justify-center rounded-lg border text-lg"
          style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
        >
          <Icon name="back" size={20} label={t('line.back')} />
        </Link>
        <h2 className="min-w-0 flex-1 truncate text-xl font-extrabold">{d.nameEn}</h2>
        {d.status && <StatusPill status={d.status.status} />}
      </div>

      {/* The answer, in one plain sentence, and the one action, always available. */}
      {d.status && (
        <section className="rounded-xl border p-4" style={{ borderColor: confirmed ? 'var(--bad)' : 'var(--rule)', background: 'var(--raised)', borderWidth: confirmed ? 2 : 1 }}>
          <p className="text-[19px] font-semibold leading-snug" style={{ color: 'var(--ink)' }}>
            {t(`line.hero.${d.status.status}`)}
          </p>
          {confirmed && d.status.cluster.from && d.status.cluster.from !== d.status.cluster.to && (
            <p className="mt-1 text-sm" style={{ color: 'var(--ink2)' }}>
              {d.status.cluster.from} ↔ {d.status.cluster.to}
            </p>
          )}
          <Link
            href={`/carpool/now?line=${d.id}`}
            className="mt-3 flex items-center justify-center rounded-lg text-sm font-extrabold"
            style={{ minHeight: confirmed ? 48 : 44, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
          >
            <span className="inline-flex items-center gap-1.5"><Icon name="carpool" size={16} /> {t('carpool.always')}</span>
          </Link>
        </section>
      )}

      {/* Stations as a route diagram: a rail in the line's own colour with a
          stop per station. This is what the page is for, so it comes first. */}
      {d.stations.length > 0 && (
        <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
          <p className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            {t('line.stations')} <span className="num" style={{ color: 'var(--ink3)' }}>{d.stations.length}</span> <Badge p="OFFICIAL" />
          </p>
          <ul className="mt-3">
            {(showStations ? d.stations : d.stations.slice(0, 6)).map((s, idx, arr) => (
              <li key={s.stopId} className="relative flex items-center gap-3" style={{ minHeight: 44 }}>
                {/* the rail */}
                <span aria-hidden className="relative flex w-3 shrink-0 justify-center self-stretch">
                  <span
                    style={{
                      position: 'absolute',
                      top: idx === 0 ? '50%' : 0,
                      bottom: idx === arr.length - 1 ? '50%' : 0,
                      width: 3,
                      background: `#${lineHex}`,
                    }}
                  />
                  <span
                    style={{
                      position: 'relative',
                      alignSelf: 'center',
                      width: 11,
                      height: 11,
                      borderRadius: '50%',
                      background: 'var(--raised)',
                      border: `3px solid #${lineHex}`,
                    }}
                  />
                </span>
                <Link
                  href={`/station/${s.stopId}`}
                  className="flex min-w-0 flex-1 items-center gap-1 text-sm font-medium"
                  style={{ color: 'var(--ink)' }}
                >
                  <span className="min-w-0 truncate">{s.name}</span>
                  <Icon name="chevronRight" size={14} className="opacity-40" />
                </Link>
                <Link
                  href={`/report?line=${d.id}&station=${s.stopId}`}
                  aria-label={`${t('line.reportHere')}: ${s.name}`}
                  className="flex shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-semibold"
                  style={{ minHeight: 36, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
                >
                  <Icon name="report" size={12} /> {t('line.reportHere')}
                </Link>
              </li>
            ))}
          </ul>
          {d.stations.length > 6 && (
            <button
              type="button"
              onClick={() => setShowStations((s) => !s)}
              aria-expanded={showStations}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border text-sm font-bold"
              style={{ minHeight: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
            >
              {showStations ? t('line.showLess') : t('line.showAll', { n: d.stations.length })}
              <Icon name={showStations ? 'chevronUp' : 'chevronDown'} size={14} />
            </button>
          )}
        </section>
      )}

      {!d.hasGtfs && (
        <p className="rounded-lg bg-zinc-100 p-3 text-sm text-zinc-600">{t('line.noGtfs')}</p>
      )}

      {/* What it costs HER to get out, not what it costs the network. */}
      {d.costMeter && (
        <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink3)' }}>{t('line.grabEstimate')}</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="num text-[32px] font-bold" style={{ color: 'var(--ink)' }}>RM{d.costMeter.splitFourRm.toFixed(2)}</span>
            <span className="text-sm" style={{ color: 'var(--ink2)' }}>{t('line.grabSplit')}</span>
          </p>
          <p className="text-sm" style={{ color: 'var(--ink3)' }}>
            {t('line.grabSolo')} <s className="num">RM{d.costMeter.grabSoloRm}</s> <Badge p="OFFICIAL" />
          </p>
          <Link
            href={`/carpool/now?line=${d.id}`}
            className="mt-3 flex items-center justify-center rounded-lg text-sm font-extrabold"
            style={{ minHeight: 48, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
          >
            <span className="inline-flex items-center gap-1.5"><Icon name="carpool" size={16} /> {t('carpool.start')}</span>
          </Link>
        </section>
      )}

      {/* Everything analytical sits behind one disclosure, under the stations:
          the page answers "is my line ok / what do I do" first. */}
      <details className="rounded-xl border" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
        <summary className="flex cursor-pointer items-center gap-2 px-4 text-sm font-bold" style={{ minHeight: 52, color: 'var(--ink2)' }}>
          <Icon name="analytics" size={16} /> {t('line.howWeKnow')}
        </summary>
        <div className="space-y-4 p-4 pt-0">

      {/* AI-3 impact panel, real OD data, or Unknown with the reason (§2.1) */}
      {(d.impact.available || (confirmed && d.impact.reason)) && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h3 className="text-sm font-bold">Network impact of this segment <Badge p="DERIVED" /></h3>
          {d.impact.available && d.impact.segment ? (
            <>
              <p className="mt-1 text-xs text-zinc-500">
                If {d.impact.segment.from}-{d.impact.segment.to} ({d.impact.segment.stations} stations) is out, based on
                mean daily station-pair demand ({d.impact.odWindow}):
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-zinc-50 p-2">
                  <p className="text-xl font-black tabular-nums">{d.impact.affectedDailyTrips.toLocaleString()}</p>
                  <p className="text-[11px] text-zinc-500">daily trips affected ({d.impact.affectedPairs.toLocaleString()} OD pairs rerouted or cut)</p>
                </div>
                <div className="rounded-lg bg-red-50 p-2">
                  <p className="text-xl font-black tabular-nums text-red-700">{d.impact.strandedDailyTrips.toLocaleString()}</p>
                  <p className="text-[11px] text-red-800">daily trips with NO alternative rail path ({d.impact.strandedPairs.toLocaleString()} pairs)</p>
                </div>
              </div>
              {d.impact.topStrandedDestinations.length > 0 && (
                <p className="mt-2 text-xs text-zinc-600">
                  Most-stranded destinations (carpool pre-warm signal):{' '}
                  {d.impact.topStrandedDestinations.map((x) => `${x.station} (~${x.trips.toLocaleString()})`).join(' · ')}
                </p>
              )}
              <p className="mt-1 text-[10px] text-zinc-400">
                AI-3: GTFS network graph + ridership_od_rapidrail_daily. The OD data has NO time-of-day dimension, so these
                are daily figures, not peak-hour. Interchanges inferred by matching station names (no transfers.txt exists).
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-zinc-500">{t('data.unknown')}, {d.impact.reason}</p>
          )}
        </section>
      )}

      {/* Reliability record (§6.4) */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">{t('line.reliability')}</h3>
        <div className="mt-2 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg bg-zinc-50 p-2">
            <p className="text-2xl font-black tabular-nums">{d.measured.count}</p>
            <p className="text-[11px] text-zinc-500">
              {t('line.ourCount')} <Badge p="COMMUNITY" /> {d.measured.seededIncluded && <Badge p="SEEDED" />}
            </p>
          </div>
          <div className="rounded-lg bg-zinc-50 p-2">
            <p className="text-2xl font-black tabular-nums">{d.cilisosDisruptions ?? ','}</p>
            <p className="text-[11px] text-zinc-500">
              Cilisos count, Nov 2022-Oct 2025 <Badge p="OFFICIAL" />
            </p>
          </div>
        </div>
        {d.mkbf ? (
          <div className="mt-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className={pctOfTarget! < 30 ? 'font-extrabold text-red-700' : 'font-medium'}>
                MKBF {d.mkbf.asOf}: {d.mkbf.valueKm.toLocaleString()} km
                <Source source={MKBF.source} />
              </span>
              <span className={`tabular-nums font-bold ${pctOfTarget! < 30 ? 'text-red-700' : 'text-zinc-700'}`}>
                {pctOfTarget}% {t('common.ofTarget')} {d.mkbf.targetKm.toLocaleString()} km
              </span>
            </div>
            <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-zinc-100" role="img" aria-label={`${pctOfTarget}% of MKBF target`}>
              <div
                className={`h-full rounded-full ${pctOfTarget! >= 100 ? 'bg-emerald-500' : pctOfTarget! >= 60 ? 'bg-amber-500' : 'bg-red-500'}`}
                style={{ width: `${Math.min(pctOfTarget!, 100)}%` }}
              />
            </div>
            {d.id === 'kelana-jaya' && (
              <p className="mt-1 text-[11px] font-semibold text-red-700">
                The busiest trunk line runs at a quarter of its reliability target. <Badge p="OFFICIAL" />
              </p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs text-zinc-500">
            MKBF: {t('data.unknown')}, no published per-line MKBF for this line. <Badge p="OFFICIAL" />
          </p>
        )}
        {d.caveats.map((c, i) => (
          <p key={i} className="mt-2 text-[11px] text-zinc-500">{c}</p>
        ))}
      </section>

      {/* 24h timeline */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">{t('line.timeline')}</h3>
        {d.reports.length === 0 && d.notices.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">{t('now.noReports')}</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {[
              ...d.notices.map((n) => ({ kind: 'notice' as const, at: n.publishedAt, n })),
              ...d.reports.map((r) => ({ kind: 'report' as const, at: r.createdAt, r })),
            ]
              .sort((a, b) => b.at - a.at)
              .slice(0, 40)
              .map((item, i) =>
                item.kind === 'notice' ? (
                  <li key={`n${i}`} className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900">
                    <span className="font-bold">{ago(item.at)}</span> · “{item.n.text}” <Badge p="OFFICIAL" />{' '}
                    {item.n.seeded && <Badge p="SEEDED" />}
                  </li>
                ) : (
                  <li key={item.r.id} className="flex items-start gap-2 rounded-lg bg-zinc-50 p-2 text-xs text-zinc-700">
                    <Icon name={item.r.isDelayed ? 'alert' : 'check'} size={14} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{item.r.stationName}</span> · {ago(item.at)}
                      {item.r.waitBand && ` · waited ${item.r.waitBand} min`}
                      {item.r.couldBoard === 'full1' && ' · full, waited 1 train'}
                      {item.r.couldBoard === 'full2' && ' · full, waited 2+'}
                      {item.r.freeText && <span className="block italic text-zinc-500">“{item.r.freeText}”</span>}
                    </span>
                    <span className="shrink-0">
                      <Badge p="COMMUNITY" /> {item.r.seeded && <Badge p="SEEDED" />}
                    </span>
                  </li>
                ),
              )}
          </ul>
        )}
      </section>

        </div>
      </details>

    </div>
  );
}
