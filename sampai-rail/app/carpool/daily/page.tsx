'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { SubHeader, LegalFootnote, useCarpoolGate, GateChecklist, gateComplete } from '@/components/carpoolShared';

interface RecurringTrip {
  id: string;
  lineId: string;
  originStationName: string;
  destArea: string;
  days: string;
  windowStart: string;
  windowEnd: string;
  paused: boolean;
  seeded: boolean;
}

function DailyInner() {
  const { t } = useI18n();
  const gate = useCarpoolGate();
  const [lines, setLines] = useState<{ id: string; shortName: string }[]>([]);
  const [lineId, setLineId] = useState('');
  const [stations, setStations] = useState<{ stopId: string; name: string }[]>([]);
  const [stationId, setStationId] = useState('');
  const [trips, setTrips] = useState<RecurringTrip[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [rtForm, setRtForm] = useState({ days: '12345', windowStart: '07:45', windowEnd: '08:15', dest: '' });

  useEffect(() => {
    fetch('/api/lines').then((r) => r.json()).then((d) => d.available && setLines(d.lines)).catch(() => {});
    fetch(`/api/carpool/regular?device=${encodeURIComponent(getDeviceId())}`).then((r) => r.json()).then((d) => setTrips(d.trips)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!lineId && lines.length > 0) {
      const last = window.localStorage.getItem('sampai.lastLine');
      setLineId(last && lines.some((l) => l.id === last) ? last : lines[0].id);
    }
  }, [lines, lineId]);
  useEffect(() => {
    if (!lineId) return;
    fetch(`/api/stations?line=${lineId}`).then((r) => r.json()).then((d) => d.available && setStations(d.stations));
  }, [lineId]);

  const input = 'mt-1 w-full min-h-[44px] rounded-lg border border-zinc-300 bg-white px-2 text-sm';

  if (gate && !gateComplete(gate)) {
    return (
      <div className="space-y-4">
        <SubHeader titleKey="carpool.mode.regular" descKey="carpool.modeDesc.regular" backTo="/plan" />
        <GateChecklist gate={gate} />
      </div>
    );
  }

    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const rtAction = async (action: string, tripId?: string) => {
      setNote(null);
      const res = await fetch('/api/carpool/regular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: getDeviceId(), action, tripId,
          lineId, stationId, destArea: rtForm.dest, days: rtForm.days,
          windowStart: rtForm.windowStart, windowEnd: rtForm.windowEnd,
        }),
      });
      const d = await res.json();
      if (!res.ok) { setNote(d.error ?? 'error'); return; }
      if (action === 'match') setNote(d.roomId ? t('carpool.regular.matched', { n: d.matchedTrips }) : t('carpool.regular.nomatch'));
      fetch(`/api/carpool/regular?device=${encodeURIComponent(getDeviceId())}`).then((r) => r.json()).then((x) => setTrips(x.trips));
    };
    return (
      <div className="space-y-4">
        <SubHeader titleKey="carpool.mode.regular" descKey="carpool.modeDesc.regular" backTo="/plan" />
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
          <h2 className="text-base font-extrabold">{t('carpool.regular.title')}</h2>
          <p className="text-xs text-zinc-500">{t('carpool.regular.body')}</p>
          {trips === null ? (
            <p className="text-sm text-zinc-500">{t('common.loading')}</p>
          ) : trips.length === 0 ? (
            <p className="text-sm text-zinc-500">{t('carpool.regular.none')}</p>
          ) : (
            <ul className="space-y-2">
              {trips.map((tr) => (
                <li key={tr.id} className={`rounded-lg border p-2.5 text-sm ${tr.paused ? 'border-zinc-200 opacity-60' : 'border-zinc-300'}`}>
                  <p className="font-bold">
                    {tr.originStationName} → {tr.destArea} {tr.seeded && <Badge p="SEEDED" />}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {[...tr.days].map((d) => dayNames[Number(d) - 1]).join(' ')} · {tr.windowStart}-{tr.windowEnd}
                    {tr.paused && ' · paused'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => rtAction('match', tr.id)} className="min-h-[40px] rounded-lg bg-zinc-900 px-2.5 text-xs font-bold text-white">
                      {t('carpool.regular.match')}
                    </button>
                    <button type="button" onClick={() => rtAction(tr.paused ? 'resume' : 'pause', tr.id)} className="min-h-[40px] rounded-lg border border-zinc-300 px-2.5 text-xs font-semibold">
                      {tr.paused ? t('carpool.regular.resume') : t('carpool.regular.pause')}
                    </button>
                    <button type="button" onClick={() => rtAction('delete', tr.id)} className="min-h-[40px] rounded-lg border border-red-200 px-2.5 text-xs font-semibold text-red-700">
                      {t('carpool.regular.delete')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-bold">{t('carpool.regular.add')}</h3>
          <div>
            <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.line')}</label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {lines.map((l) => (
                <button key={l.id} type="button" aria-pressed={lineId === l.id} onClick={() => setLineId(l.id)}
                  className={`min-h-[40px] rounded-lg px-2.5 text-xs font-extrabold ${lineId === l.id ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
                  {l.shortName}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="rt-station" className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.q.where')}</label>
            <select id="rt-station" value={stationId} onChange={(e) => setStationId(e.target.value)} className={input}>
              <option value="">,</option>
              {stations.map((s) => <option key={s.stopId} value={s.stopId}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rt-dest" className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.q.dest')}</label>
            <input id="rt-dest" value={rtForm.dest} onChange={(e) => setRtForm({ ...rtForm, dest: e.target.value })} placeholder="Bangsar" className={input} />
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.regular.days')}</span>
            <div className="mt-1 flex gap-1">
              {dayNames.map((d, i) => {
                const digit = String(i + 1);
                const on = rtForm.days.includes(digit);
                return (
                  <button key={d} type="button" aria-pressed={on}
                    onClick={() => setRtForm({ ...rtForm, days: on ? rtForm.days.replace(digit, '') : [...rtForm.days + digit].sort().join('') })}
                    className={`min-h-[40px] flex-1 rounded-lg text-[11px] font-bold ${on ? 'bg-zinc-900 text-white' : 'border border-zinc-300 text-zinc-600'}`}>
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="rt-ws" className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('carpool.regular.window')}</label>
              <input id="rt-ws" type="time" value={rtForm.windowStart} onChange={(e) => setRtForm({ ...rtForm, windowStart: e.target.value })} className={input} />
            </div>
            <div>
              <label htmlFor="rt-we" className="text-xs font-bold uppercase tracking-wide text-zinc-500">&nbsp;</label>
              <input id="rt-we" type="time" value={rtForm.windowEnd} onChange={(e) => setRtForm({ ...rtForm, windowEnd: e.target.value })} className={input} />
            </div>
          </div>
          {note && <p className="text-sm font-semibold text-emerald-700">{note}</p>}
          <button type="button" disabled={!stationId || rtForm.dest.trim().length < 2 || rtForm.days.length === 0}
            onClick={() => rtAction('create')}
            className="min-h-[48px] w-full rounded-xl bg-zinc-900 text-sm font-extrabold text-white disabled:opacity-40">
            {t('carpool.regular.add')}
          </button>
        </section>
        <LegalFootnote />
      </div>
    );
}

export default function DailyPage() {
  return <Suspense><DailyInner /></Suspense>;
}
