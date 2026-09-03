import { NextResponse } from 'next/server';
import { liveVehicles } from '@/lib/realtime';
import { busNetwork } from '@/lib/bus';

export const dynamic = 'force-dynamic';

/** Live bus positions, OFFICIAL, the only realtime feed KV transit has. */
export async function GET() {
  const { vehicles, fetchedAt, errors } = await liveVehicles();
  const net = busNetwork();
  const routeName = new Map(net?.routes.map((r) => [r.routeId, r.shortName]) ?? []);
  return NextResponse.json({
    fetchedAt,
    ageSeconds: fetchedAt ? Math.round((Date.now() - fetchedAt) / 1000) : null,
    errors,
    count: vehicles.length,
    vehicles: vehicles.map((v) => ({
      ...v,
      routeName: v.routeId ? (routeName.get(v.routeId) ?? v.routeId) : null,
      moving: v.speed !== null ? v.speed > 1 : null, // the indicator PULSE removed
    })),
  });
}
