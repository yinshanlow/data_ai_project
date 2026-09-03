'use client';
/**
 * /carpool/crew, people you have carpooled with before. One tap re-invites the
 * whole crew into a fresh ride.
 */
import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useI18n } from '@/lib/i18n';
import { getDeviceId } from '@/lib/device';
import { SubHeader, LegalFootnote, useCarpoolGate, GateChecklist, gateComplete } from '@/components/carpoolShared';

interface Crew {
  id: string;
  name: string;
  destArea: string | null;
  seeded: boolean;
  members: { userId: string; displayName: string; avatar: string | null; rating: number | null; completedRooms: number; seeded: boolean }[];
}

function CrewInner() {
  const { t } = useI18n();
  const router = useRouter();
  const gate = useCarpoolGate();
  const [crews, setCrews] = useState<Crew[] | null>(null);

  useEffect(() => {
    fetch(`/api/carpool/crews?device=${encodeURIComponent(getDeviceId())}`)
      .then((r) => r.json())
      .then((d) => setCrews(d.crews))
      .catch(() => {});
  }, []);

  if (gate && !gateComplete(gate)) {
    return (
      <div className="space-y-4">
        <SubHeader titleKey="carpool.mode.crew" descKey="carpool.modeDesc.crew" />
        <GateChecklist gate={gate} />
        <LegalFootnote />
      </div>
    );
  }

    return (
      <div className="space-y-4">
        <SubHeader titleKey="carpool.mode.crew" descKey="carpool.modeDesc.crew" />
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-extrabold">{t('carpool.crew.title')}</h2>
          {crews === null ? (
            <p className="mt-2 text-sm text-zinc-500">{t('common.loading')}</p>
          ) : crews.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">{t('carpool.crew.none')}</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {crews.map((c) => (
                <li key={c.id} className="rounded-lg border border-zinc-300 p-2.5">
                  <p className="text-sm font-bold">{c.name} {c.seeded && <Badge p="SEEDED" />}</p>
                  <p className="mt-0.5 text-sm">
                    {c.members.map((m) => `${m.avatar ?? ''} ${m.displayName}${m.rating ? ` ${m.rating}★` : ''}`).join(' · ')}
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/carpool/crews', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ deviceId: getDeviceId(), crewId: c.id }),
                      });
                      const d = await res.json();
                      if (d.roomId) router.push(`/carpool/room/${d.roomId}`);
                    }}
                    className="mt-1.5 min-h-[44px] w-full rounded-lg bg-zinc-900 text-sm font-extrabold text-white"
                  >
                    🚗 {t('carpool.crew.ride')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <LegalFootnote />
      </div>
    );
}

export default function CrewPage() {
  return <Suspense><CrewInner /></Suspense>;
}
