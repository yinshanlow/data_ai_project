'use client';
/**
 * §6.3, when the stall detector triggers, this banner pushes the yes/no
 * question to targeted users instead of waiting for them to open the Report
 * screen. Answering posts a normal report (same pipeline, same anti-abuse).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon } from '@/components/icons';

interface Poll {
  id: string;
  lineId: string;
  lineName: string;
  reason: string;
  triggeredAt: number;
}

export function PushPollBanner() {
  const { t } = useI18n();
  const [poll, setPoll] = useState<Poll | null>(null);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    const check = () =>
      fetch(`/api/push-poll?device=${encodeURIComponent(getDeviceId())}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.poll && window.localStorage.getItem(`sampai.poll.${d.poll.id}`) !== 'done') setPoll(d.poll);
          else setPoll(null);
        })
        .catch(() => {});
    check();
    const id = setInterval(check, 15_000);
    return () => clearInterval(id);
  }, []);

  if (!poll || answered) return null;

  const answer = async (isDelayed: boolean) => {
    const station = window.localStorage.getItem(`sampai.lastStation.${poll.lineId}`);
    if (!station) return; // shouldn't happen, the YES/NO buttons are hidden without a station
    await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), lineId: poll.lineId, stationId: station, isDelayed }),
    }).catch(() => {});
    window.localStorage.setItem(`sampai.poll.${poll.id}`, 'done');
    setAnswered(true);
  };

  const dismiss = () => {
    window.localStorage.setItem(`sampai.poll.${poll.id}`, 'done');
    setPoll(null);
  };

  const lastStation =
    typeof window !== 'undefined' ? window.localStorage.getItem(`sampai.lastStation.${poll.lineId}`) : null;

  return (
    <div className="mx-auto max-w-2xl px-4 pt-3" role="alert">
      <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3">
        <p className="text-xs font-bold uppercase tracking-wide text-amber-700">{t('poll.kicker')}</p>
        <p className="mt-0.5 text-sm font-extrabold text-amber-950">
          {t('poll.question', { line: poll.lineName })}
        </p>
        <p className="mt-0.5 text-[11px] text-amber-800/80">{t('poll.why')}: {poll.reason}</p>
        <div className="mt-2 flex gap-2">
          {lastStation ? (
            <>
              <button type="button" onClick={() => answer(true)} className="min-h-[44px] flex-1 rounded-lg bg-red-600 text-sm font-extrabold text-white">
                {t('report.yes')}
              </button>
              <button type="button" onClick={() => answer(false)} className="min-h-[44px] flex-1 rounded-lg bg-emerald-600 text-sm font-extrabold text-white">
                {t('report.no')}
              </button>
            </>
          ) : (
            <Link href={`/report?line=${poll.lineId}`} className="flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-zinc-900 text-sm font-extrabold text-white">
              {t('poll.open')}
            </Link>
          )}
          <button type="button" onClick={dismiss} aria-label={t('poll.dismiss')} className="min-h-[44px] min-w-[44px] rounded-lg border border-amber-300 text-amber-800">
            <Icon name="close" size={18} label={t('poll.dismiss')} />
          </button>
        </div>
      </div>
    </div>
  );
}
