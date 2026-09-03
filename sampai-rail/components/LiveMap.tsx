'use client';
/**
 * The live map (v3 §5.3 + §5.5): interactive rail lines from GTFS shapes, plus
 * every bus in the Klang Valley as a live marker from the official
 * vehicle-position feeds. Moving vs stationary is shown explicitly, the
 * indicator PULSE removed ("difficult to tell whether the bus is actually on
 * its way or stopping at a traffic light").
 *
 * Tiles: OpenStreetMap standard raster (key-free; attribution required and
 * rendered). Vehicle markers are DOM divIcons, no image assets.
 */
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useI18n } from '@/lib/i18n';

interface Vehicle {
  id: string;
  routeName: string | null;
  lat: number;
  lon: number;
  speed: number | null;
  bearing: number | null;
  moving: boolean | null;
  feeder: boolean;
  timestamp: number;
}
interface ShapeLine {
  lineId: string;
  color: string;
  paths: [number, number][][];
  stations: { id: string; name: string; lat: number; lon: number }[];
}

export function LiveMap({ height = 420 }: { height?: number }) {
  const { t } = useI18n();
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const vehLayerRef = useRef<L.LayerGroup | null>(null);
  const [meta, setMeta] = useState<{ count: number; ageSeconds: number | null; errors: { feed: string; error: string }[] } | null>(null);

  useEffect(() => {
    if (!divRef.current || mapRef.current) return;
    const map = L.map(divRef.current, { center: [3.14, 101.69], zoom: 12, zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    mapRef.current = map;
    vehLayerRef.current = L.layerGroup().addTo(map);

    // Rail lines + stations (OFFICIAL, GTFS shapes)
    fetch('/api/shapes')
      .then((r) => r.json())
      .then((d: { available: boolean; lines: ShapeLine[] }) => {
        if (!d.available || !mapRef.current) return;
        for (const line of d.lines) {
          for (const path of line.paths) {
            L.polyline(path, { color: `#${line.color}`, weight: 4, opacity: 0.85 }).addTo(mapRef.current!);
          }
          for (const s of line.stations) {
            L.circleMarker([s.lat, s.lon], {
              radius: 4, color: `#${line.color}`, fillColor: '#fff', fillOpacity: 1, weight: 2,
            })
              .bindPopup(`<b>${s.name}</b><br/><a href="/station/${s.id}">Station details</a>`)
              .addTo(mapRef.current!);
          }
        }
      })
      .catch(() => {});

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Live vehicles, poll every 30 s (server caches upstream at 45 s/feed).
  useEffect(() => {
    let stop = false;
    const tick = () =>
      fetch('/api/vehicles')
        .then((r) => r.json())
        .then((d) => {
          if (stop || !vehLayerRef.current) return;
          setMeta({ count: d.count, ageSeconds: d.ageSeconds, errors: d.errors });
          vehLayerRef.current.clearLayers();
          for (const v of d.vehicles as Vehicle[]) {
            const cls = v.moving ? 'veh-moving' : 'veh-stopped';
            const shape = v.feeder ? 'border-radius:3px' : 'border-radius:50%';
            const icon = L.divIcon({
              className: '',
              html: `<div class="${cls}" style="width:12px;height:12px;${shape};border:2px solid #fff;box-shadow:0 0 3px rgba(0,0,0,.5)"></div>`,
              iconSize: [12, 12],
            });
            L.marker([v.lat, v.lon], { icon })
              .bindPopup(
                `<b>${v.feeder ? 'MRT feeder ' : 'Bus '}${v.routeName ?? '?'}</b><br/>` +
                  `${v.moving ? `${t('map.moving')} (${Math.round((v.speed ?? 0) * 3.6)} km/h)` : t('map.stationary')}<br/>` +
                  `<span style="color:#888">${t('map.official')}</span>`,
              )
              .addTo(vehLayerRef.current!);
          }
        })
        .catch(() => {});
    tick();
    const id = setInterval(tick, 30_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [t]);

  return (
    <div>
      <style>{`.veh-moving{background:#059669}.veh-stopped{background:#9ca3af}`}</style>
      <div ref={divRef} style={{ height }} className="w-full rounded-xl border border-zinc-200" role="application" aria-label={t('map.aria')} />
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
        <span><span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600 align-middle" /> {t('map.moving')}</span>
        <span><span className="inline-block h-2.5 w-2.5 rounded-full bg-gray-400 align-middle" /> {t('map.stationary')}</span>
        <span><span className="inline-block h-2.5 w-2.5 rounded-[3px] bg-emerald-600 align-middle" /> {t('map.feeder')}</span>
        {meta && (
          <span>
            {meta.count > 0
              ? t('map.count', { n: meta.count, s: meta.ageSeconds ?? '?' })
              : meta.errors.length
                ? `${t('data.unknown')}, ${meta.errors[0].error}`
                : t('common.loading')}
          </span>
        )}
      </p>
    </div>
  );
}
