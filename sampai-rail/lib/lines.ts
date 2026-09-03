/**
 * Canonical registry of Klang Valley rail lines.
 *
 * Topology (stations, colours, headways) comes from the real GTFS Static feed
 * (see scripts/fetch-data.ts), never hardcoded here. This registry only maps
 * between the identifiers used by different official sources:
 *  - GTFS route_id            (Prasarana GTFS Static)
 *  - ridership_headline field (data.gov.my data catalogue)
 *  - MKBF figures             (last published per-line values, April 2025)
 *  - Cilisos disruption count (Nov 2022-Oct 2025, counted from @myrapidkl posts)
 *
 * Notes:
 *  - LRT Ampang & Sri Petaling are two GTFS routes (AG, PH) but every official
 *    statistical source reports them as one unit ("rail_lrt_ampang", one MKBF
 *    row, one Cilisos bucket), so they are one line here with two GTFS routes.
 *  - KTM Komuter is not in the Prasarana GTFS feed (it is KTMB's network), so
 *    it has no topology here; it appears in ridership-derived views only.
 *  - BRT Sunway is in the GTFS feed but is a bus service, excluded (§8: rail only).
 */

export interface LineDef {
  id: string;
  gtfsRouteIds: string[];
  ridershipField: string | null;
  nameEn: string;
  shortName: string;
  /** Last published per-line MKBF, April 2025, OFFICIAL (build spec §2.3). */
  mkbf?: { valueKm: number; targetKm: number; asOf: string };
  /** Cilisos count of @myrapidkl disruption announcements, Nov 2022-Oct 2025. */
  cilisosDisruptions?: number;
  caveats?: string[];
}

export const LINES: LineDef[] = [
  {
    id: 'kelana-jaya',
    gtfsRouteIds: ['KJ'],
    ridershipField: 'rail_lrt_kj',
    nameEn: 'LRT Kelana Jaya Line',
    shortName: 'KJL',
    mkbf: { valueKm: 244_607, targetKm: 1_000_000, asOf: '2025-04' },
    cilisosDisruptions: 90,
  },
  {
    id: 'kajang',
    gtfsRouteIds: ['KGL'],
    ridershipField: 'rail_mrt_kajang',
    nameEn: 'MRT Kajang Line',
    shortName: 'KGL',
    mkbf: { valueKm: 247_104, targetKm: 1_000_000, asOf: '2025-04' },
    cilisosDisruptions: 74,
  },
  {
    id: 'ampang-sri-petaling',
    gtfsRouteIds: ['AG', 'PH'],
    ridershipField: 'rail_lrt_ampang',
    nameEn: 'LRT Ampang / Sri Petaling Lines',
    shortName: 'AGL/SPL',
    mkbf: { valueKm: 665_351, targetKm: 1_000_000, asOf: '2025-04' },
    cilisosDisruptions: 45,
    caveats: ['Two GTFS routes reported as one unit by every official statistical source.'],
  },
  {
    id: 'putrajaya',
    gtfsRouteIds: ['PYL'],
    ridershipField: 'rail_mrt_pjy',
    nameEn: 'MRT Putrajaya Line',
    shortName: 'PYL',
    mkbf: { valueKm: 1_354_270, targetKm: 1_000_000, asOf: '2025-04' },
    cilisosDisruptions: 33,
  },
  {
    id: 'monorail',
    gtfsRouteIds: ['MR'],
    ridershipField: 'rail_monorail',
    nameEn: 'KL Monorail Line',
    shortName: 'MRL',
    mkbf: { valueKm: 93_166, targetKm: 150_000, asOf: '2025-04' },
    cilisosDisruptions: 30,
  },
  {
    id: 'shah-alam',
    gtfsRouteIds: ['SA'],
    ridershipField: 'rail_lrt_shah_alam',
    nameEn: 'LRT Shah Alam Line (LRT3)',
    shortName: 'SAL',
    caveats: [
      'Opened 29 June 2026 with free rides until 14 August 2026, July 2026 figures are free-trial numbers, not fare-paying demand. Excluded from demand modelling.',
      'No published MKBF, the line opened after the last per-line MKBF publication (April 2025).',
    ],
  },
  {
    id: 'komuter',
    gtfsRouteIds: [],
    ridershipField: 'rail_komuter',
    nameEn: 'KTM Komuter (Klang Valley)',
    shortName: 'KTM',
    caveats: [
      'Operated by KTMB, not Prasarana, not in the Rapid Rail GTFS feed, so no station topology or scheduled headway is available from this source.',
      'No published MKBF, the MKBF KPI covers Rapid Rail lines only.',
    ],
  },
];

export function lineById(id: string): LineDef | undefined {
  return LINES.find((l) => l.id === id);
}

export function lineByGtfsRoute(routeId: string): LineDef | undefined {
  return LINES.find((l) => l.gtfsRouteIds.includes(routeId));
}

/** Lines with GTFS topology (i.e. lines the report/status flows can operate on). */
export const GTFS_LINES = LINES.filter((l) => l.gtfsRouteIds.length > 0);
