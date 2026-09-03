'use client';
/**
 * §4.7: "The official Rapid Rail performance dashboard is labelled 'Updated
 * Weekly'. Its most recent data is 1 June 2025, N days ago." N computed live.
 */
import { useEffect, useState } from 'react';
import { DASHBOARD_STALENESS } from '@/lib/evidence';
import { Badge } from './Badge';
import { Source } from './Source';
import { useI18n } from '@/lib/i18n';

export function StalenessCounter() {
  const { t } = useI18n();
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const last = new Date(DASHBOARD_STALENESS.lastDataDate + 'T00:00:00');
    const update = () =>
      setDays(Math.floor((Date.now() - last.getTime()) / 86_400_000));
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-red-900">{t('staleness.title')}</h3>
        <Badge p="DERIVED" />
      </div>
      <p className="mt-2 text-sm text-red-900">
        {days === null ? t('common.loading') : t('staleness.body', { days: days.toLocaleString() })}
        <Source source={DASHBOARD_STALENESS.source} />
      </p>
      {days !== null && (
        <p className="mt-2 text-4xl font-black tabular-nums text-red-700" aria-hidden>
          {days.toLocaleString()} <span className="text-base font-semibold">{t('common.days')}</span>
        </p>
      )}
      <p className="mt-2 text-xs text-red-800/80">
        {DASHBOARD_STALENESS.pledge} <Badge p="OFFICIAL" />
      </p>
      <p className="mt-1 text-[10px] text-red-800/60">{t('staleness.asOfNote')}</p>
    </div>
  );
}
