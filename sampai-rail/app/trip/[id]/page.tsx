'use client';
/**
 * "Share my trip" (§7.7): a read-only view for someone the rider trusts.
 * Shows the room's members (display names only), meeting point and departure,
 * enough to know where they are and who with; nothing else.
 */
import { useEffect, useState, use } from 'react';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/icons';

interface TripRoom {
  status: string;
  originStationName: string;
  destArea: string;
  meetingPoint: string;
  departMode: string | null;
  departAt: number | null;
  occupancy: number;
  seeded: boolean;
  members: { displayName: string; avatar: string | null; seeded: boolean }[];
}

export default function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [room, setRoom] = useState<TripRoom | null>(null);
  useEffect(() => {
    fetch(`/api/carpool/room/${id}`)
      .then((r) => r.json())
      .then(setRoom)
      .catch(() => {});
    const t = setInterval(() => {
      fetch(`/api/carpool/room/${id}`).then((r) => r.json()).then(setRoom).catch(() => {});
    }, 15_000);
    return () => clearInterval(t);
  }, [id]);

  if (!room) return <p className="text-sm text-zinc-500">Loading…</p>;
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="text-base font-extrabold">Shared trip {room.seeded && <Badge p="SEEDED" />}</h2>
        <p className="mt-1 text-sm text-zinc-700">
          {room.originStationName} → {room.destArea} · status: <strong>{room.status}</strong>
        </p>
        {room.departAt && (
          <p className="text-sm text-zinc-700">
            Departure: {new Date(room.departAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
        <p className="mt-2 flex items-start gap-1.5 text-xs" style={{ color: 'var(--ink3)' }}><Icon name="pin" size={13} /> {room.meetingPoint}</p>
        <p className="mt-2 text-sm">
          Riding with: {room.members.map((m) => m.displayName).join(', ')} ({room.occupancy} aboard)
        </p>
      </section>
      <p className="text-xs text-zinc-500">
        This page was shared by a LetMeMove user so someone they trust knows their trip. It shows display
        names and the public meeting point only.
      </p>
    </div>
  );
}
