'use client';
/**
 * Carpool, one screen (product-owner direction):
 *   1. YOUR CREW first, but only the people who are actually online right now,
 *      because inviting someone who is not holding their phone is what leaves
 *      three people waiting for a fourth.
 *   2. Rides already forming in your groups, one tap to join.
 *   3. AI matching with everyone else going your way.
 * Daily commute setup lives under Plan; Groups management is a link at the end.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { useCarpoolGate, SurgeStrip, LegalFootnote } from '@/components/carpoolShared';
import { FeedSection } from '@/components/FeedSection';
import { Icon, Avatar } from '@/components/icons';

interface CrewMember {
  userId: string;
  displayName: string;
  avatar: string | null;
  rating: number | null;
  completedRooms: number;
  online: boolean;
  seeded: boolean;
}
interface Crew {
  crewId: string;
  name: string;
  destArea: string | null;
  lineId: string | null;
  seeded: boolean;
  members: CrewMember[];
  onlineCount: number;
}

export default function CarpoolPage() {
  const { t } = useI18n();
  const router = useRouter();
  const gate = useCarpoolGate(20_000);
  const [lines, setLines] = useState<{ id: string; shortName: string; color: string | null }[]>([]);
  const [crews, setCrews] = useState<Crew[] | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const loadCrews = useCallback(() => {
    fetch(`/api/carpool/crews?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then((d) => setCrews(d.crews))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/lines').then((r) => r.json()).then((d) => d.available && setLines(d.lines)).catch(() => {});
    loadCrews();
    const id = setInterval(loadCrews, 30_000); // presence goes stale after 5 min
    return () => clearInterval(id);
  }, [loadCrews]);
  useEffect(() => {
    if (gate?.myRoomId) router.replace(`/carpool/room/${gate.myRoomId}`);
  }, [gate?.myRoomId, router]);

  const invite = async (crew: Crew) => {
    setNote(null);
    const res = await fetch('/api/carpool/crews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), crewId: crew.crewId }),
    });
    const d = await res.json();
    if (d.ok && d.roomId) router.push(`/carpool/room/${d.roomId}`);
    else setNote(d.error ?? 'error');
  };

  return (
    <div className="space-y-4">
      <SurgeStrip gate={gate} lineName={gate?.disruptedLines[0] ? lines.find((l) => l.id === gate.disruptedLines[0])?.shortName : null} />
      {note && <p className="rounded-lg p-2 text-sm" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>{note}</p>}

      {/* 1. YOUR CREW: a tinted panel with an emerald edge and avatar-led rows.
             Visually a different KIND of thing from the open-ride list below,
             not just a different heading. */}
      {crews && crews.length > 0 && (
        <section
          className="overflow-hidden rounded-xl"
          style={{ background: 'var(--sunk)', borderLeft: '4px solid var(--ok)' }}
        >
          <div className="px-4 pt-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase" style={{ letterSpacing: '.14em', color: 'var(--ok)' }}>
              <Icon name="crew" size={12} /> {t('carpool.eyebrow.crew')}
            </p>
            <h2 className="mt-0.5 text-lg font-bold" style={{ color: 'var(--ink)' }}>{t('carpool.crew.title')}</h2>
          </div>
          <div className="space-y-3 p-4 pt-2.5">
            {crews.map((c) => (
              <div key={c.crewId}>
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {c.name} {c.seeded && <Badge p="SEEDED" />}
                  <span className="text-xs font-normal" style={{ color: 'var(--ink3)' }}>
                    {t('carpool.crew.sub', { n: c.onlineCount, total: c.members.length })}
                  </span>
                </p>
                <ul className="mt-2 space-y-1.5">
                  {c.members.map((m) => (
                    <li
                      key={m.userId}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm"
                      style={{ background: 'var(--raised)', opacity: m.online ? 1 : 0.6 }}
                    >
                      <Avatar name={m.displayName} size={28} />
                      <span className="min-w-0 flex-1 truncate" style={{ color: 'var(--ink)' }}>
                        {m.displayName}
                        {m.rating && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5" style={{ color: 'var(--ink3)' }}>
                            <Icon name="star" size={11} /> {m.rating}
                          </span>
                        )}
                      </span>
                      <span
                        className="flex shrink-0 items-center gap-1 text-[11px] font-semibold"
                        style={{ color: m.online ? 'var(--ok)' : 'var(--ink3)' }}
                      >
                        <span
                          aria-hidden
                          style={{ width: 7, height: 7, borderRadius: '50%', background: m.online ? 'var(--ok)' : 'var(--ink3)' }}
                        />
                        {m.online ? t('crew.online') : t('crew.offline')}
                      </span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={c.onlineCount === 0}
                  onClick={() => invite(c)}
                  className="mt-2.5 w-full rounded-lg text-sm font-extrabold disabled:opacity-40"
                  style={{ minHeight: 48, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
                >
                  {c.onlineCount > 0 ? t('crew.invite', { n: c.onlineCount }) : t('crew.noneOnline')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Rides forming in your groups, and 3. the AI matcher entry */}
      {gate?.me ? (
        <FeedSection lines={lines} />
      ) : (
        <section className="rounded-xl border p-4 text-sm" style={{ borderColor: 'var(--rule)', background: 'var(--raised)', color: 'var(--ink2)' }}>
          {t('carpool.front.anon')}{' '}
          <Link href="/profile" className="font-bold underline" style={{ color: 'var(--clay-ink)' }}>
            <span className="inline-flex items-center gap-1">{t('carpool.gate.go')} <Icon name="chevronRight" size={13} /></span>
          </Link>
        </section>
      )}

      {/* One way to start: the app decides who gets asked, not the user. */}
      <Link
        href="/carpool/now"
        className="flex flex-col items-center justify-center rounded-xl text-[17px] font-bold"
        style={{ minHeight: 68, background: 'var(--btn-go)', color: 'var(--btn-go-ink)' }}
      >
        <span className="inline-flex items-center gap-2"><Icon name="fast" size={18} /> {t('carpool.start')}</span>
        <span className="text-[11px] font-medium opacity-80">{t('carpool.start.desc')}</span>
      </Link>

      <Link
        href="/carpool/groups"
        className="flex items-center justify-between rounded-xl border px-4 text-sm font-semibold"
        style={{ minHeight: 52, borderColor: 'var(--rule)', background: 'var(--raised)', color: 'var(--ink2)' }}
      >
        <span className="inline-flex items-center gap-2"><Icon name="neighbourhood" size={16} /> {t('groups.title')}</span>
        <span aria-hidden>›</span>
      </Link>

      <LegalFootnote />
    </div>
  );
}
