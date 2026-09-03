'use client';
/**
 * The carpool room (§7.5): seat counter first, chat, go-now / go-at-time,
 * meeting point, live cost split, and the safety block, visible, not buried.
 */
import { useCallback, useEffect, useRef, useState, use } from 'react';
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

export default function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useI18n();
  const router = useRouter();
  const [room, setRoom] = useState<Room | null>(null);
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [lines, setLines] = useState<{ id: string; shortName: string; color: string | null }[]>([]);
  const [cands, setCands] = useState<{ id: string; kind: string; score: number; reasons: string[]; seeded: boolean; person: { displayName: string; destArea: string; groupSize: number; phoneVerified: boolean; completedRooms: number; rating: number | null } | null }[] | null>(null);
  const [visibleTo, setVisibleTo] = useState<number | null>(null);
  const [atTime, setAtTime] = useState('');
  const [now, setNow] = useState(Date.now());
  const chatRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetch(`/api/carpool/room/${id}?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then(setRoom)
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    fetch('/api/lines').then((r) => r.json()).then((d) => d.available && setLines(d.lines)).catch(() => {});
  }, []);

  // The AI half of the merged flow: candidates are proposed INTO this room.
  const loadCands = useCallback(() => {
    fetch(`/api/carpool/candidates?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then((d) => setCands((d.candidates ?? []).filter((c: { kind: string }) => c.kind === 'seeker')))
      .catch(() => {});
    fetch(`/api/carpool/feed?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then((d) => setVisibleTo(d.groupCount ?? 0))
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadCands();
    const id = setInterval(loadCands, 12_000);
    return () => clearInterval(id);
  }, [loadCands]);
  useEffect(() => {
    load();
    const a = setInterval(load, 4_000);
    const b = setInterval(() => setNow(Date.now()), 1_000);
    return () => { clearInterval(a); clearInterval(b); };
  }, [load]);


  const backControl = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? router.back() : router.push('/carpool'))}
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

  const line = lines.find((l) => l.id === room.lineId);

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

  const send = async () => {
    if (!msg.trim()) return;
    await act('message', { text: msg.trim() });
    setMsg('');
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

  const reportUser = async (aboutUserId: string) => {
    if (!window.confirm(t('carpool.room.report.confirm'))) return;
    await act('report', { aboutUserId });
  };

  const departedOrGone = ['dissolved', 'expired'].includes(room.status);
  const countdownMin = room.departAt ? Math.max(0, Math.round((room.departAt - now) / 60_000)) : null;

  return (
    <div className="space-y-4">
      {/* Back to the carpool front, every ride page needs the way out. */}
      <div className="flex items-center gap-2">
        {/* A ride is reached from the feed, a notification, the surge banner or
            right after starting one, so return to where they actually came
            from; fall back to the carpool front when opened cold. */}
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push('/carpool'))}
          aria-label={t('common.back')}
          className="flex shrink-0 items-center justify-center rounded-lg border"
          style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
        >
          <Icon name="back" size={20} />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold" style={{ color: 'var(--ink)' }}>{t('room.title')}</h2>
          <p className="truncate text-xs" style={{ color: 'var(--ink3)' }}>
            {room.originStationName} to {room.destArea}
          </p>
        </div>
      </div>

      {/* Seat counter, says the same thing three ways: the number, four bars
          (the dashed empty slot is what the eye lands on), and the sentence.
          Full state renders on --emph, never on --ink (handoff §4). */}
      <section
        className="rounded-2xl border p-5"
        style={
          room.seatsNeeded === 0 && !departedOrGone
            ? { background: 'var(--emph)', color: 'var(--emph-ink)', borderColor: 'var(--emph)' }
            : { background: 'var(--raised)', borderColor: 'var(--rule)' }
        }
      >
        {/* A real number, never a bare dash (handoff badge rules): terminal
            rooms show their final occupancy; the status banner below explains. */}
        <p className="num text-[56px] font-bold leading-none" style={departedOrGone ? { color: 'var(--ink3)' } : undefined}>
          {room.occupancy}
        </p>
        {!departedOrGone && (
          <div className="mt-3 flex gap-1.5" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={`${i}-${room.occupancy}`}
                style={
                  i < room.occupancy
                    ? { flex: 1, height: 14, borderRadius: 2, background: room.seatsNeeded === 0 ? 'var(--emph-ink)' : 'var(--ink)', animation: i === room.occupancy - 1 ? 'seatfill 500ms ease-out' : undefined }
                    : { flex: 1, height: 14, borderRadius: 2, background: 'transparent', border: '1.5px dashed var(--ink3)', boxSizing: 'border-box' }
                }
              />
            ))}
          </div>
        )}
        <p className="mt-2 text-[19px] font-semibold" style={{ color: room.seatsNeeded === 0 && !departedOrGone ? 'var(--emph-ink)' : 'var(--clay-ink)' }}>
          {room.status === 'departed'
            ? t('carpool.room.departedShort')
            : room.status === 'expired'
              ? t('carpool.room.expired')
              : room.status === 'dissolved'
                ? t('carpool.room.dissolved')
                : room.seatsNeeded === 0
                  ? t('carpool.room.full')
                  : t('carpool.room.seats', { filled: room.occupancy, need: room.seatsNeeded })}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs" style={{ color: room.seatsNeeded === 0 && !departedOrGone ? 'var(--emph-ink)' : 'var(--ink3)' }}>
          {line && <LineChip code={line.shortName} color={line.color} size="sm" />}
          {room.originStationName} → {room.destArea} {room.seeded && <Badge p="SEEDED" />}
        </p>
        {room.roomType === 'women' && (
          <p className="editorial mt-3 border-t pt-3 text-[14px] leading-relaxed" style={{ borderColor: 'var(--rule)', color: 'var(--ink)' }}>
            <Icon name="women" size={14} /> {t('carpool.room.womenNote')}
          </p>
        )}


        {/* Who is in, inside the same card: one thing, not three (product-owner
            direction). Hairlines separate, cards do not. */}
        <ul className="mt-4 space-y-2 border-t pt-4" style={{ borderColor: 'var(--rule)' }}>
          {room.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-2 text-sm">
              <Avatar name={String(m.displayName)} size={32} />
              <span className="min-w-0 flex-1">
                <span className="font-bold">{m.displayName}</span>
                {m.isCreator && <Icon name="star" size={12} />} {m.seeded && <Badge p="SEEDED" />}
                <span className="block text-xs text-zinc-500">
                  → {m.destArea} · {m.groupSize > 1 ? `party of ${m.groupSize}` : 'alone'}
                  {m.phoneVerified && ' · phone verified'}
                  {m.rating !== null && ` · ${m.rating} stars`}
                  {m.completedRooms > 0 && ` · ${m.completedRooms} completed`}
                </span>
                {m.phone && <span className="flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--ok)' }}><Icon name="phone" size={12} /> {m.phone}</span>}
              </span>
              {room.isMember && m.userId !== room.myUserId && !departedOrGone && (
                <button type="button" onClick={() => reportUser(m.userId)}
                  className="min-h-[36px] rounded-lg border border-red-200 px-2 text-xs font-semibold text-red-700">
                  <span className="inline-flex items-center gap-1"><Icon name="alert" size={12} /> {t('carpool.room.report')}</span>
                </button>
              )}
            </li>
          ))}
        </ul>

        {/* Cost split closes the same card: seats, people, price are one story. */}
        <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--rule)' }}>
        <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ink3)' }}>{t('carpool.room.cost.title')}</p>
        <div className="mt-2 space-y-1">
          <p className="text-sm" style={{ color: 'var(--ink3)' }}>
            {t('carpool.room.cost.solo')} <s className="num">RM{room.costSplit.soloRm}</s> <Badge p="OFFICIAL" />
          </p>
          {[2, 3, 4].map((n) => {
            const mine = room.occupancy === n || (n === 2 && room.occupancy < 2);
            const nextBetter = n === room.occupancy + 1;
            return (
              <p
                key={n}
                className="num flex items-baseline justify-between"
                style={{
                  fontSize: mine ? 34 : 15,
                  fontWeight: mine ? 700 : 500,
                  color: mine ? 'var(--ink)' : nextBetter ? 'var(--clay-ink)' : 'var(--ink3)',
                }}
              >
                <span className="text-sm font-semibold" style={{ fontFamily: 'var(--font-ui)' }}>
                  {n} {n === room.occupancy ? t('carpool.room.cost.each', { n }) : ''}
                </span>
                RM{(room.costSplit.soloRm / n).toFixed(2)}
              </p>
            );
          })}
        </div>
        {room.costSplit.savingRm > 0 && (
          <p className="mt-2 text-sm font-bold" style={{ color: 'var(--ok)' }}>
            {t('carpool.room.cost.saving', { rm: room.costSplit.savingRm.toFixed(2) })} <Badge p="DERIVED" />
          </p>
        )}
        <p className="mt-1 text-[10px]" style={{ color: 'var(--ink3)' }}>RM18 = Grab&apos;s own published example for a 10km/30min Klang Valley ride.</p>
        </div>
      </section>


      {/* AI matching, inside the room: it is something happening FOR you, not a
          separate mode you had to choose. Group members can join from the feed
          at the same time. */}
      {room.isMember && !departedOrGone && room.seatsNeeded > 0 && (
        <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase" style={{ letterSpacing: '.14em', color: 'var(--clay-ink)' }}>
            <Icon name="fast" size={12} /> {t('room.ai.title')}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--ink3)' }}>{t('room.ai.sub')}</p>
          {visibleTo !== null && (
            <p className="mt-1 text-xs" style={{ color: 'var(--ink2)' }}>
              {visibleTo > 0 ? t('room.visible', { n: visibleTo }) : t('room.visible.none')}
            </p>
          )}
          {cands === null ? (
            <p className="mt-2 text-sm" style={{ color: 'var(--ink3)' }}>{t('common.loading')}</p>
          ) : cands.length === 0 ? (
            <p className="mt-2 text-sm" style={{ color: 'var(--ink3)' }}>{t('room.ai.none')}</p>
          ) : (
            /* A comparable list, not one card at a time: people decide better
               when they can see the options side by side. Inviting still
               requires the other person to accept. */
            <ul className="mt-2 space-y-2">
              {cands.map((c) => (
                <li key={c.id} className="rounded-lg border p-3" style={{ borderColor: 'var(--rule)' }}>
                  <div className="flex items-center gap-2">
                    <Avatar name={c.person?.displayName ?? '?'} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>
                        {c.person?.displayName} {c.seeded && <Badge p="SEEDED" />}
                      </span>
                      <span className="block text-xs" style={{ color: 'var(--ink2)' }}>
                        {c.person?.destArea} · {c.person?.groupSize === 1 ? 'alone' : `party of ${c.person?.groupSize}`}
                        {c.person?.rating ? ` · ${c.person.rating}` : ''}
                        {c.person?.completedRooms ? ` · ${c.person.completedRooms} completed` : ''}
                      </span>
                    </span>
                    <span className="num shrink-0 text-sm font-bold" style={{ color: 'var(--clay-ink)' }}>{c.score}</span>
                  </div>
                  <ul className="mt-1.5 list-inside list-disc text-xs" style={{ color: 'var(--ink3)' }}>
                    {c.reasons.slice(0, 2).map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/carpool/decide', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ deviceId: getDeviceId(), candidateId: c.id, decision: 'skip' }),
                        });
                        setCands((x) => (x ? x.filter((y) => y.id !== c.id) : x));
                      }}
                      className="rounded-lg border text-sm font-bold"
                      style={{ minHeight: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
                    >
                      {t('room.ai.skip')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/carpool/decide', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ deviceId: getDeviceId(), candidateId: c.id, decision: 'accept' }),
                        });
                        const d = await res.json();
                        setNote(d.ok ? t('room.ai.invited') : (d.error ?? 'error'));
                        setCands((x) => (x ? x.filter((y) => y.id !== c.id) : x));
                        load();
                      }}
                      className="rounded-lg text-sm font-extrabold"
                      style={{ minHeight: 44, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
                    >
                      {t('room.ai.invite')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* The second page: talk to the people you are travelling with. */}
      {room.isMember && (
        <Link
          href={`/carpool/room/${id}/meet`}
          className="flex items-center justify-between rounded-xl border px-4"
          style={{ minHeight: 60, borderColor: 'var(--rule)', background: 'var(--raised)' }}
        >
          <span>
            <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{t('meet.pageTitle')}</span>
            <span className="block text-xs" style={{ color: 'var(--ink3)' }}>{t('meet.pageDesc')}</span>
          </span>
          <span className="flex items-center gap-1.5" style={{ color: 'var(--ink3)' }}>
            <Icon name="chevronRight" size={16} />
          </span>
        </Link>
      )}

      {/* Departure */}
      {room.isMember && !departedOrGone && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2">
          {room.status === 'departed' ? (
            <p className="rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-sm font-semibold text-emerald-900">
              {t('carpool.room.departed')}
            </p>
          ) : room.status === 'departing' ? (
            <>
              <p className="text-sm font-bold">
                {t('carpool.room.departProposed', {
                  when: room.departMode === 'now' ? t('carpool.room.goNow') : new Date(room.departAt!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                })}
              </p>
              {countdownMin !== null && room.departMode === 'at' && (
                <p className="text-2xl font-black tabular-nums">{t('carpool.room.countdown', { min: countdownMin })}</p>
              )}
              <button type="button" onClick={() => act('confirm')}
                className="w-full rounded-xl text-base font-extrabold" style={{ minHeight: 64, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}>
                <span className="inline-flex items-center gap-1.5"><Icon name="check" size={18} /> {t('carpool.room.confirmDepart')}</span>
              </button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => act('depart', { mode: 'now' })}
                className="min-h-[48px] rounded-xl bg-zinc-900 text-sm font-extrabold text-white">
                <span className="inline-flex items-center gap-1.5"><Icon name="car" size={16} /> {t('carpool.room.goNow')}</span>
              </button>
              <div className="flex gap-1">
                <input type="time" value={atTime} onChange={(e) => setAtTime(e.target.value)} aria-label={t('carpool.room.goAt')}
                  className="min-h-[48px] w-full rounded-xl border border-zinc-300 px-1 text-sm" />
                <button type="button" disabled={!atTime}
                  onClick={() => {
                    const [h, m] = atTime.split(':').map(Number);
                    const at = new Date(); at.setHours(h, m, 0, 0);
                    if (at.getTime() < Date.now()) at.setDate(at.getDate() + 1);
                    act('depart', { mode: 'at', at: at.getTime() });
                  }}
                  className="min-h-[48px] shrink-0 rounded-xl border border-zinc-900 px-2 text-sm font-bold disabled:opacity-40">
                  {t('carpool.room.propose')}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {note && <p className="rounded-lg bg-zinc-100 p-2 text-xs text-zinc-700 break-all">{note}</p>}
      <p className="rounded-xl bg-zinc-100 p-3 text-xs text-zinc-600">{t('carpool.legal')}</p>
    </div>
  );
}
