/**
 * Live vehicle positions (v3 §5.3), the ONLY official realtime data that
 * exists for Klang Valley public transport (buses; trains have none).
 *
 * Feeds (GTFS-Realtime protobuf, no key, updated ~every 30 s):
 *   rapid-bus-kl       , Rapid KL buses incl. BRT Sunway
 *   rapid-bus-mrtfeeder, MRT feeder buses (first-class: they are the real
 *                         alternative when a train line dies)
 *
 * data.gov.my allows 4 requests/minute ACROSS ALL endpoints, so the app never
 * calls the feed per user: this module is a server-side cache with a minimum
 * 45 s interval per feed (2 feeds ⇒ ≤2.7 req/min worst case), and every
 * response carries fetchedAt so the UI can show data age honestly.
 */
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const FEEDS = {
  bus: 'https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana?category=rapid-bus-kl',
  feeder: 'https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana?category=rapid-bus-mrtfeeder',
} as const;

const MIN_INTERVAL_MS = 45_000;
const BACKOFF_MS = 5 * 60_000; // after a 429, stand down well clear of the limit

export interface Vehicle {
  id: string;
  routeId: string | null;
  tripId: string | null;
  lat: number;
  lon: number;
  /** m/s from the feed; 'moving' if > 1 m/s, the indicator PULSE removed */
  speed: number | null;
  bearing: number | null;
  timestamp: number; // unix seconds from the vehicle itself
  feeder: boolean;
}

interface FeedState {
  vehicles: Vehicle[];
  fetchedAt: number | null;
  error: string | null;
  nextAllowedAt: number;
}

const g = globalThis as unknown as { __sampaiRt?: Record<keyof typeof FEEDS, FeedState> };

function state(): Record<keyof typeof FEEDS, FeedState> {
  if (!g.__sampaiRt) {
    g.__sampaiRt = {
      bus: { vehicles: [], fetchedAt: null, error: null, nextAllowedAt: 0 },
      feeder: { vehicles: [], fetchedAt: null, error: null, nextAllowedAt: 0 },
    };
  }
  return g.__sampaiRt;
}

async function refresh(key: keyof typeof FEEDS, now: number): Promise<void> {
  const st = state()[key];
  if (now < st.nextAllowedAt) return; // respect the rate budget
  st.nextAllowedAt = now + MIN_INTERVAL_MS;
  try {
    const res = await fetch(FEEDS[key], { redirect: 'follow' });
    if (res.status === 429) {
      st.error = 'rate limited by data.gov.my (HTTP 429), backing off 5 minutes';
      st.nextAllowedAt = now + BACKOFF_MS;
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    const feed = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(buf);
    st.vehicles = feed.entity
      .filter((e) => e.vehicle?.position)
      .map((e) => ({
        id: e.id,
        routeId: e.vehicle!.trip?.routeId ?? null,
        tripId: e.vehicle!.trip?.tripId ?? null,
        lat: e.vehicle!.position!.latitude,
        lon: e.vehicle!.position!.longitude,
        speed: e.vehicle!.position!.speed ?? null,
        bearing: e.vehicle!.position!.bearing ?? null,
        timestamp: Number(e.vehicle!.timestamp ?? 0),
        feeder: key === 'feeder',
      }));
    st.fetchedAt = now;
    st.error = null;
  } catch (err) {
    st.error = (err as Error).message;
  }
}

export async function liveVehicles(): Promise<{
  vehicles: Vehicle[];
  fetchedAt: number | null;
  errors: { feed: string; error: string }[];
}> {
  const now = Date.now();
  await Promise.all([refresh('bus', now), refresh('feeder', now)]);
  const st = state();
  const errors: { feed: string; error: string }[] = [];
  if (st.bus.error) errors.push({ feed: 'rapid-bus-kl', error: st.bus.error });
  if (st.feeder.error) errors.push({ feed: 'rapid-bus-mrtfeeder', error: st.feeder.error });
  return {
    vehicles: [...st.bus.vehicles, ...st.feeder.vehicles],
    fetchedAt: Math.max(st.bus.fetchedAt ?? 0, st.feeder.fetchedAt ?? 0) || null,
    errors,
  };
}
