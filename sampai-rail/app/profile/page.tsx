'use client';
/**
 * Surface, Profile (§8): the tiered identity model, made visible.
 * Tier 0 is the default (anonymous). Tier 1 unlocks carpool. Tier 2 is
 * optional and skippable. Tier 3 shows what was inferred, with the off switch.
 * Data rights (download / delete) are working buttons, not links to a policy.
 */
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon, Avatar } from '@/components/icons';

interface Me {
  user: {
    id: string;
    fullName: string | null;
    displayName: string;
    phone: string | null;
    phoneVerified: boolean;
    gender: string | null;
    avatar: string | null;
    homeArea: string | null;
    workArea: string | null;
    usualLines: string[];
    commuteAm: string | null;
    commutePm: string | null;
    employer: string | null;
    employerDomain: string | null;
    employerVerified: boolean;
    language: string | null;
    bio: string | null;
    interests: string | null;
    music: string | null;
    travelMood: string | null;
    points: number;
    walkM: number | null;
    completedRooms: number;
    noShows: number;
    rating: number | null;
    ratingCount: number;
  } | null;
  consents: Record<string, boolean>;
  derived: {
    habitualLine: string | null;
    habitualStation: string | null;
    habitualHour: number | null;
    reportCount: number;
    reliability: number | null;
  } | null;
}


export default function ProfilePage() {
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [lines, setLines] = useState<{ id: string; shortName: string }[]>([]);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [otpPhone, setOtpPhone] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [otpErr, setOtpErr] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`/api/me?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then(setMe)
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    fetch('/api/lines')
      .then((r) => r.json())
      .then((d) => d.available && setLines(d.lines));
  }, [load]);

  if (!me) return <p className="text-sm text-zinc-500">{t('common.loading')}</p>;
  const u = me.user;

  const save = async (fields: Record<string, unknown>) => {
    setMsg(null);
    const res = await fetch('/api/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), ...fields }),
    });
    if (res.ok) {
      setMsg(t('profile.saved'));
      load();
    } else {
      const d = await res.json().catch(() => ({}));
      setMsg(d.error ?? 'error');
    }
  };

  const setConsent = async (key: string, granted: boolean) => {
    await fetch('/api/consents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), key, granted }),
    });
    load();
  };

  const requestOtp = async () => {
    setOtpErr(null);
    const res = await fetch('/api/me/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), phone: otpPhone }),
    });
    const d = await res.json();
    if (!res.ok) setOtpErr(d.message ?? d.error);
    else setDemoCode(d.demoCode);
  };
  const verifyOtp = async () => {
    setOtpErr(null);
    const res = await fetch('/api/me/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), code: codeInput }),
    });
    const d = await res.json();
    if (!res.ok) setOtpErr(d.message ?? d.error);
    else {
      setDemoCode(null);
      setCodeInput('');
      load();
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm(t('profile.data.deleteConfirm'))) return;
    await fetch('/api/me/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId() }),
    });
    setMsg(t('profile.data.deleted'));
    load();
  };

  const input = 'mt-1 w-full min-h-[44px] rounded-lg border border-zinc-300 bg-white px-2 text-sm';
  const label = 'text-xs font-bold uppercase tracking-wide text-zinc-500';
  const why = 'mt-0.5 text-[11px] text-zinc-400';

  return (
    <div className="space-y-5">
      {/* Tier 0 explainer */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-bold">{t('profile.tier0.title')}</h2>
        <p className="mt-1 text-xs text-zinc-600">{t('profile.tier0.body')}</p>
      </section>

      {/* Tier 1 */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">{u ? <><Avatar name={u.displayName} size={28} /> {u.displayName}</> : t('profile.create')}</h2>
        <div>
          <label htmlFor="fullName" className={label}>{t('profile.fullName')}</label>
          <p className={why}>{t('profile.fullName.why')}</p>
          <input id="fullName" defaultValue={u?.fullName ?? ''} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={input} autoComplete="name" />
        </div>
        <div>
          <label htmlFor="displayName" className={label}>{t('profile.displayName')}</label>
          <p className={why}>{t('profile.displayName.why')}</p>
          <input id="displayName" defaultValue={u?.displayName ?? ''} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className={input} placeholder="Nurul S." />
        </div>
        <div>
          <span className={label}>{t('profile.gender')}</span>
          <p className={why}>{t('profile.gender.why')}</p>
          <div className="mt-1 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('profile.gender')}>
            {(['woman', 'man', 'other'] as const).map((g) => {
              const sel = (form.gender ?? u?.gender) === g;
              return (
                <button key={g} type="button" role="radio" aria-checked={sel} onClick={() => setForm({ ...form, gender: g })}
                  className={`min-h-[44px] rounded-lg border px-3 text-sm font-semibold ${sel ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white text-zinc-700'}`}>
                  {t(`profile.gender.${g}`)}
                </button>
              );
            })}
          </div>
        </div>
        {/* Avatars are initials on a neutral fill, generated from the display
            name. No emoji, and nothing to pick or mistranslate. */}
        <div>
          <span className={label}>{t('profile.avatar')}</span>
          <div className="mt-1 flex items-center gap-2">
            <Avatar name={String(form.displayName ?? u?.displayName ?? '?')} size={44} />
            <span className="text-xs" style={{ color: 'var(--ink3)' }}>{t('profile.avatar.auto')}</span>
          </div>
        </div>
        <button type="button" onClick={() => save(form)} className="min-h-[44px] w-full rounded-lg bg-zinc-900 text-sm font-extrabold text-white">
          {t('profile.save')}
        </button>
        {msg && <p className="text-xs font-semibold text-emerald-700">{msg}</p>}

        {/* Phone + OTP */}
        {u && (
          <div className="border-t border-zinc-100 pt-3">
            <span className={label}>{t('profile.phone')}</span>
            <p className={why}>{t('profile.phone.why')}</p>
            {u.phoneVerified ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--ok)' }}><Icon name="check" size={14} /> {t('profile.phone.verified')} · {u.phone}</p>
            ) : (
              <div className="mt-1 space-y-2">
                <div className="flex gap-2">
                  <input value={otpPhone} onChange={(e) => setOtpPhone(e.target.value)} placeholder="012-345 6789" inputMode="tel" autoComplete="tel"
                    aria-label={t('profile.phone')} className={`${input} mt-0 flex-1`} />
                  <button type="button" onClick={requestOtp} className="min-h-[44px] shrink-0 rounded-lg border border-zinc-900 px-3 text-sm font-bold">
                    {t('profile.phone.send')}
                  </button>
                </div>
                {demoCode && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-900">
                    <p><Badge p="SEEDED" /> {t('profile.phone.demo')}<strong className="text-base tabular-nums">{demoCode}</strong></p>
                    <div className="mt-1.5 flex gap-2">
                      <input value={codeInput} onChange={(e) => setCodeInput(e.target.value)} inputMode="numeric" maxLength={6}
                        aria-label={t('profile.phone.enter')} placeholder={t('profile.phone.enter')} className={`${input} mt-0 flex-1`} />
                      <button type="button" onClick={verifyOtp} className="min-h-[44px] shrink-0 rounded-lg bg-zinc-900 px-3 text-sm font-bold text-white">
                        {t('profile.phone.verify')}
                      </button>
                    </div>
                  </div>
                )}
                {otpErr && <p className="text-xs text-red-700">{otpErr}</p>}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Tier 2 */}
      {u && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
          <h2 className="text-sm font-bold">{t('profile.tier2.title')}</h2>
          <p className="text-xs text-zinc-500">{t('profile.tier2.body')}</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="homeArea" className={label}>{t('profile.homeArea')}</label>
              <input id="homeArea" defaultValue={u.homeArea ?? ''} onChange={(e) => setForm({ ...form, homeArea: e.target.value })} className={input} placeholder="Kelana Jaya" />
            </div>
            <div>
              <label htmlFor="workArea" className={label}>{t('profile.workArea')}</label>
              <input id="workArea" defaultValue={u.workArea ?? ''} onChange={(e) => setForm({ ...form, workArea: e.target.value })} className={input} placeholder="Bangsar" />
            </div>
          </div>
          <div>
            <span className={label}>{t('profile.usualLines')}</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {lines.map((l) => {
                const cur = (form.usualLines as string[] | undefined) ?? u.usualLines;
                const sel = cur.includes(l.id);
                return (
                  <button key={l.id} type="button" aria-pressed={sel}
                    onClick={() => setForm({ ...form, usualLines: sel ? cur.filter((x) => x !== l.id) : [...cur, l.id] })}
                    className={`min-h-[44px] rounded-lg border px-3 text-xs font-bold ${sel ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 text-zinc-700'}`}>
                    {l.shortName}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="am" className={label}>{t('profile.commuteAm')}</label>
              <input id="am" defaultValue={u.commuteAm ?? ''} onChange={(e) => setForm({ ...form, commuteAm: e.target.value })} className={input} placeholder="07:30-08:30" />
            </div>
            <div>
              <label htmlFor="pm" className={label}>{t('profile.commutePm')}</label>
              <input id="pm" defaultValue={u.commutePm ?? ''} onChange={(e) => setForm({ ...form, commutePm: e.target.value })} className={input} placeholder="18:00-19:00" />
            </div>
          </div>
          <div>
            <label htmlFor="bio" className={label}>{t('profile.bio')}</label>
            <input id="bio" defaultValue={u.bio ?? ''} maxLength={120} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={input} placeholder={t('profile.bio.ph')} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="interests" className={label}>{t('profile.interests')}</label>
              <input id="interests" defaultValue={u.interests ?? ''} onChange={(e) => setForm({ ...form, interests: e.target.value })} className={input} placeholder="hiking, K-drama" />
            </div>
            <div>
              <label htmlFor="music" className={label}>{t('profile.music')}</label>
              <input id="music" defaultValue={u.music ?? ''} onChange={(e) => setForm({ ...form, music: e.target.value })} className={input} placeholder="indie / K-pop" />
            </div>
          </div>
          <div>
            <span className={label}>{t('profile.mood')}</span>
            <p className={why}>{t('profile.mood.why')}</p>
            <div className="mt-1 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('profile.mood')}>
              {(['chatty', 'quiet', 'music', 'any'] as const).map((m) => {
                const sel = (form.travelMood ?? u.travelMood) === m;
                return (
                  <button key={m} type="button" role="radio" aria-checked={sel} onClick={() => setForm({ ...form, travelMood: m })}
                    className={`min-h-[44px] rounded-lg border px-3 text-sm font-semibold ${sel ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white text-zinc-700'}`}>
                    {t(`profile.mood.${m}`)}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label htmlFor="employer" className={label}>{t('profile.employer')}</label>
            <p className={why}>{t('profile.employer.why')}</p>
            <input id="employer" defaultValue={u.employer ?? ''} onChange={(e) => setForm({ ...form, employer: e.target.value })} className={input} placeholder="Maybank / UM" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="lang" className={label}>{t('profile.language')}</label>
              <select id="lang" defaultValue={u.language ?? ''} onChange={(e) => setForm({ ...form, language: e.target.value || null })} className={input}>
                <option value="">,</option>
                <option value="ms">Bahasa Malaysia</option>
                <option value="en">English</option>
                <option value="zh">中文</option>
                <option value="ta">தமிழ்</option>
              </select>
            </div>
            <div>
              <label htmlFor="walk" className={label}>{t('profile.walk')}</label>
              <input id="walk" type="number" min={0} max={800} step={100} defaultValue={u.walkM ?? ''} onChange={(e) => setForm({ ...form, walkM: e.target.value ? Number(e.target.value) : null })} className={input} />
            </div>
          </div>
          <button type="button" onClick={() => save(form)} className="min-h-[44px] w-full rounded-lg bg-zinc-900 text-sm font-extrabold text-white">
            {t('profile.save')}
          </button>
        </section>
      )}

      {/* Tier 3, derived */}
      {u && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-bold">{t('profile.tier3.title')} <Badge p="DERIVED" /></h2>
          <p className="mt-1 text-xs text-zinc-500">{t('profile.tier3.body')}</p>
          {me.derived ? (
            <ul className="mt-2 space-y-1 text-sm text-zinc-700">
              <li>{t('profile.tier3.habitualLine')}: <strong>{me.derived.habitualLine ?? ','}</strong></li>
              <li>{t('profile.tier3.habitualStation')}: <strong>{me.derived.habitualStation ?? ','}</strong></li>
              <li>{t('profile.tier3.habitualHour')}: <strong>{me.derived.habitualHour !== null ? `${me.derived.habitualHour}:00` : ','}</strong></li>
              <li>
                {t('profile.tier3.reliability')}:{' '}
                <strong>{me.derived.reliability !== null ? `${me.derived.reliability}%` : t('profile.tier3.reliability.na')}</strong>
              </li>
              <li>{t('profile.tier3.completion')}: <strong>{u.completedRooms} completed · {u.noShows} no-shows</strong></li>
              <li>{t('profile.tier3.rating')}: <strong>{u.rating ? `${u.rating.toFixed(1)} stars (${u.ratingCount})` : 'not rated yet'}</strong></li>
              <li>{t('profile.points')}: <strong>{u.points} pts</strong> <span className="text-xs text-zinc-400">(+10 per completed ride)</span></li>
            </ul>
          ) : (
            <p className="mt-2 text-sm text-zinc-500">{t('profile.tier3.none')}</p>
          )}
        </section>
      )}

      {/* Consents */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-bold">{t('profile.consents.title')}</h2>
        <div className="mt-2 space-y-2">
          {(['profile', 'location', 'history'] as const).map((k) => (
            <label key={k} className="flex min-h-[44px] items-center justify-between gap-2 text-sm">
              <span>{t(`profile.consents.${k}`)}</span>
              <input type="checkbox" checked={me.consents[k] ?? false} onChange={(e) => setConsent(k, e.target.checked)} className="h-6 w-6 accent-zinc-900" />
            </label>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">{t('profile.consents.note')}</p>
      </section>

      {/* Data rights */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-bold">{t('profile.data.title')}</h2>
        <div className="mt-2 flex gap-2">
          <a href={`/api/me/data?device=${encodeURIComponent(getDeviceId())}`} download
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-zinc-900 text-sm font-bold">
            <span className="inline-flex items-center gap-1.5"><Icon name="download" size={15} /> {t('profile.data.download')}</span>
          </a>
          <button type="button" onClick={deleteAccount}
            className="min-h-[44px] flex-1 rounded-lg border border-red-600 text-sm font-bold text-red-700">
            {t('profile.data.delete')}
          </button>
        </div>
        <div className="mt-3 rounded-lg bg-zinc-50 p-2 text-[11px] text-zinc-600">
          <p className="font-bold">{t('profile.ladder.title')}</p>
          <p className="mt-0.5">{t('profile.ladder.body')}</p>
        </div>
      </section>
    </div>
  );
}
