'use client';
/**
 * Surface 1, Now (§6.1): every line's community status, with the evidence
 * behind it, the last official word and its age, and the scheduled headway.
 * Polls every 10s (justified in DECISIONS.md, simple, robust, adequate).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { LineChip } from '@/components/LineChip';
import { StatusPill } from '@/components/StatusPill';
import { useI18n } from '@/lib/i18n';
import dynamic from 'next/dynamic';
import { Icon } from '@/components/icons';

const LiveMap = dynamic(() => import('@/components/LiveMap').then((m) => m.LiveMap), { ssr: false });

interface LineMeta {
  id: string;
  nameEn: string;
  shortName: string;
  color: string | null;
  textColor: string | null;
  stopCount: number;
  headway: { peakSecs: number; offPeakSecs: number } | null;
  caveats: string[];
}
interface Status {
  lineId: string;
  status: string;
  confidence: number;
  explanation: string;
  cluster: { reports: number; stations: number; devices: number; windowMinutes: number; contradictions: number };
  lastOfficial: { text: string; publishedAt: number; ageMinutes: number; seeded: boolean } | null;
}

export default function NowPage() {
  const { t } = useI18n();
  const [lines, setLines] = useState<LineMeta[] | null>(null);
  const [linesErr, setLinesErr] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});

  useEffect(() => {
    fetch('/api/lines')
      .then((r) => r.json())
      .then((d) => (d.available ? setLines(d.lines) : setLinesErr(d.reason)))
      .catch(() => setLinesErr('Request failed'));
    const poll = () =>
      fetch('/api/status')
        .then((r) => r.json())
        .then((d) => {
          if (!d.available) return;
          const map: Record<string, Status> = {};
          for (const s of d.statuses) map[s.lineId] = s;
          setStatuses(map);
        })
        .catch(() => {});
    poll();
    const id = setInterval(poll, 10_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="space-y-4">
      {/* Live map, always on, the first thing the screen says (product owner direction). */}
      <LiveMap />

      {linesErr && (
        <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
          {t('data.unknown')}, {linesErr}
        </p>
      )}
      {!lines && !linesErr && <p className="text-sm text-zinc-500">{t('common.loading')}</p>}

      <ul className="space-y-2.5">
        {(lines ?? []).map((l) => {
          const s = statuses[l.id];
          const confirmed = s?.status === 'confirmed';
          return (
            <li key={l.id} className="rounded-xl border p-3" style={{ background: 'var(--raised)', borderColor: confirmed ? 'var(--bad)' : 'var(--rule)', borderWidth: confirmed ? 2 : 1 }}>
              <Link href={`/line/${l.id}`} className="block">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    <LineChip code={l.shortName} color={l.color} name={l.nameEn} />
                  </span>
                  {s ? <StatusPill status={s.status} /> : <span className="text-xs text-zinc-400">…</span>}
                </div>

                {/* Evidence, never a status without it (§6.1) */}
                {s && (
                  <p className="mt-1.5 text-xs text-zinc-600">
                    {s.cluster.reports > 0
                      ? t('now.evidence', { n: s.cluster.reports, s: s.cluster.stations, min: s.cluster.windowMinutes })
                      : t('now.noReports')}{' '}
                    <Badge p="COMMUNITY" />
                    {s.status !== 'normal' && (
                      <span className="block text-zinc-500">{s.explanation}</span>
                    )}
                  </p>
                )}

                {/* Last official word and its age, the contrast is the product */}
                {s && (
                  <p className="mt-1 text-xs text-zinc-500">
                    {s.lastOfficial ? (
                      <>
                        {t('now.lastOfficial')}: “{s.lastOfficial.text.slice(0, 90)}
                        {s.lastOfficial.text.length > 90 ? '…' : ''}” · {s.lastOfficial.ageMinutes} min{' '}
                        <Badge p="OFFICIAL" /> {s.lastOfficial.seeded && <Badge p="SEEDED" />}
                      </>
                    ) : (
                      <>{t('now.noOfficial')}</>
                    )}
                  </p>
                )}
                {s && confirmed && s.lastOfficial && s.lastOfficial.ageMinutes > 30 && (
                  <p className="mt-1 rounded bg-amber-50 border border-amber-200 p-1.5 text-[11px] font-semibold text-amber-900">
                    {t('now.officialSilent', { min: s.lastOfficial.ageMinutes })}
                  </p>
                )}

                {l.headway && (
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {t('now.headway', { peak: Math.round(l.headway.peakSecs / 60), off: Math.round(l.headway.offPeakSecs / 60) })}{' '}
                    <Badge p="OFFICIAL" />
                  </p>
                )}
              </Link>

              {/* Carpool is always available; a disruption amplifies the entry. */}
              <Link
                href={`/carpool/now?line=${l.id}`}
                className="mt-2 flex items-center justify-center rounded-lg px-3 text-sm font-extrabold"
                style={{
                  minHeight: confirmed ? 48 : 44,
                  background: 'var(--btn-go)',
                  color: 'var(--btn-go-ink)',
                }}
              >
                <span className="inline-flex items-center gap-1.5"><Icon name="carpool" size={16} /> {t('carpool.always')}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
