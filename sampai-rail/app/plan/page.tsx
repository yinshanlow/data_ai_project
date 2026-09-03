'use client';
/**
 * Surface, Plan (v3 §5.1): From→To across LRT, MRT, Monorail, BRT, Rapid KL
 * buses and MRT feeder buses, from the real GTFS feeds. Warns when a line on
 * the route has a community-reported problem, and offers carpool right there.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { StatusPill } from '@/components/StatusPill';
import { useI18n } from '@/lib/i18n';
import { Icon } from '@/components/icons';

interface Stop {
  id: string;
  name: string;
  kind: 'rail' | 'bus';
}
interface Leg {
  mode: 'walk' | 'rail' | 'bus' | 'brt' | 'feeder';
  routeName: string | null;
  color: string | null;
  fromName: string;
  toName: string;
  stops: number;
  minutes: number;
  lineId: string | null;
}
interface Plan {
  found: boolean;
  reason?: string;
  totalMinutes: number;
  legs: Leg[];
  warnings: { lineId: string; lineName: string; status: string; explanation: string }[];
  fare: { available: boolean; reason: string; my50Note: string };
}

const MODE_ICON = { walk: 'walk', rail: 'rail', bus: 'bus', brt: 'bus', feeder: 'feeder' } as const;

function StopInput({ label, value, onPick }: { label: string; value: Stop | null; onPick: (s: Stop | null) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<Stop[]>([]);
  const box = useRef<HTMLDivElement>(null);

  // Every station up front, so tapping the field shows a list to choose from
  // (rail stations only, product-owner direction).
  useEffect(() => {
    fetch('/api/stops/search?all=1')
      .then((r) => r.json())
      .then((d) => setAll(d.stops))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const needle = q.trim().toUpperCase();
  const hits = needle ? all.filter((s) => s.name.toUpperCase().includes(needle)) : all;

  return (
    <div ref={box} className="relative">
      <label className="text-[10px] font-semibold uppercase" style={{ letterSpacing: '.14em', color: 'var(--ink3)' }}>{label}</label>
      <input
        value={value ? value.name : q}
        onChange={(e) => {
          onPick(null);
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Choose a station"
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        className="mt-1 w-full rounded-lg border px-2 text-sm"
        style={{ minHeight: 56, borderColor: 'var(--rule)', background: 'var(--raised)', color: 'var(--ink)' }}
      />
      {open && (
        <ul
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border shadow-lg"
          style={{ background: 'var(--raised)', borderColor: 'var(--rule)' }}
          role="listbox"
        >
          {hits.length === 0 && (
            <li className="px-3 py-3 text-sm" style={{ color: 'var(--ink3)' }}>No station matches that.</li>
          )}
          {hits.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                role="option"
                aria-selected={value?.id === s.id}
                onClick={() => {
                  onPick(s);
                  setQ('');
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 text-left text-sm"
                style={{ minHeight: 48, color: 'var(--ink)' }}
              >
                <Icon name="rail" size={14} /> {s.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function PlanPage() {
  const { t } = useI18n();
  const [from, setFrom] = useState<Stop | null>(null);
  const [to, setTo] = useState<Stop | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    if (!from || !to) return;
    setBusy(true);
    try {
      const d = await fetch(`/api/plan?from=${encodeURIComponent(from.id)}&to=${encodeURIComponent(to.id)}`).then((r) => r.json());
      setPlan(d);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* From/To must read as a journey, not two identical boxes (handoff §7):
          hollow ring → dashed connector → filled square, swap centred on the pair. */}
      <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
        <div className="flex items-stretch gap-3">
          <div className="flex flex-col items-center pt-9 pb-5" aria-hidden>
            <span style={{ width: 12, height: 12, borderRadius: '50%', border: '2.5px solid var(--ink)', boxSizing: 'border-box' }} />
            <span style={{ flex: 1, width: 0, borderLeft: '2px dashed var(--ink3)', margin: '4px 0' }} />
            <span style={{ width: 12, height: 12, background: 'var(--ink)' }} />
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <StopInput label={t('plan.from')} value={from} onPick={setFrom} />
            <StopInput label={t('plan.to')} value={to} onPick={setTo} />
          </div>
          <div className="flex items-center">
            <button
              type="button"
              aria-label={t('plan.swap')}
              onClick={() => {
                const f = from;
                setFrom(to);
                setTo(f);
              }}
              className="flex items-center justify-center rounded-full border"
              style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
            >
              <Icon name="swap" size={18} label={t('plan.swap')} />
            </button>
          </div>
        </div>
        <button
          type="button"
          disabled={!from || !to || busy}
          onClick={go}
          className="mt-3 w-full rounded-xl text-[17px] font-bold disabled:opacity-40"
          style={{ minHeight: 52, background: 'var(--btn-act)', color: 'var(--btn-act-ink)' }}
        >
          {busy ? '…' : t('plan.go')}
        </button>
      </section>

      {/* Daily commute setup lives here, next to planning a journey. */}
      <Link
        href="/plan/daily"
        className="flex items-center justify-between rounded-xl border px-4"
        style={{ minHeight: 60, borderColor: 'var(--rule)', background: 'var(--raised)' }}
      >
        <span>
          <span className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--ink)' }}><Icon name="repeat" size={15} /> {t('plan.daily')}</span>
          <span className="block text-xs" style={{ color: 'var(--ink3)' }}>{t('plan.dailyDesc')}</span>
        </span>
        <Icon name="chevronRight" size={16} />
      </Link>

      {plan && !plan.found && (
        <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
          {t('plan.noPath')} {plan.reason && `(${plan.reason})`}
        </p>
      )}

      {plan?.found && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-baseline justify-between">
            <p className="num text-[40px] font-bold leading-none">{plan.totalMinutes}<span className="ml-1 text-base font-semibold" style={{ fontFamily: 'var(--font-ui)', color: 'var(--ink2)' }}>min</span></p>
            <Badge p="DERIVED" />
          </div>

          {/* Disruption warnings at the top of the result (v3 §5.1) */}
          {plan.warnings.map((w) => (
            <div key={w.lineId} className="mt-2 rounded-lg border border-red-300 bg-red-50 p-2">
              <p className="text-sm font-bold text-red-900">
                <span className="inline-flex items-center gap-1.5"><Icon name="alert" size={15} /> {t('plan.warning')}: {w.lineName}</span> <StatusPill status={w.status} />
              </p>
              <p className="mt-0.5 text-xs text-red-800">{w.explanation}</p>
              <p className="mt-1 text-xs font-semibold text-red-800">{t('plan.assumesRunning')}</p>
              <Link
                href={`/carpool/now?line=${w.lineId}`}
                className="mt-1.5 flex items-center justify-center rounded-lg text-sm font-extrabold"
                style={{ minHeight: 56, background: 'var(--btn-act)', color: 'var(--btn-act-ink)' }}
              >
                <span className="inline-flex items-center gap-1.5"><Icon name="carpool" size={16} /> {t('plan.carpoolCta')}</span>
              </Link>
            </div>
          ))}

          <ol className="mt-3 space-y-2">
            {plan.legs.map((l, i) => (
              <li key={i} className="flex items-start gap-2">
                <Icon name={MODE_ICON[l.mode]} size={18} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">
                    {l.mode === 'walk' ? (
                      t('plan.walk')
                    ) : (
                      <span
                        className="inline-block rounded px-1.5 py-0.5 text-xs font-extrabold"
                        style={{ backgroundColor: l.color ? `#${l.color}` : '#666', color: '#fff' }}
                      >
                        {l.routeName}
                      </span>
                    )}{' '}
                    <span className="text-zinc-500">· {l.minutes} min{l.stops > 0 && ` · ${t('plan.stopsCount', { n: l.stops })}`}</span>
                  </p>
                  <p className="text-xs text-zinc-600">
                    {l.fromName} → {l.toName}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-3 rounded-lg bg-zinc-50 p-2 text-xs text-zinc-600">
            <p className="text-[22px] font-semibold" style={{ color: 'var(--ink)' }}>
              {t('plan.fare')}: {t('plan.fare.unknown')} <Badge p="OFFICIAL" />
            </p>
            <p className="mt-0.5">{plan.fare.reason}</p>
            <p className="mt-0.5">{plan.fare.my50Note}</p>
          </div>
          <p className="mt-2 text-[10px] text-zinc-400">{t('plan.schedule.note')}</p>
        </section>
      )}
    </div>
  );
}
