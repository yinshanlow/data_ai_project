'use client';
/**
 * Surface, Report (§6.2): one hand, on a platform, under 15 seconds.
 * No account. The NO answer is as prominent as YES, negative reports are how
 * the engine tells "one unlucky person" from "the line is down".
 */
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { LineChip } from '@/components/LineChip';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon } from '@/components/icons';

interface LineInfo {
  id: string;
  shortName: string;
  nameEn: string;
  color: string | null;
  textColor: string | null;
}
interface Station {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
}

function ordinal(n: number, lang: string): string {
  if (lang === 'ms') return ''; // BM string already carries "ke-{n}"
  if (n % 100 >= 11 && n % 100 <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

function ReportForm() {
  const { t, lang } = useI18n();
  const params = useSearchParams();
  const router = useRouter();
  const [lines, setLines] = useState<LineInfo[]>([]);
  const [lineId, setLineId] = useState<string>('');
  const [stations, setStations] = useState<Station[]>([]);
  const [stationId, setStationId] = useState<string>('');
  const [isDelayed, setIsDelayed] = useState<boolean | null>(null);
  const [waitBand, setWaitBand] = useState<string | null>(null);
  const [couldBoard, setCouldBoard] = useState<string | null>(null);
  const [freeText, setFreeText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ n: number; station: string; min: number } | null>(null);
  const [geoNote, setGeoNote] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/lines')
      .then((r) => r.json())
      .then((d) => {
        if (!d.available) return;
        const ls: LineInfo[] = d.lines;
        setLines(ls);
        // Auto-detect likely line from context (§6.2): URL param, then last viewed.
        const fromUrl = params.get('line');
        const last = window.localStorage.getItem('sampai.lastLine');
        const pick = [fromUrl, last].find((x) => x && ls.some((l) => l.id === x));
        setLineId(pick ?? ls[0]?.id ?? '');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!lineId) return;
    window.localStorage.setItem('sampai.lastLine', lineId);
    fetch(`/api/stations?line=${lineId}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.available) {
          setStations([]);
          return;
        }
        setStations(d.stations);
        const fromUrl = params.get('station');
        const last = window.localStorage.getItem(`sampai.lastStation.${lineId}`);
        const pick = [fromUrl, last].find((x) => x && d.stations.some((s: Station) => s.stopId === x));
        setStationId(pick ?? '');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineId]);

  const station = useMemo(() => stations.find((s) => s.stopId === stationId), [stations, stationId]);

  // One foreground geolocation read; nearest station computed ON DEVICE.
  // Coordinates are discarded immediately, only the station ID is kept (§8).
  const useNearest = () => {
    setGeoNote(null);
    if (!navigator.geolocation) {
      setGeoNote('Geolocation unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        let best: Station | null = null;
        let bestD = Infinity;
        for (const s of stations) {
          const d = (s.lat - latitude) ** 2 + (s.lon - longitude) ** 2;
          if (d < bestD) {
            bestD = d;
            best = s;
          }
        }
        if (best) setStationId(best.stopId);
      },
      () => setGeoNote('Location permission denied, pick your station from the list.'),
      { maximumAge: 60_000, timeout: 8_000 },
    );
  };

  const submit = async () => {
    if (isDelayed === null || !station) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: getDeviceId(),
          lineId,
          stationId: station.stopId,
          isDelayed,
          waitBand: isDelayed ? waitBand : null,
          couldBoard,
          freeText: freeText.trim() || null,
        }),
      });
      const d = await res.json();
      if (res.status === 429) {
        setError(d.error === 'daily_limit' ? t('report.dailyLimit') : t('report.rateLimited', { s: d.retryInSeconds ?? 60 }));
        return;
      }
      if (!res.ok) {
        setError(t('report.error'));
        return;
      }
      window.localStorage.setItem(`sampai.lastStation.${lineId}`, station.stopId);
      setDone({ n: d.rankAtStation, station: d.stationName, min: d.windowMinutes });
    } catch {
      setError(t('report.error'));
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
            aria-label={t('common.back')}
            className="flex shrink-0 items-center justify-center rounded-lg border"
            style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
          >
            <Icon name="back" size={20} />
          </button>
          <h2 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>{t('report.title')}</h2>
        </div>
        <div className="rounded-xl border p-6" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
          <p className="num text-[72px] font-bold leading-none" style={{ color: 'var(--ok)' }}>
            {done.n}
            <span className="text-[28px]">{ordinal(done.n, lang)}</span>
          </p>
          <h2 className="editorial mt-2 text-[26px] leading-snug" style={{ color: 'var(--ink)' }}>
            {t('report.confirm.body', { n: done.n, ord: ordinal(done.n, lang), station: done.station, min: done.min })}
          </h2>
          <p className="mt-2 text-sm" style={{ color: 'var(--ink2)' }}>
            {t('report.confirm.title')} <Badge p="COMMUNITY" />
          </p>
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setIsDelayed(null);
              setWaitBand(null);
              setCouldBoard(null);
              setFreeText('');
            }}
            className="mt-4 rounded-lg border px-4 text-sm font-bold"
            style={{ minHeight: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
          >
            {t('report.confirm.again')}
          </button>
        </div>
        {/* The exact moment she is stranded, the carpool panel on --emph (handoff §9). */}
        {isDelayed === true && (
          <div className="rounded-xl p-5" style={{ background: 'var(--emph)', color: 'var(--emph-ink)' }}>
            <p className="editorial text-[24px] leading-snug">{t('report.confirm.stranded')}</p>
            <a
              href={`/carpool/now?line=${lineId}`}
              className="mt-3 flex w-full items-center justify-center rounded-xl text-[17px] font-bold"
              style={{ minHeight: 76, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
            >
              <span className="inline-flex items-center gap-2"><Icon name="carpool" size={18} /> {t('now.carpoolCta')}</span>
            </a>
            <p className="mt-2 text-xs opacity-70">RM18 solo → RM4.50 × 4 (OFFICIAL → DERIVED)</p>
          </div>
        )}
      </div>
    );
  }

  const chip = (selected: boolean) =>
    `min-h-[44px] rounded-lg border px-3 text-sm font-semibold ${
      selected ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white text-zinc-700'
    }`;

  return (
    <div className="space-y-5">
      {/* Reached from Now, a station, or a push poll, so go back where they came
          from; fall back to Now when opened cold. */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
          aria-label={t('common.back')}
          className="flex shrink-0 items-center justify-center rounded-lg border"
          style={{ width: 44, height: 44, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
        >
          <Icon name="back" size={20} />
        </button>
        <h2 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>{t('report.title')}</h2>
      </div>
      <p className="text-xs text-zinc-500">{t('report.noAccount')}</p>

      {/* Line */}
      <div>
        <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('report.line')}</label>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('report.line')}>
          {lines.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={lineId === l.id}
              onClick={() => setLineId(l.id)}
              className="min-h-[44px] rounded-lg px-1.5"
              style={{ border: lineId === l.id ? '2px solid var(--ink)' : '2px solid transparent', background: lineId === l.id ? 'var(--sunk)' : 'transparent' }}
            >
              <LineChip code={l.shortName} color={l.color} size="sm" />
            </button>
          ))}
        </div>
      </div>

      {/* Station */}
      <div>
        <label htmlFor="station" className="text-xs font-bold uppercase tracking-wide text-zinc-500">
          {t('report.station')}
        </label>
        <div className="mt-1.5 flex gap-2">
          <select
            id="station"
            value={stationId}
            onChange={(e) => setStationId(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-2 text-sm"
          >
            <option value="">,</option>
            {stations.map((s) => (
              <option key={s.stopId} value={s.stopId}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={useNearest}
            className="min-h-[44px] shrink-0 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700"
          >
            <span className="inline-flex items-center gap-1.5"><Icon name="pin" size={14} /> {t('report.nearest')}</span>
          </button>
        </div>
        <p className="mt-1 text-[10px] text-zinc-400">{t('report.nearest.note')}</p>
        {geoNote && <p className="mt-1 text-xs text-amber-700">{geoNote}</p>}
      </div>

      {/* THE question */}
      <div>
        <h2 className="text-lg font-extrabold">{t('report.question')}</h2>
        {/* Equal mass carries "a NO is worth as much as a YES"; colour picks the
            right one at arm's length. Both FILLED solid (handoff §9). */}
        <div className="mt-2 grid grid-cols-2 gap-3">
          <button
            type="button"
            aria-pressed={isDelayed === true}
            onClick={() => setIsDelayed(true)}
            className="flex flex-col items-start justify-center rounded-xl p-4 text-left"
            style={{
              minHeight: 156,
              background: 'var(--btn-danger)',
              color: 'var(--btn-danger-ink)',
              outline: isDelayed === true ? '3px solid var(--ink)' : 'none',
              outlineOffset: 2,
              opacity: isDelayed === false ? 0.45 : 1,
            }}
          >
            <span className="text-[44px] font-bold leading-none">{t('report.yes')}</span>
            <span className="mt-2 text-lg font-semibold opacity-90">{t('report.yes.sub')}</span>
          </button>
          <button
            type="button"
            aria-pressed={isDelayed === false}
            onClick={() => setIsDelayed(false)}
            className="flex flex-col items-start justify-center rounded-xl p-4 text-left"
            style={{
              minHeight: 156,
              background: 'var(--btn-go)',
              color: 'var(--btn-go-ink)',
              outline: isDelayed === false ? '3px solid var(--ink)' : 'none',
              outlineOffset: 2,
              opacity: isDelayed === true ? 0.45 : 1,
            }}
          >
            <span className="text-[44px] font-bold leading-none">{t('report.no')}</span>
            <span className="mt-2 text-lg font-semibold opacity-90">{t('report.no.sub')}</span>
          </button>
        </div>
        <p className="mt-1.5 text-xs" style={{ color: 'var(--ink2)' }}>{t('report.noWorth')}</p>
      </div>

      {/* Follow-ups */}
      {isDelayed === true && (
        <div>
          <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('report.wait')}</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('report.wait')}>
            {(['<5', '5-15', '15-30', '30+'] as const).map((w) => (
              <button key={w} type="button" role="radio" aria-checked={waitBand === w} onClick={() => setWaitBand(w)} className={chip(waitBand === w)}>
                {t(`report.wait.${w === '<5' ? 'lt5' : w}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {isDelayed !== null && (
        <div>
          <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">{t('report.board')}</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('report.board')}>
            {(['yes', 'full1', 'full2'] as const).map((b) => (
              <button key={b} type="button" role="radio" aria-checked={couldBoard === b} onClick={() => setCouldBoard(b)} className={chip(couldBoard === b)}>
                {t(`report.board.${b}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {isDelayed === true && (
        <div>
          <label htmlFor="freetext" className="text-xs font-bold uppercase tracking-wide text-zinc-500">
            {t('report.freeText')}
          </label>
          <textarea
            id="freetext"
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={t('report.freeText.placeholder')}
            className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white p-2 text-sm"
          />
        </div>
      )}

      {error && <p className="rounded-lg bg-red-50 border border-red-200 p-2 text-sm text-red-800">{error}</p>}

      <button
        type="button"
        disabled={isDelayed === null || !station || sending}
        onClick={submit}
        className="w-full rounded-xl text-[17px] font-bold disabled:opacity-40"
        style={{ minHeight: 72, background: 'var(--btn-danger)', color: 'var(--btn-danger-ink)' }}
      >
        {sending ? '…' : t('report.submit')}
      </button>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense>
      <ReportForm />
    </Suspense>
  );
}
