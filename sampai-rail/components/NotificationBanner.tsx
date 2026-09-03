'use client';
/**
 * Surge + crew notifications (v3 §7.2). The surge push, "your usual crew is
 * forming a Right-now ride", is the highest-value notification in the
 * product: it connects the daily habit to the emergency.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon } from '@/components/icons';

interface Note {
  id: string;
  kind: string;
  title: string;
  body: string;
  roomId: string | null;
  read: boolean;
}

export function NotificationBanner() {
  const { t } = useI18n();
  const router = useRouter();
  const [note, setNote] = useState<Note | null>(null);

  useEffect(() => {
    const check = () =>
      fetch(`/api/notifications?device=${encodeURIComponent(getDeviceId())}`)
        .then((r) => r.json())
        .then((d) => setNote((d.notifications as Note[]).find((n) => !n.read) ?? null))
        .catch(() => {});
    check();
    const id = setInterval(check, 12_000);
    return () => clearInterval(id);
  }, []);

  if (!note) return null;

  const dismiss = async () => {
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), id: note.id }),
    }).catch(() => {});
    setNote(null);
  };

  const surge = note.kind === 'surge';
  return (
    <div className="mx-auto max-w-2xl px-4 pt-3" role="alert">
      <div className={`rounded-xl border-2 p-3 ${surge ? 'border-red-400 bg-red-50' : 'border-emerald-400 bg-emerald-50'}`}>
        <p className={`text-sm font-extrabold ${surge ? 'text-red-950' : 'text-emerald-950'}`}>
          <span className="inline-flex items-center gap-1.5"><Icon name={surge ? 'surge' : 'car'} size={16} /> {note.title}</span>
        </p>
        <p className={`mt-0.5 text-xs ${surge ? 'text-red-900' : 'text-emerald-900'}`}>{note.body}</p>
        <div className="mt-2 flex gap-2">
          {note.roomId && (
            <button
              type="button"
              onClick={async () => {
                await dismiss();
                router.push(`/carpool/room/${note.roomId}`);
              }}
              className="min-h-[44px] flex-1 rounded-lg bg-zinc-900 text-sm font-extrabold text-white"
            >
              {surge ? t('notif.join') : t('notif.view')}
            </button>
          )}
          <button type="button" onClick={dismiss} aria-label={t('poll.dismiss')} className="min-h-[44px] min-w-[44px] rounded-lg border border-zinc-300 text-zinc-600">
            <Icon name="close" size={18} label={t('poll.dismiss')} />
          </button>
        </div>
      </div>
    </div>
  );
}
