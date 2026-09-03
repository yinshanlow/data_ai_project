'use client';
/**
 * Surface 5, Record (§4.7): our measured reliability next to the published
 * figures. Non-accusatory: the definitional gap is explained, the 252 vs 177
 * discrepancy is presented as an open question.
 */
import { useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { Source } from '@/components/Source';
import { StalenessCounter } from '@/components/StalenessCounter';
import { DISRUPTION_COUNTS, MKBF, PUBLISHER_CAVEAT } from '@/lib/evidence';
import { LINES } from '@/lib/lines';
import { useI18n } from '@/lib/i18n';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';

interface StatsResponse {
  available: boolean;
  reason?: string;
  meta?: { ridership?: { fetchedAt: string; latest: string } };
  weekdayWeekend?: {
    from: string;
    to: string;
    lines: {
      id: string;
      nameEn: string;
      weekdayMean: number;
      weekendMean: number;
      dropPct: number;
      weekdayN: number;
      weekendN: number;
    }[];
  };
}

interface RecordResponse {
  measured: { confirmedDisruptions: number; measuringSince: string | null; seededIncluded: boolean };
  stranding: {
    available: boolean;
    reason: string | null;
    odWindow: string | null;
    scores: { lineId: string; lineDailyTrips: number; strandedIfLineFails: number; strandingScore: number | null }[];
  };
}

export default function RecordPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [rec, setRec] = useState<RecordResponse | null>(null);
  useEffect(() => {
    fetch('/api/stats').then((r) => r.json()).then(setStats).catch(() => setStats(null));
    fetch('/api/record').then((r) => r.json()).then(setRec).catch(() => setRec(null));
  }, []);

  return (
    <div className="space-y-6">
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
        <h2 className="text-xl font-bold">{t('record.title')}</h2>
        <p className="text-sm text-zinc-500">{t('record.subtitle')}</p>
      </div>

      {/* Our measured count vs official */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Our measured disruption count</h3>
          <Badge p="COMMUNITY" />
        </div>
        {rec === null ? (
          <p className="mt-2 text-sm text-zinc-500">{t('common.loading')}</p>
        ) : rec.measured.measuringSince === null ? (
          <p className="mt-2 text-sm text-zinc-700">
            <span className="text-3xl font-black tabular-nums">{rec.measured.confirmedDisruptions}</span>{' '}
            confirmed disruptions recorded by this instance. Measurement begins when commuter
            reports start arriving, this instance has not yet received any. An honest zero,
            not a missing number.
          </p>
        ) : (
          <p className="mt-2 text-sm text-zinc-700">
            <span className="text-3xl font-black tabular-nums">{rec.measured.confirmedDisruptions}</span>{' '}
            confirmed disruption{rec.measured.confirmedDisruptions === 1 ? '' : 's'} since {rec.measured.measuringSince}, detected
            by AI-1 clustering over commuter reports.{' '}
            {rec.measured.seededIncluded && (
              <>
                Includes the demo scenario <Badge p="SEEDED" />, run <code>npm run seed:clear</code> to measure from zero.
              </>
            )}
          </p>
        )}
      </section>

      {/* AI-3: what a whole-line failure strands (real OD data, or Unknown) */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">If a whole line fails, who has no rail alternative?</h3>
          <Badge p="DERIVED" />
        </div>
        {rec === null ? (
          <p className="mt-2 text-sm text-zinc-500">{t('common.loading')}</p>
        ) : !rec.stranding.available ? (
          <p className="mt-2 text-sm text-zinc-500">{t('data.unknown')}, {rec.stranding.reason}</p>
        ) : (
          <>
            <p className="mt-1 text-xs text-zinc-500">
              AI-3 stranding score: share of each line&apos;s daily station-pair demand with no alternative rail path if the
              line stops. Mean daily OD demand, {rec.stranding.odWindow}. Daily, not peak-hour, the OD data has no
              time-of-day dimension.
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-zinc-500">
                    <th className="py-1 pr-2">Line</th>
                    <th className="py-1 pr-2 text-right">Daily trips touching line</th>
                    <th className="py-1 pr-2 text-right">Stranded if line fails</th>
                    <th className="py-1 text-right">Stranding score</th>
                  </tr>
                </thead>
                <tbody>
                  {[...rec.stranding.scores].sort((a, b) => (b.strandingScore ?? -1) - (a.strandingScore ?? -1)).map((s) => (
                    <tr key={s.lineId} className="border-t border-zinc-100">
                      <td className="py-1.5 pr-2 font-semibold">{s.lineId}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{s.lineDailyTrips.toLocaleString()}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{s.strandedIfLineFails.toLocaleString()}</td>
                      <td className={`py-1.5 text-right font-bold tabular-nums ${(s.strandingScore ?? 0) > 0.5 ? 'text-red-700' : ''}`}>
                        {s.strandingScore === null ? 'Unknown, not in OD data yet' : `${(s.strandingScore * 100).toFixed(1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <StalenessCounter />

      {/* Three counts of the same thing */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          Three counts of the same thing <Badge p="OFFICIAL" />
        </h3>
        <p className="mt-1 text-xs text-zinc-500">
          Annual Klang Valley rail disruption counts, by source.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-500">
                <th className="py-1.5 pr-2 font-medium">Source</th>
                <th className="py-1.5 pr-2 text-right font-medium">2022</th>
                <th className="py-1.5 pr-2 text-right font-medium">2023</th>
                <th className="py-1.5 pr-2 text-right font-medium">2024</th>
                <th className="py-1.5 pr-2 text-right font-medium">2025</th>
                <th className="py-1.5 text-right font-medium">Jan-May 2026</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-zinc-100">
                <td className="py-2 pr-2">
                  Minister, press statement
                  <Source source={DISRUPTION_COUNTS.ministerPress.source} />
                </td>
                {['2022', '2023', '2024', '2025'].map((y) => (
                  <td key={y} className="py-2 pr-2 text-right tabular-nums">
                    {DISRUPTION_COUNTS.ministerPress.years[y]}
                  </td>
                ))}
                <td className="py-2 text-right text-zinc-400">,</td>
              </tr>
              <tr className="border-b border-zinc-100">
                <td className="py-2 pr-2">
                  Minister, written parliamentary reply
                  <Source source={DISRUPTION_COUNTS.ministerParliament.source} />
                </td>
                {['2022', '2023', '2024', '2025', 'Jan-May 2026'].map((y) => (
                  <td key={y} className="py-2 pr-2 text-right tabular-nums">
                    {DISRUPTION_COUNTS.ministerParliament.years[y]}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2 pr-2">
                  Cilisos, from @myrapidkl posts
                  <Source source={DISRUPTION_COUNTS.cilisos.source} />
                </td>
                <td colSpan={5} className="py-2 text-right text-xs text-zinc-600">
                  {DISRUPTION_COUNTS.cilisos.total} announcements, {DISRUPTION_COUNTS.cilisos.period}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-3 space-y-2 text-xs text-zinc-700">
          <p className="rounded-lg bg-zinc-50 p-2">
            <strong>Why the counts differ:</strong> {DISRUPTION_COUNTS.definitionalGap}
          </p>
          <p className="rounded-lg bg-amber-50 p-2 border border-amber-200">
            <strong>Open question:</strong> {DISRUPTION_COUNTS.unreconciled}
          </p>
          <p className="rounded-lg bg-zinc-50 p-2">
            <strong>External corroboration:</strong> Cilisos counted{' '}
            {DISRUPTION_COUNTS.cilisos.october2025} disruptions in October 2025 alone, versus 31
            officially for the entire year.
            <Source source={DISRUPTION_COUNTS.cilisos.source} />
          </p>
        </div>
      </section>

      {/* MKBF vs target */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          MKBF vs target, {MKBF.asOf} <Badge p="OFFICIAL" />
          <Source source={MKBF.source} />
        </h3>
        <p className="mt-1 text-xs text-zinc-500">{MKBF.definition}</p>
        <ul className="mt-3 space-y-3">
          {[...LINES]
            .filter((l) => l.mkbf)
            .sort((a, b) => a.mkbf!.valueKm / a.mkbf!.targetKm - b.mkbf!.valueKm / b.mkbf!.targetKm)
            .map((l) => {
              const pct = Math.round((l.mkbf!.valueKm / l.mkbf!.targetKm) * 100);
              const isKJ = l.id === 'kelana-jaya';
              return (
                <li key={l.id}>
                  <div className="flex items-baseline justify-between text-xs">
                    <span className={isKJ ? 'font-extrabold text-red-700' : 'font-medium'}>
                      {l.nameEn}
                    </span>
                    <span className="tabular-nums text-zinc-600">
                      {l.mkbf!.valueKm.toLocaleString()} km ·{' '}
                      <strong className={isKJ ? 'text-red-700' : ''}>{pct}%</strong>{' '}
                      {t('common.ofTarget')} {l.mkbf!.targetKm.toLocaleString()} km
                    </span>
                  </div>
                  <div
                    className="mt-1 h-3 w-full overflow-hidden rounded-full bg-zinc-100"
                    role="img"
                    aria-label={`${l.nameEn}: ${pct}% of MKBF target`}
                  >
                    <div
                      className={`h-full rounded-full ${
                        pct >= 100 ? 'bg-emerald-500' : pct >= 60 ? 'bg-amber-500' : 'bg-red-500'
                      }`}
                      style={{ width: `${Math.min(pct, 100)}%` }}
                    />
                  </div>
                  {isKJ && (
                    <p className="mt-1 text-[11px] font-semibold text-red-700">
                      The busiest trunk line, 302,283 trips on 31 Jul 2026, runs at a quarter of
                      its reliability target.
                    </p>
                  )}
                </li>
              );
            })}
        </ul>
        <p className="mt-3 rounded-lg bg-zinc-50 p-2 text-xs text-zinc-700">
          System-wide MKBF: {MKBF.systemWide.valueKm.toLocaleString()} km as at{' '}
          {MKBF.systemWide.asOf}, against a {MKBF.systemWide.targetKm.toLocaleString()} km target
          for {MKBF.systemWide.targetBy}. <Badge p="OFFICIAL" /> {MKBF.systemWide.caveat}
        </p>
      </section>

      {/* Weekday vs weekend, DERIVED live */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          The users are working adults <Badge p="DERIVED" />
        </h3>
        <p className="mt-1 text-xs text-zinc-500">
          Weekday vs weekend mean daily trips, 18-31 July 2026, computed live by this app from
          the downloaded ridership_headline data (CC BY 4.0, data.gov.my).
        </p>
        {stats === null ? (
          <p className="mt-3 text-sm text-zinc-500">{t('common.loading')}</p>
        ) : !stats.available ? (
          <p className="mt-3 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
            {t('data.unknown')}, {stats.reason}
          </p>
        ) : (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs text-zinc-500">
                    <th className="py-1.5 pr-2 font-medium">{t('common.line')}</th>
                    <th className="py-1.5 pr-2 text-right font-medium">{t('common.weekday')}</th>
                    <th className="py-1.5 pr-2 text-right font-medium">{t('common.weekend')}</th>
                    <th className="py-1.5 text-right font-medium">{t('common.drop')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats
                    .weekdayWeekend!.lines.slice()
                    .sort((a, b) => a.dropPct - b.dropPct)
                    .map((l) => (
                      <tr key={l.id} className="border-b border-zinc-100">
                        <td className="py-2 pr-2">{l.nameEn}</td>
                        <td className="py-2 pr-2 text-right tabular-nums">
                          {Math.round(l.weekdayMean).toLocaleString()}
                        </td>
                        <td className="py-2 pr-2 text-right tabular-nums">
                          {Math.round(l.weekendMean).toLocaleString()}
                        </td>
                        <td
                          className={`py-2 text-right tabular-nums font-semibold ${
                            l.dropPct < -40 ? 'text-red-700' : 'text-zinc-700'
                          }`}
                        >
                          {l.dropPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              LRT3 Shah Alam excluded: free-trial period (free rides until 14 Aug 2026), not
              fare-paying demand. Monorail&apos;s shallow drop is the control case, the
              leisure/tourist line behaves differently. {PUBLISHER_CAVEAT}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
