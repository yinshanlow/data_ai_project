'use client';
/**
 * Surface 6, Evidence (§4.8): why this app exists. Every claim with its
 * source, plus the verified absences, absence of data is a finding.
 */
import { useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { Source } from '@/components/Source';
import {
  SCALE,
  WORKING_ADULTS,
  MONEY,
  INFO_DEMAND,
  DATA_SOURCES,
  PUBLISHER_CAVEAT,
  VERIFIED_ABSENCES,
  CROWDSOURCE_CLAIM,
  PRIOR_ART,
  COLD_START_WARNING,
  SAFETY_GAP,
} from '@/lib/evidence';
import { useI18n } from '@/lib/i18n';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';

interface LatestDay {
  date: string;
  lines: { id: string; nameEn: string; trips: number }[];
}

export default function EvidencePage() {
  const { t } = useI18n();
  const router = useRouter();
  const [latest, setLatest] = useState<LatestDay | null | 'unavailable'>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((s) => {
        setLatest(s.available && s.latestDay ? s.latestDay : 'unavailable');
        setFetchedAt(s.meta?.ridership?.fetchedAt ?? null);
      })
      .catch(() => setLatest('unavailable'));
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
        <h2 className="text-xl font-bold">{t('evidence.title')}</h2>
        <p className="text-sm text-zinc-500">{t('evidence.subtitle')}</p>
      </div>

      {/* The problem in one sentence */}
      <section className="rounded-xl border border-zinc-900 bg-zinc-900 p-4 text-zinc-100">
        <p className="text-sm leading-relaxed">
          Malaysia publishes near-real-time open data on <em>how many people ride</em> the
          LRT/MRT, and nothing structured on <em>whether the service actually worked</em>, so
          1.2 million daily riders find out their train is broken by standing on the platform.
        </p>
        <p className="mt-2 text-xs text-zinc-400">{CROWDSOURCE_CLAIM}</p>
      </section>

      {/* Scale, live from real data */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          Scale <Badge p="DERIVED" />
        </h3>
        {latest === null ? (
          <p className="mt-2 text-sm text-zinc-500">{t('common.loading')}</p>
        ) : latest === 'unavailable' ? (
          <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
            {t('data.unknown')}, {t('data.notFetched')}
          </p>
        ) : (
          <>
            <p className="mt-1 text-xs text-zinc-500">
              Latest day of published data: <strong>{latest.date}</strong>
              {fetchedAt && ` · ${t('data.fetchedAt', { date: new Date(fetchedAt).toLocaleDateString() })}`}
            </p>
            <ul className="mt-2 divide-y divide-zinc-100 text-sm">
              {latest.lines
                .slice()
                .sort((a, b) => b.trips - a.trips)
                .map((l) => (
                  <li key={l.id} className="flex justify-between py-1.5">
                    <span>{l.nameEn}</span>
                    <span className="tabular-nums">
                      {Number.isNaN(l.trips) ? t('data.unknown') : l.trips.toLocaleString()}
                    </span>
                  </li>
                ))}
              <li className="flex justify-between py-1.5 font-bold">
                <span>{t('common.total')}</span>
                <span className="tabular-nums">
                  {latest.lines
                    .reduce((s, l) => s + (Number.isNaN(l.trips) ? 0 : l.trips), 0)
                    .toLocaleString()}
                </span>
              </li>
            </ul>
            <p className="mt-1 text-[11px] text-zinc-500">{PUBLISHER_CAVEAT}</p>
          </>
        )}
        <div className="mt-3 space-y-1 text-xs text-zinc-700">
          <p>
            {SCALE.july2026Trips.label}: <strong>30.5 million</strong> ({SCALE.july2026Trips.detail}){' '}
            <Badge p="OFFICIAL" />
            <Source source={SCALE.july2026Trips.source} />
          </p>
          <p>
            {SCALE.catchment.label}: <strong>≈9.6 million people</strong> ({SCALE.catchment.detail}){' '}
            <Badge p="OFFICIAL" />
            <Source source={SCALE.catchment.source} />
          </p>
          <p className="rounded-lg bg-amber-50 border border-amber-200 p-2">! {SCALE.lrt3Caveat}</p>
        </div>
      </section>

      {/* Who rides */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          Who rides, provable, not assumed <Badge p="OFFICIAL" />
        </h3>
        <p className="mt-1 text-xs text-zinc-500">
          The weekday/weekend computation itself is on the Record page ({WORKING_ADULTS.computationNote})
        </p>
        <ul className="mt-2 space-y-2 text-sm text-zinc-700">
          {WORKING_ADULTS.surveys.map((s, i) => (
            <li key={i}>
              {s.claim}
              <Source source={s.source} />
            </li>
          ))}
          <li className="text-xs text-zinc-500">{WORKING_ADULTS.monorailControl}</li>
        </ul>
      </section>

      {/* The money */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          The money <Badge p="OFFICIAL" />
        </h3>
        <ul className="mt-2 space-y-2 text-sm text-zinc-700">
          <li>
            {MONEY.my50.label}. {MONEY.my50.detail}
            <Source source={MONEY.my50.source} />
          </li>
          <li>
            {MONEY.subscribers.label}, {MONEY.subscribers.detail}
            <Source source={MONEY.subscribers.source} />
          </li>
          <li>
            {MONEY.subsidy.label}
            <Source source={MONEY.subsidy.source} />
          </li>
          <li>
            {MONEY.grab.label}: {MONEY.grab.detail} {MONEY.grab.workedExample.label}{' '}
            {MONEY.grab.monthlyComparison.label}
            <Source source={MONEY.grab.source} />
          </li>
        </ul>
      </section>

      {/* Demand for the information */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          Demand for the information itself <Badge p="OFFICIAL" />
        </h3>
        <ul className="mt-2 space-y-2 text-sm text-zinc-700">
          {INFO_DEMAND.map((d, i) => (
            <li key={i}>
              {d.claim}
              <Source source={d.source} />
            </li>
          ))}
          <li>
            {SAFETY_GAP.claim}
            <Source source={SAFETY_GAP.source} />
          </li>
        </ul>
      </section>

      {/* What exists */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">
          The data this app runs on <Badge p="OFFICIAL" />
        </h3>
        <ul className="mt-2 space-y-3 text-sm">
          {DATA_SOURCES.map((d) => (
            <li key={d.name} className="rounded-lg bg-zinc-50 p-2">
              <p className="font-semibold">{d.name}</p>
              <p className="text-xs text-zinc-600">{d.what}</p>
              <p className="text-xs text-zinc-500">{d.access}</p>
              {d.url && (
                <a
                  href={d.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block break-all text-xs text-sky-700 underline"
                >
                  {d.url}
                </a>
              )}
              <p className="mt-1 text-xs text-zinc-700">{d.usedHere}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* What we could not find */}
      <section className="rounded-xl border-2 border-dashed border-zinc-300 bg-white p-4">
        <h3 className="text-sm font-bold">What we could not find, verified absences</h3>
        <p className="mt-1 text-xs text-zinc-500">
          Verified absence is a finding. These absences are the design constraint the whole app is
          built around.
        </p>
        <ul className="mt-2 space-y-2 text-sm text-zinc-700">
          {VERIFIED_ABSENCES.map((a, i) => (
            <li key={i}>
              <span className="font-semibold">x {a.absence}.</span>
              {a.detail && <span className="text-zinc-600"> {a.detail}</span>}
              {a.url && (
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block break-all text-xs text-sky-700 underline"
                >
                  {a.url}
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Prior art */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="text-sm font-bold">Prior art, so we don&apos;t claim too much</h3>
        <ul className="mt-2 space-y-2 text-sm text-zinc-700">
          {PRIOR_ART.map((p) => (
            <li key={p.name}>
              <span className="font-semibold">{p.name}:</span> {p.finding}
            </li>
          ))}
        </ul>
        <div className="mt-3 rounded-lg bg-red-50 border border-red-200 p-3">
          <p className="text-xs font-bold text-red-900">
            Cold-start precedent, and it is a warning: {COLD_START_WARNING.headline}
          </p>
          <ul className="mt-1 space-y-1 text-xs text-red-900/90">
            {COLD_START_WARNING.cases.map((c) => (
              <li key={c.name}>
                <span className="font-semibold">{c.name}:</span> {c.finding}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs font-semibold text-red-900">
            {COLD_START_WARNING.designConsequence}
          </p>
        </div>
      </section>
    </div>
  );
}
