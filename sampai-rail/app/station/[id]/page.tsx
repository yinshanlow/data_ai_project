'use client';
/**
 * Surface, Station (v3 §5.5): which lines stop here, the timetable PULSE
 * deleted (first/last train + service bands), scheduled next-train estimate,
 * accessibility, interchanges, nearby bus stops (feeders first), and
 * report-from-here.
 */
import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { StatusPill } from '@/components/StatusPill';
import { useI18n } from '@/lib/i18n';
import { Icon } from '@/components/icons';
import { LineChip } from '@/components/LineChip';
import { useRouter } from 'next/navigation';

interface StationData {
  reports: { id: string; lineId: string; isDelayed: boolean; waitBand: string | null; couldBoard: string | null; freeText: string | null; createdAt: number; seeded: boolean }[];
  stopId: string;
  name: string;
  isOku: boolean | null;
  lines: { id: string; shortName: string; nameEn: string; status: string }[];
  interchanges: { stopId: string; lineId: string; shortName: string }[];
  timetables: {
    lineId: string;
    routeId: string;
    direction: number;
    headsign: string | null;
    serviceId: string;
    firstTrain: string;
    lastTrain: string;
    bands: { from: string; to: string; everyMin: number }[];
    nextInMin: number | null;
    currentHeadwayMin: number | null;
  }[];
  nearbyBusStops: { stopId: string; name: string; distanceM: number; routes: string[] }[];
}

function ago(ts: number): string {
  const min = Math.round((Date.now() - ts) / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

export default function StationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useI18n();
  const router = useRouter();
  const [d, setD] = useState<StationData | null>(null);
  const [err, setErr] = useState(false);
  const [lines, setLines] = useState<{ id: string; color: string | null }[]>([]);
  const lineColor = (id: string) => lines.find((l) => l.id === id)?.color ?? null;

  useEffect(() => {
    fetch('/api/lines').then((r) => r.json()).then((d) => d.available && setLines(d.lines)).catch(() => {});
  }, []);
  useEffect(() => {
    fetch(`/api/station/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setD)
      .catch(() => setErr(true));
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

  if (err)
    return (
      <div className="space-y-3">
        {backControl}
        <p className="text-sm" style={{ color: 'var(--ink2)' }}>{t('data.unknown')}, unknown station.</p>
      </div>
    );
  if (!d)
    return (
      <div className="space-y-3">
        {backControl}
        <p className="text-sm" style={{ color: 'var(--ink3)' }}>{t('common.loading')}</p>
      </div>
    );

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <Link
            href="/"
            aria-label={t('line.back')}
            className="flex shrink-0 items-center justify-center rounded-lg border text-lg"
            style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
          >
            <Icon name="back" size={20} label={t('line.back')} />
          </Link>
          <h2 className="min-w-0 flex-1 truncate text-xl font-extrabold">{d.name}</h2>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
          {d.lines.map((l) => (
            <Link key={l.id} href={`/line/${l.id}`} className="inline-flex items-center gap-1">
              <LineChip code={l.shortName} color={lineColor(l.id)} size="sm" />
              <StatusPill status={l.status} />
            </Link>
          ))}
        </p>
        {d.isOku !== null && (
          <p className="mt-1 text-xs text-zinc-600">
            {d.isOku && <Icon name="accessible" size={13} />} {d.isOku ? t('station.oku.yes') : t('station.oku.no')} <Badge p="OFFICIAL" />
          </p>
        )}
      </div>

      {/* What commuters reported here in the last 24 hours. */}
      <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
        <p className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
          {t('station.reports')} <Badge p="COMMUNITY" />
        </p>
        {d.reports.length === 0 ? (
          <p className="mt-1.5 text-sm" style={{ color: 'var(--ink3)' }}>{t('station.reports.none')}</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {d.reports.map((r) => (
              <li key={r.id} className="flex items-start gap-2 rounded-lg p-2 text-xs" style={{ background: 'var(--sunk)', color: 'var(--ink2)' }}>
                <span className="mt-0.5" style={{ color: r.isDelayed ? 'var(--bad)' : 'var(--ok)' }}>
                  <Icon name={r.isDelayed ? 'alert' : 'check'} size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                    {r.isDelayed ? t('station.reports.delayed') : t('station.reports.fine')}
                  </span>
                  {' · '}{ago(r.createdAt)}
                  {r.waitBand && ` · ${t('station.waited', { band: r.waitBand })}`}
                  {r.couldBoard === 'full1' && ` · ${t('report.board.full1')}`}
                  {r.couldBoard === 'full2' && ` · ${t('report.board.full2')}`}
                  {r.freeText && <span className="block italic">&ldquo;{r.freeText}&rdquo;</span>}
                </span>
                {r.seeded && <Badge p="SEEDED" />}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Timetable, first/last + bands (the schedule PULSE deleted) */}
      {d.timetables.map((tt, i) => (
        <section key={i} className="rounded-xl border border-zinc-200 bg-white p-4">
          <h3 className="text-sm font-bold">
            {tt.headsign ?? `${tt.routeId} dir ${tt.direction}`}{' '}
            <span className="font-normal text-zinc-400">· {tt.serviceId}</span> <Badge p="OFFICIAL" />
          </h3>
          {tt.nextInMin !== null ? (
            <p className="mt-1 text-sm">
              {t('station.next', { min: tt.nextInMin, every: tt.currentHeadwayMin ?? '?' })}{' '}
              <span className="text-[10px] text-zinc-400">{t('station.next.note')}</span>
            </p>
          ) : (
            <p className="mt-1 text-sm text-zinc-500">{t('station.notRunning')}</p>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-zinc-50 p-2">
              <p className="text-lg font-black tabular-nums">{tt.firstTrain}</p>
              <p className="text-[11px] text-zinc-500">{t('station.first')}</p>
            </div>
            <div className="rounded-lg bg-zinc-50 p-2">
              <p className="text-lg font-black tabular-nums">{tt.lastTrain}</p>
              <p className="text-[11px] text-zinc-500">{t('station.last')}</p>
            </div>
          </div>
          <table className="mt-2 w-full text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide text-zinc-400">
                <th className="py-0.5">{t('station.band')}</th>
                <th className="py-0.5 text-right">{t('station.every')}</th>
              </tr>
            </thead>
            <tbody>
              {tt.bands.map((b, j) => (
                <tr key={j} className="border-t border-zinc-100">
                  <td className="py-1 tabular-nums">{b.from}-{b.to}</td>
                  <td className="py-1 text-right font-semibold tabular-nums">{b.everyMin} min</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[10px] text-zinc-400">{t('station.bands.note')}</p>
        </section>
      ))}

      {/* Interchanges */}
      {d.interchanges.length > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h3 className="text-sm font-bold">{t('station.interchange')}</h3>
          <p className="mt-1 flex flex-wrap gap-1.5">
            {d.interchanges.map((x) => (
              <Link key={x.stopId} href={`/station/${x.stopId}`} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1.5" style={{ borderColor: 'var(--rule)' }}>
                <LineChip code={x.shortName} color={lineColor(x.lineId)} size="sm" />
                <Icon name="chevronRight" size={12} />
              </Link>
            ))}
          </p>
        </section>
      )}

      {/* Nearby bus stops, feeders first-class */}
      {d.nearbyBusStops.length > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h3 className="text-sm font-bold">{t('station.buses')} <Badge p="OFFICIAL" /></h3>
          <ul className="mt-1 space-y-1 text-sm">
            {d.nearbyBusStops.map((s) => (
              <li key={s.stopId}>
                <span className="font-semibold">{s.name}</span>{' '}
                <span className="text-xs text-zinc-500">({s.distanceM} m)</span>
                <span className="block text-xs text-zinc-600">
                  {s.routes.map((r) =>
                    r.endsWith('·feeder') ? `${r.replace('·feeder', '')} (${t('map.feeder')})` : r.replace('·brt', ' (BRT)'),
                  ).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-zinc-500">{t('station.buses.note')}</p>
        </section>
      )}

      <Link
        href={`/report?line=${d.lines[0]?.id ?? ''}&station=${d.stopId}`}
        className="flex min-h-[48px] items-center justify-center rounded-xl bg-zinc-900 text-sm font-extrabold text-white"
      >
        <span className="inline-flex items-center gap-1.5"><Icon name="report" size={16} /> {t('line.reportHere')}</span>
      </Link>
    </div>
  );
}
