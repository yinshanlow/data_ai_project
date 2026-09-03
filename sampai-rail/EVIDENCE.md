# EVIDENCE

Every load-bearing claim in the product, with its source. The same material renders in-app on
the **Why** screen. Verified as of the build prompt (18 Aug 2026).

## The central contradiction — three counts of the same thing

| Source | 2022 | 2023 | 2024 | 2025 | Jan–May 2026 |
|---|---|---|---|---|---|
| Transport Minister press statement, 7 Jan 2026 | 252 | 118 | 71 | **31** | — |
| Transport Minister written parliamentary reply, Dewan Rakyat, 14 Jul 2026 | 177 | 111 | 64 | **28** | 12 |
| Cilisos, counted from @myrapidkl's own X posts | 272 disruption announcements, Nov 2022 – Oct 2025 | | | | |

- The parliamentary series excludes KL Monorail, plausibly explaining the 2023–25 deltas
  (+7, +7, +3). **It does not explain 2022: 252 vs 177 — a 75-incident gap with no published
  reconciliation.**
- Cilisos counted **18 disruptions in October 2025 alone**, versus 31 officially for the year.
- Why the counts differ: the official metric counts only trains **immobile >5 minutes**.
  Riders experience all 272. A definitional gap, not dishonesty — framed exactly that way in-app.

**Cilisos breakdown (272):** Kelana Jaya 90 (33%) · Kajang 74 · Ampang/Sri Petaling 45 ·
Putrajaya 33 · Monorail 30. By cause: train component 61 (22%) · track 60 (22%) · signalling 51
(19%) · unspecified 47 (17%) · platform screen doors ~8% · power ~8%. Resolution: 55% within
one hour; 39 cases under 15 minutes. (This taxonomy is AI-2's cause vocabulary.)

## The dashboard that stopped

`https://myrapid.com.my/rapid-rail-performance/` is labelled **"Updated Weekly"**; its most
recent data is **1 June 2025** (verified 18 Aug 2026). Prasarana pledged in May 2023 to publish
ridership, load factor, reliability, availability and station facilities weekly, MKBF monthly.
The app computes the staleness live from today's date.

## MKBF — the only reliability KPI Malaysia publishes

12-month moving average of km between failures causing delays >5 minutes. Last per-line values
(April 2025): MRT Putrajaya 1,354,270 km (135% of target) · LRT Ampang/Sri Petaling 665,351
(67%) · MRT Kajang 247,104 (25%) · **LRT Kelana Jaya 244,607 (24%)** · KL Monorail 93,166 (62%
of its 150k target). System-wide 930,000 km as at 31 May 2026 vs a 1,000,000 target for Q3 2026
— an average flattered by the newest line while the busiest trunk sits at a quarter of target.

## Scale and who rides

Friday 31 Jul 2026 (`ridership_headline`): MRT Kajang 316,544 · LRT KJ 302,283 · Ampang/SP
233,242 · Putrajaya 191,033 · LRT3 67,915 (free-ride period — excluded from demand analysis) ·
Monorail 65,335 · Komuter 25,518. **Total 1,201,870 trips/day**; July 2026: 30.5M trips.
Catchment ≈ 9.6M people (DOSM, 31 Jul 2025). Publisher caveat shown in-app: trips, not unique
individuals.

Weekday vs weekend means (18–31 Jul 2026, recomputed live by the app from the raw API):
KJ −46.7% · Putrajaya −44.7% · Ampang −36.2% · Kajang −33.2% · Monorail −14.7% (the
leisure-line control) · all-lines −38.8%. Corroboration: 88.2% of surveyed KV riders are
working adults, 60.6% aged 25–34; frequency beats price as a ridership driver (r=0.495,
β=0.436) — Loo & Li, IJRISS 9(5), 17 Jun 2025, n=170. 60.8% of Komuter passengers commute to
work; 41.9% travel daily — James, Ariff & Yusof, IJRISS, 12 Dec 2024, n=384.

## The money

My50: RM50/30 days unlimited; 200,000+ subscribers (5 Feb 2026); true cost RM150 — the
government pays RM100/pass, ~RM300M/yr. Grab's Jan 2023 KV restructure: 43 sen/min + 25 sen/km
— **fares scale with time, so delay inflates them**. Grab's own example: 10 km / 30 min =
**RM18** → RM792/month over 22 working days ≈ **15.8× the pass**. Split four ways: RM4.50.

## Demand for the information itself

- Reliability scored **2.62/5** — lowest of five service dimensions; dissatisfaction named
  *delay information* specifically (IJRISS, Dec 2024, n=384).
- Rezapour & Ferraro, *Frontiers in Psychology*, 16 Jun 2021 (DOI 10.3389/fpsyg.2021.619308),
  Serdang KTM station, n=396: distressed commuters value passenger information systems more;
  accurate real-time information mitigates the emotional cost of unavoidable delay.
- KRI, *Greater Kuala Lumpur Mobilities Phase 1*, 31 Dec 2025: KV transit "works well enough to
  use, but fragile enough to be set aside".
- RT-Train (JATI 3(1), 2019): 94.9% of surveyed Malaysian respondents wanted live train
  visibility. Prototype only, never deployed.

## What we could NOT find — verified absences (findings, not gaps)

- **No GTFS-Realtime for KV rail** — official docs: `rapid-rail-kl` "does not yet have stable
  realtime feeds"; alerts "in our pipeline for 2026". Buses have four realtime categories;
  KTMB has vehicle positions; rail has none. **Hence: crowdsourcing is the only possible live
  source, and this app's design follows from that fact.**
- No published punctuality/availability KPI beyond MKBF; no public incident archive;
  `myrapid.com.my/service-update/` returns 403 to automated retrieval; no APAD/MOT complaint
  statistics; no official satisfaction survey; no time-of-day dimension in rail OD data.
- No Malaysian equivalent of Singapore's mrtdown.org exists; the de-facto incumbent is
  @myrapidkl on X — structured enough for Cilisos to reconstruct three years of disruptions,
  unstructured for everyone else.

## Prior art and the cold-start warning

MyRapid PULSE (2.6★, static rail map) · Moovit (bus/Komuter realtime only) · Google Maps (bus
realtime only) · Citymapper (no KL). **Pigeon** (Google Area 120, "Waze for transit") died
24 Jun 2020 with Google's distribution behind it; HopStop Live (2013) died by 2015; Transit
app's own engineering blog credits their crowdsourcing success to *already having rider
density*. Survivors harvest existing channels (mrt.alfredlua.com ingests r/Singapore). Design
consequence, implemented here: the app is useful with zero community reports — the Record and
Why layers run on open data alone.
