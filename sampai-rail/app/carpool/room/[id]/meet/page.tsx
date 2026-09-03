'use client';
/**
 * Room chat, the second page of a ride. You land here once you have joined or
 * started a ride: talking to the people you are actually travelling with, the
 * meeting point, share-my-trip and the safety block. The ride page next door
 * keeps the seat counter, cost and departure.
 */
import { useCallback, useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon, Avatar } from '@/components/icons';
import { LineChip } from '@/components/LineChip';
import Link from 'next/link';

interface Member {
  userId: string;
  displayName: string;
  avatar: string | null;
  groupSize: number;
  destArea: string;
  isCreator: boolean;
  phoneVerified: boolean;
  rating: number | null;
  completedRooms: number;
  seeded: boolean;
  phone: string | null;
}
interface Room {
  id: string;
  status: string;
  roomType: string;
  lineId: string;
  originStationName: string;
  destArea: string;
  meetingPoint: string;
  departMode: string | null;
  departAt: number | null;
  expiresAt: number;
  seeded: boolean;
  occupancy: number;
  seatsNeeded: number;
  isMember: boolean;
  myUserId: string | null;
  costSplit: { soloRm: number; perPersonRm: number; savingRm: number };
  members: Member[];
  moments: { id: string; text: string; displayName: string; avatar: string | null; createdAt: number; seeded: boolean }[];
}

/** Common, verifiable-anywhere spots. Not official exit names: the open data
 *  publishes no station exits or gates, and we do not invent them. */
const SPOTS = [
  { key: 'meet.spot.entrance' },
  { key: 'meet.spot.concourse' },
  { key: 'meet.spot.faregate' },
  { key: 'meet.spot.platform' },
  { key: 'meet.spot.pickup' },
] as const;

export default function RoomMeetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useI18n();
  const router = useRouter();
  const [room, setRoom] = useState<Room | null>(null);
  const [custom, setCustom] = useState(false);
  const [customText, setCustomText] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`/api/carpool/room/${id}?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then(setRoom)
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    load();
    const a = setInterval(load, 4_000);
    return () => clearInterval(a);
  }, [load]);

  const backControl = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => router.push(`/carpool/room/${id}`)}
        aria-label={t('common.back')}
        className="flex shrink-0 items-center justify-center rounded-lg border"
        style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
      >
        <Icon name="back" size={20} />
      </button>
    </div>
  );

  if (!room)
    return (
      <div className="space-y-3">
        {backControl}
        <p className="text-sm" style={{ color: 'var(--ink3)' }}>{t('common.loading')}</p>
      </div>
    );

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setNote(null);
    const res = await fetch(`/api/carpool/room/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), action, ...extra }),
    });
    const d = await res.json();
    if (!res.ok || d.error) setNote(d.error ?? 'error');
    load();
    return d;
  };


  const shareTrip = async () => {
    const link = `${window.location.origin}/trip/${room.id}`;
    try {
      await navigator.clipboard.writeText(link);
      setNote(t('carpool.room.share.copied'));
    } catch {
      setNote(link);
    }
  };

  const departedOrGone = ['dissolved', 'expired'].includes(room.status);

  return (
    <div className="space-y-4">
      {/* Back to the ride itself */}
      <div className="flex items-center gap-2">
        <Link
          href={`/carpool/room/${id}`}
          aria-label={t('room.backToRide')}
          className="flex shrink-0 items-center justify-center rounded-lg border"
          style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
        >
          <Icon name="back" size={20} />
        </Link>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold" style={{ color: 'var(--ink)' }}>{t('meet.pageTitle')}</h2>
          <p className="truncate text-xs" style={{ color: 'var(--ink3)' }}>
            {room.originStationName} to {room.destArea} · {room.occupancy} of 4
          </p>
        </div>
      </div>

      {/* Where to meet: a picker, because a room without chat still has to
          agree on one thing. Exit and gate names are NOT in the open data, so
          these are common spots, labelled as such, plus free text. */}
      <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
        <p className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
          <Icon name="pin" size={15} /> {t('meet.title')}
        </p>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--ink3)' }}>{t('meet.sub')}</p>

        <p className="mt-2 rounded-lg p-2 text-sm" style={{ background: 'var(--sunk)', color: 'var(--ink)' }}>
          <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '.14em', color: 'var(--ink3)' }}>
            {t('meet.current')}
          </span>
          <span className="mt-0.5 block">{room.meetingPoint}</span>
        </p>

        {room.isMember && !departedOrGone && (
          <>
            <ul className="mt-3 space-y-1.5" role="radiogroup" aria-label={t('meet.title')}>
              {SPOTS.map((s) => {
                const label = `${t(s.key)}, ${room.originStationName} station`;
                const on = room.meetingPoint.startsWith(t(s.key));
                return (
                  <li key={s.key}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => act('meeting', { meetingPoint: label })}
                      className="flex w-full items-center gap-2.5 rounded-lg border px-3 text-left text-sm"
                      style={{
                        minHeight: 52,
                        borderColor: on ? 'var(--ink)' : 'var(--rule)',
                        borderWidth: on ? 2 : 1,
                        background: on ? 'var(--sunk)' : 'var(--raised)',
                        color: 'var(--ink)',
                      }}
                    >
                      <Icon name={on ? 'check' : 'pin'} size={16} />
                      <span className="min-w-0 flex-1">{t(s.key)}</span>
                    </button>
                  </li>
                );
              })}
              <li>
                <button
                  type="button"
                  onClick={() => setCustom((c) => !c)}
                  aria-expanded={custom}
                  className="flex w-full items-center gap-2.5 rounded-lg border px-3 text-left text-sm"
                  style={{ minHeight: 52, borderColor: 'var(--rule)', color: 'var(--ink)' }}
                >
                  <Icon name="chevronDown" size={16} />
                  <span>{t('meet.spot.custom')}</span>
                </button>
              </li>
            </ul>

            {custom && (
              <div className="mt-2 flex gap-2">
                <input
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  placeholder={t('meet.custom.placeholder')}
                  aria-label={t('meet.spot.custom')}
                  className="w-full rounded-lg border px-2 text-sm"
                  style={{ minHeight: 48, borderColor: 'var(--rule)', background: 'var(--raised)', color: 'var(--ink)' }}
                />
                <button
                  type="button"
                  disabled={customText.trim().length < 3}
                  onClick={() => {
                    act('meeting', { meetingPoint: `${customText.trim()}, ${room.originStationName} station` });
                    setCustomText('');
                    setCustom(false);
                  }}
                  className="shrink-0 rounded-lg px-3 text-sm font-bold disabled:opacity-40"
                  style={{ minHeight: 48, background: 'var(--btn-act)', color: 'var(--btn-act-ink)' }}
                >
                  {t('meet.save')}
                </button>
              </div>
            )}

            <p className="mt-2 text-[11px]" style={{ color: 'var(--ink3)' }}>{t('meet.note')}</p>
            <p className="mt-1 text-[11px] font-semibold" style={{ color: 'var(--warn-ink)' }}>{t('meet.safety')}</p>
          </>
        )}
      </section>

      {/* Moments (v4): rides become memories */}
      {(room.status === 'departed' || room.moments.length > 0) && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink3)' }}><Icon name="moments" size={13} /> {t('moments.title')}</p>
          <ul className="mt-1 space-y-1">
            {room.moments.map((m) => (
              <li key={m.id} className="text-sm">
                <Avatar name={String(m.displayName)} size={18} /> <span className="font-semibold">{m.displayName}:</span>{' '}
                {m.text} {m.seeded && <Badge p="SEEDED" />}
              </li>
            ))}
          </ul>
          {room.isMember && room.status === 'departed' && (
            <div className="mt-2 flex gap-2">
              <input id="moment-input" placeholder={t('moments.placeholder')} aria-label={t('moments.post')}
                className="min-h-[44px] w-full rounded-lg border border-zinc-300 px-2 text-sm"
                onKeyDown={async (e) => {
                  if (e.key === 'Enter') {
                    const el = e.target as HTMLInputElement;
                    if (el.value.trim()) { await act('moment', { text: el.value.trim() }); el.value = ''; }
                  }
                }} />
              <button type="button"
                onClick={async () => {
                  const el = document.getElementById('moment-input') as HTMLInputElement;
                  if (el?.value.trim()) { await act('moment', { text: el.value.trim() }); el.value = ''; }
                }}
                className="min-h-[44px] shrink-0 rounded-lg bg-zinc-900 px-3 text-sm font-bold text-white">
                {t('carpool.room.send')}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Rate after departure */}
      {room.isMember && room.status === 'departed' && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.room.rate')}</p>
          <ul className="mt-1 space-y-1">
            {room.members.filter((m) => m.userId !== room.myUserId).map((m) => (
              <li key={m.userId} className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-1.5"><Avatar name={String(m.displayName)} size={20} /> {m.displayName}</span>
                <span className="flex gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button key={s} type="button" aria-label={`${s} stars for ${m.displayName}`}
                      onClick={() => act('rate', { toUserId: m.userId, stars: s })}
                      className="min-h-[36px] min-w-[32px]"><Icon name="star" size={18} /></button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Safety, visible, not buried (§7.7) */}
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--warn-ink)' }}><Icon name="safety" size={13} /> {t('carpool.room.safety.title')}</p>
        <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs text-amber-950">
          <li>{t('carpool.room.safety.1')}</li>
          <li>{t('carpool.room.safety.2')}</li>
          <li>{t('carpool.room.safety.3')}</li>
          <li>{t('carpool.room.safety.4')}</li>
        </ul>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={shareTrip} className="min-h-[44px] flex-1 rounded-lg border border-amber-700 text-sm font-bold text-amber-900">
            <span className="inline-flex items-center gap-1.5"><Icon name="share" size={14} /> {t('carpool.room.share')}</span>
          </button>
          {room.isMember && !departedOrGone && (
            <button type="button" onClick={async () => { await act('leave'); router.push('/carpool'); }}
              className="min-h-[44px] flex-1 rounded-lg border border-zinc-400 text-sm font-bold text-zinc-700">
              {t('carpool.room.leave')}
            </button>
          )}
        </div>
      </section>


      {note && <p className="rounded-lg p-2 text-xs break-all" style={{ background: 'var(--sunk)', color: 'var(--ink2)' }}>{note}</p>}
    </div>
  );
}
