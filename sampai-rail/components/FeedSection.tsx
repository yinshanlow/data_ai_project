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
import { LineChip } from '@/components/LineChip';

interface FeedRide {
  roomId: string;
  lineId: string;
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
interface LineInfo { id: string; shortName: string; color: string | null }

export function FeedSection({ lines }: { lines: LineInfo[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [feed, setFeed] = useState<FeedRide[] | null>(null);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [post, setPost] = useState({ open: false, groupId: '', lineId: '', stationId: '', dest: '' });
  const [stations, setStations] = useState<{ stopId: string; name: string }[]>([]);

  const load = useCallback(() => {
    const d = encodeURIComponent(getDeviceId());
    fetch(`/api/carpool/feed?device=${d}`).then((r) => r.json()).then((x) => setFeed(x.feed)).catch(() => {});
    fetch(`/api/groups?device=${d}`).then((r) => r.json()).then((x) => setGroups(x.groups)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!post.lineId) return;
    fetch(`/api/stations?line=${post.lineId}`).then((r) => r.json()).then((d) => d.available && setStations(d.stations));
  }, [post.lineId]);

  const joinRide = async (roomId: string) => {
    setNote(null);
    const res = await fetch('/api/carpool/feed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), action: 'join', roomId }),
    });
    const d = await res.json();
    if (!res.ok) { setNote(d.error ?? 'error'); return; }
    setNote(t('feed.joined'));
    router.push(`/carpool/room/${roomId}`);
  };

  const submitPost = async () => {
    const res = await fetch('/api/carpool/feed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: getDeviceId(), action: 'post', groupId: post.groupId,
        lineId: post.lineId, stationId: post.stationId, destArea: post.dest, departMode: 'now',
      }),
    });
    const d = await res.json();
    if (d.ok && d.roomId) router.push(`/carpool/room/${d.roomId}`);
    else setNote(d.error ?? 'error');
  };

  const input = 'mt-1 w-full min-h-[44px] rounded-lg border border-zinc-300 bg-white px-2 text-sm';
  const typeIcon: Record<string, IconName> = { campus: 'campus', employer: 'employer', neighbourhood: 'neighbourhood', line: 'rail', event: 'event' };
  const myGroups = (groups ?? []).filter((g) => g.isMember && g.status === 'active');

  return (
    <div className="space-y-4">
      {/* Feed */}
      {/* OPEN RIDES: no panel tint, a blue eyebrow, and cards that stand on the
          page individually, so this reads as a public list rather than the
          personal crew panel above. */}
      <section>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase" style={{ letterSpacing: '.14em', color: 'var(--clay-ink)' }}>
          <Icon name="official" size={12} /> {t('carpool.eyebrow.open')}
        </p>
        <h2 className="mt-0.5 text-lg font-bold" style={{ color: 'var(--ink)' }}>
          {t('feed.title')}
          {feed && feed.length > 0 && (
            <span className="ml-2 text-xs font-semibold" style={{ color: 'var(--ink3)' }}>{t('feed.count', { n: feed.length })}</span>
          )}
        </h2>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--ink3)' }}>{t('feed.sub')}</p>
        {note && <p className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-sm text-emerald-900">{note}</p>}
        {feed === null ? (
          <p className="mt-2 text-sm text-zinc-500">{t('common.loading')}</p>
        ) : myGroups.length === 0 ? (
          <div className="mt-2 rounded-lg border p-2.5 text-sm" style={{ borderColor: 'var(--warn-border)', background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>
            {t('feed.noGroups')}{' '}
            <a href="/carpool/groups" className="inline-flex items-center gap-1 font-bold underline">{t('groups.title')} <Icon name="chevronRight" size={13} /></a>
          </div>
        ) : feed.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">{t('feed.empty')}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {feed.map((r) => (
              <li key={r.roomId} className="overflow-hidden rounded-md border" style={{ borderColor: 'var(--rule)', background: 'var(--raised)', borderLeft: '4px solid var(--clay)' }}>
                {/* Fixed reading order (handoff §1): destination → origin+time →
                    seats-left number → people → full-width flush Join bar. */}
                <div className="flex items-start justify-between gap-3 p-3.5 pb-2">
                  <div className="min-w-0">
                    <p className="text-[22px] font-semibold leading-tight" style={{ color: 'var(--ink)' }}>
                      {r.destArea} {r.seeded && <Badge p="SEEDED" />}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[14px]" style={{ color: 'var(--ink2)' }}>
                      {(() => {
                        const line = lines.find((l) => l.id === r.lineId);
                        return line ? <LineChip code={line.shortName} color={line.color} size="sm" /> : null;
                      })()}
                      {r.originStationName} ·{' '}
                      {r.departMode === 'at' && r.departAt
                        ? t('feed.departsIn', { min: Math.max(0, Math.round((r.departAt - Date.now()) / 60_000)) })
                        : t('feed.departsNow')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="num text-[26px] font-bold leading-none" style={{ color: 'var(--ink)' }}>{r.seatsLeft}</p>
                    <p className="text-[11px]" style={{ color: 'var(--ink3)' }}>{t('feed.seatsLeft', { n: r.seatsLeft }).replace(String(r.seatsLeft), '').trim()}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 px-3.5 pb-3">
                  <span className="flex">
                    {r.members.map((m, i) => (
                      <span key={i} style={{ marginLeft: i === 0 ? 0 : -8 }}>
                        <Avatar name={m.displayName} size={30} />
                      </span>
                    ))}
                  </span>
                  <span className="min-w-0 truncate text-xs" style={{ color: 'var(--ink2)' }}>
                    {r.members.map((m) => m.displayName + (m.rating ? ` ${m.rating}` : '')).join(', ')}
                  </span>
                  <span className="ml-auto shrink-0 text-[11px]" style={{ color: 'var(--ink3)' }}>{r.groupName}</span>
                </div>
                <button
                  type="button"
                  disabled={r.seatsLeft === 0}
                  onClick={() => joinRide(r.roomId)}
                  className="block w-full text-[17px] font-bold disabled:opacity-40"
                  style={{ minHeight: 60, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
                >
                  <span className="inline-flex items-center gap-1.5"><Icon name="check" size={18} /> {t('feed.join')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

      </section>

    </div>
  );
}
