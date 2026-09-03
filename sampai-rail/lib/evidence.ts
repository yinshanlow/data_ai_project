/**
 * The evidence base (build spec §2-§3), structured with citations.
 *
 * Rule §0.1: every figure here comes from the project's verified evidence
 * document; each carries its source. Nothing in this file is computed,
 * computed values live in lib/ridership.ts and are labelled DERIVED.
 * Everything here is OFFICIAL (operator/government/press/academic publication)
 * unless noted.
 */
import type { SourceInfo } from '@/components/Source';

// ---------- §2.1 The central contradiction ----------

export const DISRUPTION_COUNTS = {
  ministerPress: {
    label: 'Transport Minister press statement',
    source: {
      name: 'Transport Minister press statement',
      date: '7 Jan 2026',
    } as SourceInfo,
    years: { '2022': 252, '2023': 118, '2024': 71, '2025': 31 } as Record<string, number>,
  },
  ministerParliament: {
    label: 'Transport Minister written parliamentary reply (Dewan Rakyat)',
    source: {
      name: 'Written parliamentary reply, Dewan Rakyat',
      detail: 'Series excludes KL Monorail',
      date: '14 Jul 2026',
    } as SourceInfo,
    years: { '2022': 177, '2023': 111, '2024': 64, '2025': 28, 'Jan-May 2026': 12 } as Record<string, number>,
  },
  cilisos: {
    label: 'Cilisos, counted from @myrapidkl X posts',
    source: {
      name: 'Cilisos',
      detail: '272 disruption announcements counted from @myrapidkl posts, Nov 2022-Oct 2025',
    } as SourceInfo,
    total: 272,
    period: 'Nov 2022-Oct 2025',
    october2025: 18,
    byLine: [
      { line: 'Kelana Jaya', count: 90, pct: 33 },
      { line: 'Kajang', count: 74 },
      { line: 'Ampang/Sri Petaling', count: 45 },
      { line: 'Putrajaya', count: 33 },
      { line: 'Monorail', count: 30 },
    ],
    byCause: [
      { cause: 'Train component failures', count: 61, pct: 22 },
      { cause: 'Track', count: 60, pct: 22 },
      { cause: 'Signalling', count: 51, pct: 19 },
      { cause: 'Unspecified "technical"', count: 47, pct: 17 },
      { cause: 'Platform screen doors', pctApprox: 8 },
      { cause: 'Power', pctApprox: 8 },
    ],
    resolution: '55% resolved within one hour; 39 cases under 15 minutes',
  },
  definitionalGap:
    'The official metric only counts a train immobile for more than five minutes. Riders experience all 272. This is a definitional gap, not dishonesty.',
  unreconciled:
    'The Monorail exclusion plausibly explains the 2023-25 deltas (+7, +7, +3). It does not explain 2022: 252 vs 177, a 75-incident gap with no published reconciliation.',
};

// ---------- §2.2 The dashboard that stopped ----------

export const DASHBOARD_STALENESS = {
  url: 'https://myrapid.com.my/rapid-rail-performance/',
  label: 'Updated Weekly',
  lastDataDate: '2025-06-01',
  verifiedOn: '2026-08-18',
  pledge:
    'Prasarana publicly pledged in May 2023 to publish ridership, load factor, service reliability, service availability and station facilities weekly, and MKBF monthly.',
  source: {
    name: 'myrapid.com.my/rapid-rail-performance/',
    detail: 'Labelled "Updated Weekly"; most recent data 1 June 2025',
    url: 'https://myrapid.com.my/rapid-rail-performance/',
    date: 'Verified 18 Aug 2026',
  } as SourceInfo,
};

// ---------- §2.3 MKBF ----------

export const MKBF = {
  definition:
    'Mean kilometres before failure, average distance before "failures causing delays exceeding five minutes"; 12-month moving average. The only reliability KPI Malaysia publishes.',
  asOf: 'April 2025 (last published per-line values)',
  source: {
    name: 'Rapid Rail performance dashboard (last per-line publication)',
    detail: 'MKBF, 12-month moving average, April 2025',
    url: 'https://myrapid.com.my/rapid-rail-performance/',
  } as SourceInfo,
  systemWide: {
    valueKm: 930_000,
    asOf: '31 May 2026',
    targetKm: 1_000_000,
    targetBy: 'Q3 2026',
    source: { name: 'System-wide MKBF as reported', date: 'as at 31 May 2026' } as SourceInfo,
    caveat:
      'The system average is flattered by the newest line while the busiest trunk line sits at a quarter of target.',
  },
};

// ---------- §2.4 Scale ----------

export const SCALE = {
  july2026Trips: {
    value: 30_500_000,
    label: 'July 2026 trips across the five core Rapid Rail lines',
    detail: '~366 million/year run-rate',
    source: { name: 'ridership_headline, data.gov.my (monthly aggregate)', date: 'July 2026' } as SourceInfo,
  },
  catchment: {
    value: 9_600_000,
    label: 'Catchment population',
    detail: 'Selangor 7.4m + KL 2.1m + Putrajaya 0.1m',
    source: { name: 'DOSM', date: '31 Jul 2025' } as SourceInfo,
  },
  lrt3Caveat:
    'LRT3 Shah Alam opened 29 June 2026 with free rides until 14 August 2026. July 2026 LRT3 figures are free-trial numbers, not fare-paying demand, excluded from demand modelling.',
};

// ---------- §2.5 Working adults ----------

export const WORKING_ADULTS = {
  computationNote:
    'Weekday vs weekend mean daily trips, 18-31 July 2026, computed live by this app from the downloaded ridership_headline data (DERIVED). The table reproduces the project evidence document to within rounding.',
  monorailControl:
    "Monorail's shallow −14.7% is the control case, it is the leisure/tourist line and behaves differently.",
  surveys: [
    {
      claim: '70.0% employed + 18.2% self-employed = 88.2% working adults; 60.6% aged 25-34; service frequency was the strongest driver of ridership (r=0.495, β=0.436), ahead of convenience and ticket price.',
      source: { name: 'Loo & Li, IJRISS 9(5)', detail: 'n=170', date: '17 Jun 2025' } as SourceInfo,
    },
    {
      claim: '60.8% of KTM Komuter passengers were commuting to work; 41.9% travel daily.',
      source: { name: 'James, Ariff & Yusof, IJRISS', detail: 'n=384', date: '12 Dec 2024' } as SourceInfo,
    },
  ],
};

// ---------- §2.6 The money ----------

export const MONEY = {
  my50: {
    priceRm: 50,
    label: 'My50: RM50 per 30 consecutive days, unlimited',
    detail:
      'Malaysians only; covers Rapid KL LRT/MRT/Monorail/BRT/buses including LRT3. Held unchanged in the 1 January 2026 revision (first since 2009) while tourist passes rose 150%.',
    source: { name: 'My50 pass, Rapid KL, 1 Jan 2026 fare revision' } as SourceInfo,
  },
  subscribers: {
    value: 200_000,
    label: '200,000+ monthly My50 subscribers',
    detail: "103,280 via Touch 'n Go eWallet + 86,094 at counters as at 25 Jan 2026. Up from 98,000 in 2019.",
    source: { name: 'Operator subscriber figures', date: '5 Feb 2026' } as SourceInfo,
  },
  subsidy: {
    trueCostRm: 150,
    govPaysRm: 100,
    perCommuterYearRm: 1200,
    totalYearRm: 300_000_000,
    label: 'True cost RM150/month; the government pays RM100 of every pass, RM1,200/year per commuter, ~RM300 million a year total.',
    source: { name: 'My50 subsidy figures' } as SourceInfo,
  },
  grab: {
    label: "Grab's January 2023 Klang Valley fare restructure",
    detail:
      'Per-minute rate raised from 20 sen to 43 sen; per-km cut from 70 sen to 25 sen, fares now scale with time, so delay itself inflates the fare.',
    perMinuteSen: 43,
    perKmSen: 25,
    workedExample: {
      km: 10,
      minutes: 30,
      fareRm: 18,
      label: "Grab's own worked example: a 10 km / 30 min ride costs RM18.",
    },
    monthlyComparison: {
      returnPerDayRm: 36,
      workingDays: 22,
      monthlyRm: 792,
      multipleOfMy50: 15.8,
      label: 'Return = RM36/day ≈ RM792/month over 22 working days, 15.8× the My50 pass.',
    },
    source: { name: 'Grab Klang Valley fare restructure', date: 'January 2023' } as SourceInfo,
  },
};

// ---------- §2.7 Demand for the information itself ----------

export const INFO_DEMAND = [
  {
    claim:
      'Reliability scored lowest of five service-quality dimensions, mean 2.62/5, among KV commuters, with passengers specifically naming dissatisfaction with delay information.',
    source: { name: 'IJRISS', detail: 'n=384', date: 'Dec 2024' } as SourceInfo,
  },
  {
    claim:
      'Commuters experiencing psychological distress from delays assign greater importance to passenger information systems; accurate real-time information mitigates the negative emotional response to unavoidable delay. Conducted in Malaysia at Serdang KTM station.',
    source: {
      name: 'Rezapour & Ferraro, Frontiers in Psychology',
      detail: 'n=396, 94% response rate. DOI 10.3389/fpsyg.2021.619308',
      date: '16 Jun 2021',
      url: 'https://doi.org/10.3389/fpsyg.2021.619308',
    } as SourceInfo,
  },
  {
    claim:
      'Greater KL public transport "works well enough to use, but fragile enough to be set aside", riders engage conditionally and revert to private vehicles when service breaks.',
    source: { name: 'KRI, Greater Kuala Lumpur Mobilities Phase 1', date: '31 Dec 2025' } as SourceInfo,
  },
  {
    claim:
      '94.9% of respondents wanted upcoming train location visibility (Malaysian student project; prototype only, never deployed).',
    source: { name: 'RT-Train, Ng, Chong & Lai, JATI 3(1), Asia Pacific University', date: '2019' } as SourceInfo,
  },
];

// ---------- §3.1 What exists ----------

export const DATA_SOURCES = [
  {
    name: 'GTFS Static, Rapid Rail KL',
    what: 'Stations, lines, route topology, scheduled headways',
    access: 'Open API, no key',
    url: 'https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl',
    usedHere: 'Downloaded and parsed by this app, all station names, line colours and headways come from it.',
  },
  {
    name: 'ridership_headline',
    what: 'Daily trips per line, 15 fields, 2019-01-01 → present',
    access: 'Open API, no key, CC BY 4.0',
    url: 'https://api.data.gov.my/data-catalogue?id=ridership_headline',
    usedHere: 'Downloaded by this app, powers every ridership figure and the weekday/weekend computation.',
  },
  {
    name: 'ridership_od_rapidrail_daily',
    what: 'Daily station-pair origin-destination, whole network, 2023 → present',
    access: 'Bulk download only, no API (each annual file exceeds Excel row limits; API returns HTTP 413 over ~30MB)',
    url: 'https://storage.data.gov.my/transportation/rail/rapidrail_2026_daily.csv',
    usedHere: 'Streamed to disk for the disruption impact model (AI-3). No time-of-day dimension.',
  },
  {
    name: 'ridership_od_komuter',
    what: 'Hourly station-pair OD (KTM Komuter only)',
    access: 'Bulk download, CC BY 4.0',
    usedHere: 'Not used, this build covers Rapid Rail; noted because it is the only hourly OD source.',
  },
];

export const PUBLISHER_CAVEAT =
  'Publisher caveat: values are "Number of trips, NOT number of unique individuals."';

// ---------- §3.2 What does NOT exist, verified absences ----------

export const VERIFIED_ABSENCES = [
  {
    absence: 'No GTFS-Realtime feed for Klang Valley rail',
    detail:
      'Official documentation states rapid-rail-kl "does not yet have stable realtime feeds"; service alerts and trip updates are "in our pipeline for 2026", still unshipped. Buses have four realtime categories; KTMB has vehicle positions; rail has none.',
    url: 'https://developer.data.gov.my/realtime-api/gtfs-realtime',
  },
  {
    absence: 'No published punctuality or service-availability KPI for KV rail',
    detail: 'MKBF is the only reliability KPI published.',
  },
  {
    absence: 'No public archive or incident log of disruptions',
    detail: 'The only reconstructable series is from @myrapidkl social media posts.',
  },
  {
    absence: 'Official service-update page blocks automated retrieval',
    detail: 'myrapid.com.my/service-update/ returns HTTP 403 to automated retrieval.',
  },
  {
    absence: 'No APAD or MOT complaint statistics',
  },
  {
    absence: 'No official user-satisfaction survey',
  },
  {
    absence: 'No time-of-day dimension in the Rapid Rail OD data',
    detail: 'Date/origin/destination/ridership only, only KTM Komuter OD is hourly. Impact modelling is therefore daily, not peak-hour.',
  },
];

export const CROWDSOURCE_CLAIM =
  'Crowdsourcing is not a feature bolted on top of a live feed here. It is the only possible source of live rail status in Malaysia.';

// ---------- §3.3 Prior art ----------

export const PRIOR_ART = [
  {
    name: 'MyRapid PULSE (official app)',
    finding:
      'Live bus tracker only; the rail map is static. Rated 2.6/5 on both app stores. Its feedback feature is a private complaint box, not a public feed.',
  },
  {
    name: 'Moovit',
    finding: 'Official Rapid KL data partner, but realtime covers buses and KTM Komuter, LRT/MRT are scheduled data.',
  },
  { name: 'Google Maps', finding: 'Realtime Rapid KL buses since 2020; no live rail.' },
  { name: 'Citymapper', finding: 'Does not cover KL at all.' },
  {
    name: 'Community status sites',
    finding:
      "Verified absence: there is no Malaysian equivalent of Singapore's mrtdown.org or mrt.alfredlua.com. No community train-status site for Klang Valley exists.",
  },
  {
    name: 'X/Twitter (@myrapidkl, @askrapidkl)',
    finding:
      'The real incumbent. Cilisos reconstructed a three-year disruption series purely from those posts, the signal exists and is unstructured.',
  },
];

export const COLD_START_WARNING = {
  headline: 'Every pure "users file reports" product died',
  cases: [
    {
      name: 'Pigeon (Google Area 120)',
      finding:
        '"Waze for public transit", launched NYC Sep 2018, expanded to six US cities, shut down 24 June 2020 having reached only "hundreds of thousands of trips a month" with Google\'s distribution behind it.',
    },
    {
      name: 'Transit app',
      finding:
        'Their engineering blog states crowdsourcing worked "because we have the rider density" and prior attempts failed for lack of participation.',
    },
    { name: 'HopStop Live', finding: 'Launched 2013, dead by 2015.' },
    {
      name: 'mrt.alfredlua.com (Singapore)',
      finding: 'The survivor pattern: harvests an existing channel (ingests r/Singapore hourly) rather than asking anyone to file a report.',
    },
  ],
  designConsequence:
    'This app must be useful with zero community reports on day one. The reliability record and evidence layer work from open data alone; the community layer improves the app but is not load-bearing for basic value.',
};

// ---------- Safety gap statistic (§4.6) ----------

export const SAFETY_GAP = {
  claim:
    '36% of Malaysian women feel safe walking alone at night versus 79% of men, a 43-point gap, the largest of the 144 countries surveyed.',
  source: { name: 'Gallup Global Safety Report', date: '2024 data' } as SourceInfo,
};
