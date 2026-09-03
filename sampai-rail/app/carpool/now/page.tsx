'use client';
/**
 * /carpool/now, the urgent one-off ride (§7.3-7.4): three questions, then
 * the mutual-accept match deck. Single purpose; back arrow to the feed.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { SubHeader, LegalFootnote, useCarpoolGate, GateChecklist, gateComplete } from '@/components/carpoolShared';
import { Icon, Avatar } from '@/components/icons';
import { LineChip } from '@/components/LineChip';

interface Card {
  kind: 'seeker' | 'room';
  id: string;
  seeded: boolean;
  score: number;
  reasons: string[];
  room: { destArea: string; occupancy: number; type: string; members: { displayName: string; avatar: string | null }[] } | null;
  person: {
    displayName: string;
    avatar: string | null;
    destArea: string;
    groupSize: number;
    phoneVerified: boolean;
    completedRooms: number;
    rating: number | null;
  } | null;
}


function RideNowInner() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const gate = useCarpoolGate();
  const [lines, setLines] = useState<{ id: string; shortName: string; nameEn: string; color: string | null }[]>([]);
  const [stations, setStations] = useState<{ stopId: string; name: string }[]>([]);
  const [lineId, setLineId] = useState('');
  const [stationId, setStationId] = useState('');
  const [dest, setDest] = useState('');
  const [group, setGroup] = useState(1);
  const [womenOnly, setWomenOnly] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [deck, setDeck] = useState<Card[] | null>(null);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [results, setResults] = useState<{
    rides: { roomId: string; score: number; reasons: string[]; seeded: boolean; canJoinDirectly: boolean; groupName: string | null;
             room: { destArea: string; occupancy: number; type: string; members: { displayName: string; avatar: string | null }[] } | null }[];
    people: { userId: string; score: number; reasons: string[]; seeded: boolean;
              person: { displayName: string; destArea: string; groupSize: number; phoneVerified: boolean; completedRooms: number; rating: number | null } | null }[];
    baselinePick: string | null;
  } | null>(null);

  useEffect(() => {
    fetch('/api/lines').then((r) => r.json()).then((d) => d.available && setLines(d.lines)).catch(() => {});
  }, []);
  useEffect(() => {
    if (gate?.myRoomId) router.replace(`/carpool/room/${gate.myRoomId}`);
    if (gate?.seeker) setSeeking(true);
  }, [gate, router]);
  useEffect(() => {
    const preferred = params.get('line');
    if (!lineId && lines.length > 0) {
      const last = window.localStorage.getItem('sampai.lastLine');
      const disrupted = gate?.disruptedLines[0];
      const pick = [preferred, disrupted, last].find((x) => x && lines.some((l) => l.id === x));
      setLineId(pick ?? lines[0].id);
    }
  }, [gate, params, lineId, lines]);
  useEffect(() => {
    if (!lineId) return;
    fetch(`/api/stations?line=${lineId}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.available) return;
        setStations(d.stations);
        const last = window.localStorage.getItem(`sampai.lastStation.${lineId}`);
        if (last && d.stations.some((s: { stopId: string }) => s.stopId === last)) setStationId(last);
      });
  }, [lineId]);
  useEffect(() => {
    if (!seeking) return;
    const load = () =>
      fetch(`/api/carpool/candidates?device=${encodeURIComponent(getDeviceId())}`)
        .then((r) => r.json())
        .then((d) => {
          setDeck(d.candidates);
          setBaseline(d.baselinePick);
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 8_000);
    return () => clearInterval(id);
  }, [seeking]);

  if (gate && !gateComplete(gate)) {
    return (
      <div className="space-y-4">
        <SubHeader titleKey="carpool.start" descKey="carpool.start.desc" />
        <GateChecklist gate={gate} />
        <LegalFootnote />
      </div>
    );
  }

  /**
   * One action: creates the ride, posts it to every group I belong to, and
   * starts AI matching. Lands me in the room, where both channels report in.
   */
  const search = async () => {
    setNote(null);
    const res = await fetch('/api/carpool/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: getDeviceId(), lineId, stationId, destArea: dest,
        groupSize: group, roomPref: womenOnly ? 'women' : 'any',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setNote(d.message ?? d.error);
      return;
    }
    setResults(d);
  };

  const joinRide = async (roomId: string, direct: boolean) => {
    setNote(null);
    if (direct) {
      const res = await fetch('/api/carpool/feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: getDeviceId(), action: 'join', roomId, groupSize: group }),
      });
      const d = await res.json();
      if (!res.ok) { setNote(d.error ?? 'error'); return; }
      router.push(`/carpool/room/${roomId}`);
      return;
    }
    // Not in my groups: this is a request, the room decides.
    const res = await fetch('/api/carpool/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), candidateId: roomId, decision: 'accept' }),
    });
    const d = await res.json();
    if (d.matched && d.roomId) router.push(`/carpool/room/${d.roomId}`);
    else setNote(t('search.requested'));
  };

  const askPerson = async (userId: string) => {
    setNote(null);
    const res = await fetch('/api/carpool/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), candidateId: userId, decision: 'accept' }),
    });
    const d = await res.json();
    if (d.matched && d.roomId) router.push(`/carpool/room/${d.roomId}`);
    else setNote(t('search.requested'));
    setResults((r) => (r ? { ...r, people: r.people.filter((p) => p.userId !== userId) } : r));
  };

  const submit = async () => {
    setNote(null);
    const res = await fetch('/api/carpool/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: getDeviceId(), lineId, stationId, destArea: dest,
        groupSize: group, roomPref: womenOnly ? 'women' : 'any',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setNote(d.message ?? d.error);
      return;
    }
    window.localStorage.setItem(`sampai.lastStation.${lineId}`, stationId);
    router.push(`/carpool/room/${d.roomId}`);
  };

  const decideCard = async (card: Card, decision: 'accept' | 'skip') => {
    setNote(null);
    const res = await fetch('/api/carpool/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), candidateId: card.id, decision }),
    });
    const d = await res.json();
    if (d.matched && d.roomId) {
      setNote(t('carpool.deck.matched'));
      router.push(`/carpool/room/${d.roomId}`);
      return;
    }
    if (decision === 'accept' && d.pending) setNote(t('carpool.deck.pending'));
    setDeck((cards) => (cards ? cards.filter((c) => c.id !== card.id) : cards));
  };

  const input = 'mt-1 w-full min-h-[44px] rounded-lg border border-zinc-300 bg-white px-2 text-sm';

  // ---- Results: what is already forming, ranked. The AI ranks, you pick.
  //      (BlaBlaCar-style list; Waze reversed away from blind assignment.) ----
  if (results) {
    const { rides, people } = results;
    return (
      <div className="space-y-4">
        <SubHeader titleKey="search.title" />
        {note && (
          <p className="rounded-lg p-2.5 text-sm" style={{ background: 'var(--go-bg)', color: 'var(--ok)' }}>{note}</p>
        )}

        {rides.length === 0 && people.length === 0 ? (
          <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
            <p className="editorial text-[22px] leading-snug" style={{ color: 'var(--ink)' }}>{t('search.none')}</p>
            <p className="mt-1 text-sm" style={{ color: 'var(--ink2)' }}>{t('search.noneSub')}</p>
          </section>
        ) : null}

        {rides.length > 0 && (
          <section>
            <p className="text-[10px] font-bold uppercase" style={{ letterSpacing: '.14em', color: 'var(--clay-ink)' }}>
              {t('search.count', { n: rides.length })}
            </p>
            <ul className="mt-1.5 space-y-2">
              {rides.map((r) => (
                <li key={r.roomId} className="overflow-hidden rounded-md border" style={{ borderColor: 'var(--rule)', background: 'var(--raised)', borderLeft: '4px solid var(--clay)' }}>
                  <div className="p-3.5 pb-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[20px] font-semibold leading-tight" style={{ color: 'var(--ink)' }}>
                          {r.room?.destArea} {r.seeded && <Badge p="SEEDED" />}
                        </p>
                        <p className="mt-0.5 text-[13px]" style={{ color: 'var(--ink2)' }}>
                          {t('search.seats', { n: r.room?.occupancy ?? 0 })}
                          {r.groupName && ` · ${r.groupName}`}
                        </p>
                      </div>
                      <span className="num shrink-0 text-sm font-bold" style={{ color: 'var(--clay-ink)' }}>{r.score}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="flex">
                        {(r.room?.members ?? []).map((m, i) => (
                          <span key={i} style={{ marginLeft: i === 0 ? 0 : -8 }}>
                            <Avatar name={m.displayName} size={26} />
                          </span>
                        ))}
                      </span>
                      <span className="min-w-0 truncate text-xs" style={{ color: 'var(--ink2)' }}>
                        {(r.room?.members ?? []).map((m) => m.displayName).join(', ')}
                      </span>
                    </div>
                    <ul className="mt-1.5 list-inside list-disc text-xs" style={{ color: 'var(--ink3)' }}>
                      {r.reasons.slice(0, 2).map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => joinRide(r.roomId, r.canJoinDirectly)}
                    className="block w-full text-[16px] font-bold"
                    style={{ minHeight: 56, background: r.canJoinDirectly ? 'var(--btn-go)' : 'var(--btn-act)', color: '#fff' }}
                  >
                    {r.canJoinDirectly ? t('search.join') : t('search.request')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {people.length > 0 && (
          <section>
            <p className="text-[10px] font-bold uppercase" style={{ letterSpacing: '.14em', color: 'var(--ink3)' }}>{t('search.people')}</p>
            <p className="text-xs" style={{ color: 'var(--ink3)' }}>{t('search.peopleSub')}</p>
            <ul className="mt-1.5 space-y-2">
              {people.map((p) => (
                <li key={p.userId} className="rounded-md border p-3" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
                  <div className="flex items-center gap-2.5">
                    <Avatar name={p.person?.displayName ?? '?'} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                        {p.person?.displayName} {p.seeded && <Badge p="SEEDED" />}
                      </p>
                      <p className="text-xs" style={{ color: 'var(--ink2)' }}>
                        {p.person?.destArea} · {p.person?.groupSize === 1 ? 'alone' : `party of ${p.person?.groupSize}`}
                        {p.person?.rating ? ` · ${p.person.rating}` : ''}
                      </p>
                    </div>
                    <span className="num text-sm font-bold" style={{ color: 'var(--clay-ink)' }}>{p.score}</span>
                  </div>
                  <ul className="mt-1.5 list-inside list-disc text-xs" style={{ color: 'var(--ink3)' }}>
                    {p.reasons.slice(0, 2).map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                  <button
                    type="button"
                    onClick={() => askPerson(p.userId)}
                    className="mt-2 w-full rounded-lg text-sm font-bold"
                    style={{ minHeight: 48, background: 'var(--btn-act)', color: 'var(--btn-act-ink)' }}
                  >
                    {t('search.request')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Starting your own is the fallback, not the default. */}
        <button
          type="button"
          onClick={submit}
          className="w-full rounded-xl text-[16px] font-bold"
          style={{ minHeight: 60, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
        >
          {t('search.startOwn')}
        </button>
        <button
          type="button"
          onClick={() => setResults(null)}
          className="w-full rounded-lg border text-sm font-semibold"
          style={{ minHeight: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
        >
          {t('search.again')}
        </button>
        {results.baselinePick && (
          <p className="text-[11px]" style={{ color: 'var(--ink3)' }}>
            <Badge p="DERIVED" /> {t('search.baseline', { name: results.baselinePick })}
          </p>
        )}
        <LegalFootnote />
      </div>
    );
  }

  // ---- the three questions (§7.3) ----
  if (!seeking) {
    return (
      <div className="space-y-4">
        <SubHeader titleKey="carpool.start" descKey="carpool.start.desc" />
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
          <h2 className="text-base font-extrabold">{t('carpool.q.title')}</h2>
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.line')}</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {lines.map((l) => (
                <button key={l.id} type="button" aria-pressed={lineId === l.id} onClick={() => setLineId(l.id)}
                  className="min-h-[44px] rounded-lg px-1.5"
                  style={{ border: lineId === l.id ? '2px solid var(--ink)' : '2px solid transparent', background: lineId === l.id ? 'var(--sunk)' : 'transparent' }}>
                  <LineChip code={l.shortName} color={l.color} size="sm" />
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="cp-station" className="text-xs font-bold uppercase tracking-wide text-zinc-500">1 · {t('carpool.q.where')}</label>
            <select id="cp-station" value={stationId} onChange={(e) => setStationId(e.target.value)} className={input}>
              <option value="">,</option>
              {stations.map((s) => <option key={s.stopId} value={s.stopId}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="cp-dest" className="text-xs font-bold uppercase tracking-wide text-zinc-500">2 · {t('carpool.q.dest')}</label>
            <input id="cp-dest" value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Bangsar / KL Sentral area" className={input} />
            <p className="mt-0.5 text-[11px] text-zinc-400">{t('carpool.q.dest.hint')}</p>
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-zinc-500">3 · {t('carpool.q.group')}</span>
            <div className="mt-1 flex gap-1.5" role="radiogroup" aria-label={t('carpool.q.group')}>
              {[1, 2, 3, 4].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={group === n} onClick={() => setGroup(n)}
                  className={`min-h-[44px] min-w-[52px] rounded-lg border text-base font-extrabold ${group === n ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 text-zinc-700'}`}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          {gate?.me?.gender === 'woman' && (
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input type="checkbox" checked={womenOnly} onChange={(e) => setWomenOnly(e.target.checked)} className="h-5 w-5 accent-zinc-900" />
              <span>
                {t('carpool.q.women')}
                <span className="block text-[11px] text-zinc-500">{t('carpool.q.women.note')}</span>
              </span>
            </label>
          )}
          {note && <p className="text-sm text-red-700">{note}</p>}
          <button type="button" disabled={!stationId || dest.trim().length < 2} onClick={search}
            className="min-h-[52px] w-full rounded-xl bg-zinc-900 text-base font-extrabold text-white disabled:opacity-40">
            {t('search.find')}
          </button>
        </section>
        <LegalFootnote />
      </div>
    );
  }

  // ---- the deck (§7.4) ----
  const top = deck?.[0] ?? null;
  return (
    <div className="space-y-4">
      <SubHeader titleKey="carpool.start" descKey="carpool.start.desc" />
      <div>
        <h2 className="text-base font-extrabold">{t('carpool.deck.title')}</h2>
        <p className="text-xs text-zinc-500">{t('carpool.deck.sub')}</p>
      </div>
      {note && <p className="rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-sm text-emerald-900">{note}</p>}
      {deck === null ? (
        <p className="text-sm text-zinc-500">{t('common.loading')}</p>
      ) : top ? (
        <div className="rounded-2xl border-2 border-zinc-300 bg-white p-5 shadow-sm">
          {top.kind === 'seeker' && top.person ? (
            <>
              <div className="flex items-center gap-3">
                <Avatar name={top.person.displayName} size={48} />
                <div className="min-w-0">
                  <p className="text-lg font-extrabold">
                    {top.person.displayName} {top.seeded && <Badge p="SEEDED" />}
                  </p>
                  <p className="text-sm text-zinc-600">→ {top.person.destArea} · {top.person.groupSize === 1 ? 'alone' : `party of ${top.person.groupSize}`}</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                {top.person.phoneVerified && 'phone verified · '}
                {top.person.completedRooms > 0 && `${top.person.completedRooms} completed · `}
                {top.person.rating !== null && `${top.person.rating.toFixed(1)} stars`}
              </p>
            </>
          ) : top.room ? (
            <>
              <p className="text-lg font-extrabold">
                {t('carpool.deck.roomCard', { dest: top.room.destArea })} {top.seeded && <Badge p="SEEDED" />}
              </p>
              <p className="text-sm text-zinc-600">{t('carpool.deck.roomIn', { n: top.room.occupancy })} · {top.room.members.map((m) => m.displayName).join(', ')}</p>
              {top.room.type === 'women' && <p className="mt-1 flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--women-ink, #581C87)' }}><Icon name="women" size={12} /> {t('carpool.q.women')}</p>}
            </>
          ) : null}
          <div className="mt-3 rounded-lg bg-zinc-50 p-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">{t('carpool.deck.why')} · AI-4 score {top.score}</p>
            <ul className="mt-1 list-inside list-disc text-xs text-zinc-700">
              {top.reasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => decideCard(top, 'skip')}
              className="min-h-[56px] rounded-xl border-2 border-zinc-300 text-lg font-extrabold text-zinc-600">
              <span className="inline-flex items-center gap-1.5"><Icon name="cross" size={20} /> {t('carpool.deck.skip')}</span>
            </button>
            <button type="button" onClick={() => decideCard(top, 'accept')}
              className="min-h-[56px] rounded-xl bg-emerald-600 text-lg font-extrabold text-white">
              <span className="inline-flex items-center gap-1.5"><Icon name="check" size={20} /> {t('carpool.deck.accept')}</span>
            </button>
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">{t('carpool.deck.empty')}</p>
      )}
      <p className="text-[11px] text-zinc-500">
        <Badge p="DERIVED" />{' '}
        {baseline ? t('carpool.deck.baseline', { name: baseline }) : t('carpool.deck.baseline.none')}
      </p>
      <p className="text-[11px] text-zinc-400">{t('carpool.seeded.note')}</p>
      <LegalFootnote />
    </div>
  );
}

export default function RideNowPage() {
  return <Suspense><RideNowInner /></Suspense>;
}
