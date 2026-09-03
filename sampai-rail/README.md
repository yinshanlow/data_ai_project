# Sampai

**Get to the office on time.** A Klang Valley public transport app for working adults, built
around two things:

1. **Carpool — the main feature, always on.** Rides live inside **groups** you belong to
   (campus, employer, neighbourhood, line regulars, events — the trust mechanic borrowed from
   Flyte, credited in DECISIONS.md): a feed of rides forming with one-tap join, a **Regular**
   mode that matches recurring commutes into stable crews ahead of time, a **Right now** mode
   for the stranded, and a **disruption surge** that connects the two the moment a line dies.
   Sampai never books rides or touches money — riders split a licensed Grab (LEGAL.md).
2. **Everything needed to ride the network** — a multimodal journey planner, live bus tracking
   (the only official realtime data KV transit has, moving/stationary shown), timetables and
   first/last train (the things MyRapid PULSE deleted), an interactive rail map, community
   rail status (the only possible live rail source — no official feed exists), and an honest
   reliability record set against the operator's published figures.

Built as a research prototype. Every number in the UI carries a provenance badge:

| Badge | Meaning |
|---|---|
| `OFFICIAL` | From an operator or government source (cited) |
| `COMMUNITY` | From commuter reports (live but unverified) |
| `DERIVED` | Computed by this app from open data — the arithmetic is disclosed in-app |
| `SEEDED` | Demo data for this prototype, clearly flagged in the DB and UI |

## Run it

```bash
npm install
npm run dev
```

That's it — no API keys, no Docker, no cloud account. First `npm install` triggers
`predev`/`fetch:data`, which downloads the real GTFS Static feed and real daily ridership from
data.gov.my (~2 MB total, respecting the 4-requests/minute API limit by fetching server-side
once and caching in `data/cache/`). On first launch the app seeds a demo scenario modelled on
the real 24 February 2026 Kelana Jaya incident.

Optional extras:

```bash
npm run replay    # replay the demo scenario LIVE through the API (~2.5 min) —
                  # watch Kelana Jaya escalate Normal → Reports coming in → Confirmed,
                  # driven by the real clustering engine, and the push poll fire
npm run fetch:od  # download + aggregate the 183 MB station-pair OD dataset (powers AI-3;
                  # until run, impact panels honestly say Unknown and why)
npm run seed      # re-create the demo scenario
npm run seed:clear# remove ALL seeded rows and measure from zero
```

If a data download fails the app says so in the UI and renders `Unknown` — it never silently
falls back to fake data.

## What's real vs seeded

**Real, always:** station names, line colours and topology (GTFS Static, Prasarana),
daily ridership 2019→present (`ridership_headline`, CC BY 4.0), the weekday/weekend computation,
MKBF and official disruption counts (cited in-app), the OD aggregate if fetched.

**Seeded, flagged:** ~20 demo reports (EN/BM/Manglish), one late official notice, 12 demo user
profiles, 4 demo carpool rooms, demo seekers. Seeded users auto-accept compatible carpool
matches so the flow is demoable solo — labelled in the UI.

**Community:** anything you report yourself.

## The screens

**Carpool** (group feed front door · Right now · Regular · My crew) · **Plan** (multimodal
journey planner) · **Now** (status board + live bus map) · **Report** (15-second yes/no, no
account) · **Line** / **Station** (timetables, first/last train, reliability, impact) ·
**Profile** (tiered identity, rich profile, consents, data rights) · **Record** (our
measurement vs their publications) · **Why** (the evidence and verified absences).

## The four AI components

| | Method | Baseline it must beat | Where shown |
|---|---|---|---|
| AI-1 | DBSCAN over station-topology × time; NO-reports count against; reliability-weighted | 3+ reports/10 min at one station | Line screen, side by side |
| AI-2 | Free-text triage (BM/EN/Manglish), swappable LLM provider with deterministic offline fallback | the offline keyword matcher IS the no-key path | Line screen, provider labelled |
| AI-3 | GTFS network graph + real OD demand → affected trips, no-alternative pairs, stranding score | — (descriptive model; limits stated) | Line + Record screens |
| AI-4 | Constrained matching: hard filters, soft ranking, waiting-time urgency. **Optimisation, not ML** | greedy FCFS exact-destination match | Carpool deck, baseline pick shown |

## Docs

[DECISIONS.md](DECISIONS.md) · [LEGAL.md](LEGAL.md) · [PRIVACY.md](PRIVACY.md) ·
[LIMITATIONS.md](LIMITATIONS.md) · [EVIDENCE.md](EVIDENCE.md)
