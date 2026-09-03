'use client';
/**
 * Shared carpool plumbing for the sub-page structure (option B):
 * /carpool (feed) · /carpool/now · /carpool/daily · /carpool/crew · /carpool/groups
 * Each sub-page has ONE purpose; explanations live in empty states, not chrome.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon } from '@/components/icons';

export interface CarpoolGate {
  disruptedLines: string[];
  gate: { hasProfile: boolean; phoneVerified: boolean; genderSet: boolean };
  me: { userId: string; displayName: string; gender: string | null } | null;
  myRoomId: string | null;
  seeker: Record<string, unknown> | null;
}

export function useCarpoolGate(pollMs = 0): CarpoolGate | null {
  const [gate, setGate] = useState<CarpoolGate | null>(null);
  useEffect(() => {
    const load = () =>
      fetch(`/api/carpool?device=${encodeURIComponent(getDeviceId())}`)
        .then((r) => r.json())
        .then(setGate)
        .catch(() => {});
    load();
    if (!pollMs) return;
    const id = setInterval(load, pollMs);
    return () => clearInterval(id);
  }, [pollMs]);
  return gate;
}

export function gateComplete(g: CarpoolGate | null): boolean {
  return !!g && g.gate.hasProfile && g.gate.phoneVerified && g.gate.genderSet;
}

/** Tier-1 checklist, shown only on sub-pages that need identity. */
export function GateChecklist({ gate }: { gate: CarpoolGate }) {
  const { t } = useI18n();
  const g = gate.gate;
  return (
    <section className="rounded-xl border p-4" style={{ borderColor: 'var(--warn-border)', background: 'var(--warn-bg)' }}>
      <h2 className="text-base font-bold" style={{ color: 'var(--warn-ink)' }}>{t('carpool.gate.title')}</h2>
      <ul className="mt-2 space-y-1 text-sm" style={{ color: 'var(--warn-ink)' }}>
        <li className="flex items-center gap-1.5"><Icon name={g.hasProfile ? 'check' : 'chevronRight'} size={14} /> {t('carpool.gate.profile')}</li>
        <li className="flex items-center gap-1.5"><Icon name={g.phoneVerified ? 'check' : 'chevronRight'} size={14} /> {t('carpool.gate.phone')}</li>
        <li className="flex items-center gap-1.5"><Icon name={g.genderSet ? 'check' : 'chevronRight'} size={14} /> {t('carpool.gate.gender')}</li>
      </ul>
      <Link
        href="/profile"
        className="mt-3 flex items-center justify-center rounded-lg text-sm font-extrabold"
        style={{ minHeight: 44, background: 'var(--emph)', color: 'var(--emph-ink)' }}
      >
        {t('carpool.gate.go')}
      </Link>
    </section>
  );
}

/** Compact surge strip, only rendered while a line is confirmed down. */
export function SurgeStrip({ gate, lineName }: { gate: CarpoolGate | null; lineName?: string | null }) {
  const { t } = useI18n();
  if (!gate || gate.disruptedLines.length === 0) return null;
  return (
    <Link
      href={`/carpool/now?line=${gate.disruptedLines[0]}`}
      className="block rounded-xl border p-2.5 text-[13px] font-semibold"
      style={{ borderColor: 'var(--danger-border)', background: 'var(--danger-bg)', color: 'var(--warn-ink)' }}
    >
      <span className="inline-flex items-center gap-1.5"><Icon name="surge" size={16} /> {t('carpool.surge.active', { line: lineName ?? gate.disruptedLines[0] })}</span>
    </Link>
  );
}

/** Sub-page header: back to the carpool front, title, one-line purpose. */
export function SubHeader({ titleKey, descKey, backTo = '/carpool' }: { titleKey: string; descKey?: string; backTo?: string }) {
  const { t } = useI18n();
  return (
    <div>
      <div className="flex items-center gap-2">
        <Link
          href={backTo}
          aria-label={t('common.back')}
          className="flex items-center justify-center rounded-lg border text-lg"
          style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
        >
          <Icon name="back" size={20} label={t('common.back')} />
        </Link>
        <h2 className="text-xl font-bold" style={{ color: 'var(--ink)' }}>{t(titleKey)}</h2>
      </div>
      {descKey && <p className="mt-1.5 text-[13px]" style={{ color: 'var(--ink2)' }}>{t(descKey)}</p>}
    </div>
  );
}

/** The legal line, collapsed to a disclosure so it stops shouting (still one tap away). */
export function LegalFootnote() {
  const { t } = useI18n();
  return (
    <details className="rounded-xl px-3 py-2 text-xs" style={{ background: 'var(--sunk)', color: 'var(--ink3)' }}>
      <summary className="cursor-pointer font-semibold" style={{ minHeight: 32, lineHeight: '32px' }}>
        <span className="inline-flex items-center gap-1.5"><Icon name="info" size={14} /> {t('carpool.legalShort')}</span>
      </summary>
      <p className="pb-1 pt-1" style={{ color: 'var(--ink2)' }}>{t('carpool.legal')}</p>
    </details>
  );
}
