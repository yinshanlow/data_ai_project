'use client';
/**
 * The group feed, carpool's front door (v4 §7.1b, Flyte's core mechanic).
 * Rides forming in YOUR groups, one-tap join, post-a-ride, plus the groups
 * browser (join, verified-domain flow, create with admin queue, leaderboard).
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { Icon, Avatar, type IconName } from '@/components/icons';

interface FeedRide {
  roomId: string;
  groupName: string;
  destArea: string;
  originStationName: string;
  mode: string;
  departMode: string | null;
  departAt: number | null;
  occupancy: number;
  seatsLeft: number;
  seeded: boolean;
  members: { displayName: string; avatar: string | null; rating: number | null }[];
}
interface Group {
  id: string;
  name: string;
  type: string;
  description: string | null;
  domain: string | null;
  eventEndsAt: number | null;
  status: string;
  seeded: boolean;
  memberCount: number;
  isMember?: boolean;
  domainVerified?: boolean;
}
interface LineInfo { id: string; shortName: string }

export function GroupsBrowser() {
  const { t } = useI18n();
  const router = useRouter();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<{ groupId: string; email: string; code: string; demoCode: string | null }>({ groupId: '', email: '', code: '', demoCode: null });
  const [lb, setLb] = useState<{ groupId: string; rows: { rank: number; displayName: string; avatar: string | null; points: number; seeded: boolean }[] } | null>(null);
  const [creating, setCreating] = useState({ open: false, name: '', type: 'neighbourhood', domain: '' });

  const load = useCallback(() => {
    fetch(`/api/groups?device=${encodeURIComponent(getDeviceId())}`).then((r) => r.json()).then((x) => setGroups(x.groups)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, [load]);

  const groupsApi = async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), ...payload }),
    });
    const d = await res.json();
    load();
    return d;
  };

  const input = 'mt-1 w-full min-h-[44px] rounded-lg border border-zinc-300 bg-white px-2 text-sm';
  const typeIcon: Record<string, IconName> = { campus: 'campus', employer: 'employer', neighbourhood: 'neighbourhood', line: 'rail', event: 'event' };

  return (
    <div className="space-y-4">
      {note && <p className="rounded-lg p-2 text-sm" style={{ background: 'var(--sunk)', color: 'var(--ink)' }}>{note}</p>}
      {/* Heading lives in the page's SubHeader; the browser renders the list only. */}
      <section className="rounded-xl border p-4" style={{ borderColor: 'var(--rule)', background: 'var(--raised)' }}>
        <ul className="space-y-2">
          {(groups ?? []).map((g) => (
            <li key={g.id} className={`rounded-lg border p-2.5 ${g.status === 'pending' ? 'border-dashed border-zinc-300 opacity-80' : 'border-zinc-300'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold">
                    <Icon name={typeIcon[g.type] ?? 'neighbourhood'} size={16} /> {g.name} {g.seeded && <Badge p="SEEDED" />}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {t(`groups.type.${g.type}`)} · {t('groups.members', { n: g.memberCount })}
                    {g.eventEndsAt && ` · ${t('groups.event.ends', { date: new Date(g.eventEndsAt).toLocaleDateString() })}`}
                  </p>
                  {g.description && <p className="mt-0.5 text-xs text-zinc-600">{g.description}</p>}
                </div>
                <div className="shrink-0 text-right">
                  {g.status === 'pending' ? (
                    <button type="button" onClick={() => groupsApi({ action: 'approve', groupId: g.id })}
                      className="min-h-[40px] rounded-lg border border-amber-400 px-2 text-[11px] font-bold text-amber-800">
                      {t('groups.pending')}<br />{t('groups.approve')}
                    </button>
                  ) : g.isMember ? (
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-emerald-700">
                        <span className="inline-flex items-center gap-1"><Icon name="check" size={13} /> {t('groups.joined')}</span> {g.domainVerified && `· ${t('groups.verified')}`}
                      </p>
                      <button type="button" onClick={() => groupsApi({ action: 'leave', groupId: g.id })} className="min-h-[36px] rounded-lg border border-zinc-300 px-2 text-xs">
                        {t('groups.leave')}
                      </button>
                    </div>
                  ) : g.domain ? (
                    <button type="button" onClick={() => setVerifying({ groupId: g.id, email: '', code: '', demoCode: null })}
                      className="min-h-[44px] rounded-lg border border-zinc-900 px-2.5 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5"><Icon name="email" size={14} /> {t('groups.verify')}</span>
                    </button>
                  ) : (
                    <button type="button" onClick={() => groupsApi({ action: 'join', groupId: g.id })}
                      className="min-h-[44px] rounded-lg bg-zinc-900 px-3 text-sm font-bold text-white">
                      {t('groups.join')}
                    </button>
                  )}
                </div>
              </div>

              {/* domain verification flow */}
              {verifying.groupId === g.id && !g.isMember && (
                <div className="mt-2 rounded-lg bg-zinc-50 p-2 text-xs space-y-1.5">
                  <p>{t('groups.domain.need', { domain: g.domain ?? '' })}</p>
                  <div className="flex gap-1.5">
                    <input value={verifying.email} onChange={(e) => setVerifying({ ...verifying, email: e.target.value })}
                      placeholder={`you@${g.domain}`} aria-label="email" inputMode="email" className={`${input} mt-0 flex-1`} />
                    <button type="button"
                      onClick={async () => {
                        const d = await groupsApi({ action: 'verify-request', groupId: g.id, email: verifying.email });
                        setVerifying((v) => ({ ...v, demoCode: d.demoCode ?? null }));
                        if (d.error) setNote(d.error);
                      }}
                      className="min-h-[44px] shrink-0 rounded-lg border border-zinc-900 px-2 text-xs font-bold">
                      <Icon name="chevronRight" size={16} label="Send code" />
                    </button>
                  </div>
                  {verifying.demoCode && (
                    <>
                      <p className="text-amber-800"><Badge p="SEEDED" /> {t('groups.domain.demo')}<strong>{verifying.demoCode}</strong></p>
                      <div className="flex gap-1.5">
                        <input value={verifying.code} onChange={(e) => setVerifying({ ...verifying, code: e.target.value })}
                          inputMode="numeric" maxLength={6} aria-label="code" className={`${input} mt-0 flex-1`} />
                        <button type="button"
                          onClick={async () => {
                            const d = await groupsApi({ action: 'verify-confirm', groupId: g.id, code: verifying.code });
                            if (d.error) setNote(d.error);
                            else setVerifying({ groupId: '', email: '', code: '', demoCode: null });
                          }}
                          className="min-h-[44px] shrink-0 rounded-lg bg-zinc-900 px-2 text-xs font-bold text-white">
                          <Icon name="check" size={16} label="Confirm code" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* leaderboard */}
              {g.isMember && g.status === 'active' && (
                <div className="mt-1.5">
                  <button type="button"
                    onClick={async () => {
                      if (lb?.groupId === g.id) { setLb(null); return; }
                      const d = await fetch(`/api/groups?leaderboard=${g.id}`).then((r) => r.json());
                      setLb({ groupId: g.id, rows: d.leaderboard });
                    }}
                    aria-expanded={lb?.groupId === g.id}
                    className="min-h-[36px] text-xs font-bold text-zinc-600 underline">
                    <span className="inline-flex items-center gap-1.5"><Icon name="leaderboard" size={13} /> {t('groups.leaderboard')}</span>
                  </button>
                  {lb?.groupId === g.id && (
                    <ol className="mt-1 space-y-0.5 text-xs">
                      {lb.rows.map((r) => (
                        <li key={r.rank} className="flex justify-between">
                          <span className="inline-flex items-center gap-1.5">{r.rank}. <Avatar name={String(r.displayName)} size={18} /> {r.displayName} {r.seeded && <Badge p="SEEDED" />}</span>
                          <span className="font-bold tabular-nums">{t('groups.points', { n: r.points })}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>

        {/* create group (admin queue) */}
        <div className="mt-3 border-t border-zinc-100 pt-3">
          <button type="button" onClick={() => setCreating((c) => ({ ...c, open: !c.open }))} aria-expanded={creating.open}
            className="min-h-[44px] w-full rounded-lg border border-zinc-300 text-sm font-bold text-zinc-700">
            <span className="inline-flex items-center gap-1.5"><Icon name="report" size={16} /> {t('groups.create')}</span>
          </button>
          {creating.open && (
            <div className="mt-2 space-y-2">
              <p className="text-[11px] text-zinc-500">{t('groups.create.note')}</p>
              <input value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} placeholder="Sunway University" aria-label="name" className={input} />
              <select value={creating.type} onChange={(e) => setCreating({ ...creating, type: e.target.value })} aria-label="type" className={input}>
                <option value="neighbourhood">{t('groups.type.neighbourhood')}</option>
                <option value="campus">{t('groups.type.campus')}</option>
                <option value="employer">{t('groups.type.employer')}</option>
                <option value="event">{t('groups.type.event')}</option>
              </select>
              {(creating.type === 'campus' || creating.type === 'employer') && (
                <input value={creating.domain} onChange={(e) => setCreating({ ...creating, domain: e.target.value })} placeholder="sunway.edu.my" aria-label="domain" className={input} />
              )}
              <button type="button" disabled={creating.name.trim().length < 3}
                onClick={async () => {
                  await groupsApi({ action: 'create', name: creating.name, type: creating.type, domain: creating.domain || undefined });
                  setCreating({ open: false, name: '', type: 'neighbourhood', domain: '' });
                }}
                className="min-h-[44px] w-full rounded-lg bg-zinc-900 text-sm font-extrabold text-white disabled:opacity-40">
                {t('groups.create')}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
