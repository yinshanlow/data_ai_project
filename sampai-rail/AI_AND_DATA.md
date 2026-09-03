# AI and data science in LetMeMove

What actually runs in this codebase, where it lives, and what it is honestly not.
Every component below is implemented and exercised by the demo; none is aspirational.

---

## 1. The four AI components

Each has a documented method, a dumb baseline it must beat, and its limitations
stated in the UI itself.

### AI-1 · Disruption detection from scattered reports
**File:** `lib/ai/cluster.ts` (164 lines) · baseline `lib/ai/baseline.ts` · engine `lib/status.ts`

**Problem.** No realtime rail feed exists in Malaysia, so line status can only come from
commuters. Individual reports are noisy: one stuck person is not a broken line.

**Method.** DBSCAN density clustering over a **station-position x time plane**.
The distance metric is not geographic: it is BFS hop distance along the line's real
topology (built from GTFS `stop_times` sequences) combined with elapsed minutes, at
6 minutes per hop, eps 2.5, minPts 3. Two stations 500 m apart on different lines are
correctly *not* neighbours.

**Why not a library.** `@turf/clusters-dbscan` clusters lat/lon with haversine distance.
The correct metric here is topological, so the ~40-line implementation owns the distance
function, which is the entire modelling decision.

**Negative evidence.** NO reports ("my train is fine") inside the cluster's segment and
time window are counted as contradicting evidence and reduce confidence. Most crowdsourced
systems discard them.

**Confidence score.** A readable, displayed formula: reliability-weighted cluster size,
plus independent corroboration (distinct stations, distinct devices), scaled down by the
share of contradicting reports.

**Baseline it beats.** A fixed threshold: "3+ reports in 10 minutes at one station."
On the seeded incident the engine reports *Confirmed, 15 reports from 5 stations between
Taman Bahagia and Universiti in 20 minutes, 2 contradicting reports* while the baseline
stays at "normal" because no single station ever reaches 3 in 10 minutes. Both outputs are
rendered side by side in the UI.

**Honest limitation, stated in-app.** There is no ground truth to validate against: no
public incident log exists. Precision and recall can only be reported against the seeded
scenario.

### AI-2 · Free-text triage (NLP)
**File:** `lib/ai/triage.ts` (193 lines)

**Task.** Extract structured fields from free-text reports: apparent cause (mapped to a
six-class taxonomy), severity, estimated wait, crowding, language.

**Multilingual by requirement.** Handles Bahasa Malaysia, English and code-switched
Manglish. Language is detected by scoring token overlap against BM and EN marker sets;
a text containing both is labelled `mixed`. *"walao eh train stop already 10 min, still
havent move"* correctly resolves to mixed/high severity/10 minutes.

**Guardrail against hallucination.** A cause is assigned **only** on literal keyword
evidence present in the text, and the matched tokens are stored with the record as an
audit trail. Unclear text maps to `unspecified` and stays there. The LLM path validates
that its cited evidence actually appears in the source text, or the cause is downgraded.

**Swappable provider.** `TriageProvider` is an interface. With no API key, the
deterministic rule-based provider runs, which is also the baseline. With
`ANTHROPIC_API_KEY` set, an LLM provider runs and degrades to the deterministic result on
any error. PII (phone numbers, emails) is stripped before any text reaches a model.

**Generation.** One-line incident summaries in EN and BM are produced from fixed templates
over cluster facts, so no summary can invent a detail.

### AI-3 · Network impact and stranding model
**File:** `lib/ai/impact.ts` (273 lines) · data pipeline `scripts/fetch-od.ts`

**Graph.** A network is built from GTFS topology: every line's station sequence contributes
edges, and stations sharing a normalised name across lines become interchange edges
(a documented heuristic, since the feed publishes no `transfers.txt`).

**Demand.** Real origin-destination data: 3.66 million rows streamed from a 183 MB national
dataset, aggregated to **16,534 station pairs** across 146 stations (mean daily trips,
1 Jun to 7 Aug 2026). The file is never held in memory.

**Questions answered.** For a failed segment: how many daily trips are affected (shortest
path lengthened or destroyed), and which origin-destination pairs have **no alternative
path at all**. Computed by comparing BFS distances on the intact graph against the graph
with the failed edges removed, grouped by origin so each origin needs two traversals.

**Stranding score.** Per line, the share of demand touching that line that has no substitute
route if the line stops. Kelana Jaya scores **92.4%** on 241,055 daily trips: the busiest
line is also the least substitutable. Runs in ~50 ms for the whole network.

**Feeds the product.** The most-stranded destinations become the carpool pre-warm signal.

**Honest limitation, stated in-app.** The OD dataset has no time-of-day dimension, so all
impact figures are daily, not peak-hour. LRT3 has no OD data yet and renders `Unknown`
rather than a fabricated zero.

### AI-4 · The carpool matcher
**File:** `lib/ai/match.ts` (177 lines) · batch regime `lib/regular.ts` · search `lib/carpool.ts`

**What it is, precisely.** Constrained optimisation, not machine learning. The write-up says
so, because the term matters.

**Hard constraints filter** the candidate set and are never overridden by a better score:
station within one hop (two after 15 minutes of waiting), party size never split, room
capacity of four, gender and room-type rules, verified-domain requirements for employer
groups, and the extra gates on women-only rooms.

**Soft signals rank** what survives, as a weighted sum: destination overlap (primary
objective), shared group membership (verified domains ranked above open-join), trust
weighting from completion rate and peer rating, crew history, employer overlap, language,
travel mood and music as small cohesion bonuses, and walking flexibility.

**Rising urgency.** Minutes already waiting relaxes the station constraint and lowers the
acceptance bar, because a decent match now beats a perfect match in 25 minutes.

**Two genuinely different regimes.**
- *Online* (Right now): rank arrivals under time pressure with no knowledge of who appears next.
- *Batch* (Daily): match saved recurring trips against each other ahead of time, optimising
  for **crews that hold across the week** rather than the best single Tuesday. Shared days
  are weighted double destination fit.

**Baseline it beats.** Greedy first-come-first-served on exact destination-string equality,
computed and displayed alongside every result set.

**The model ranks, the person decides.** Following the evidence that blind assignment
damages trust (Waze Carpool reversed exactly this), results are presented as a ranked,
comparable list. Nobody is placed in a car without both sides agreeing.

---

## 2. Supporting models and statistics

| Component | File | What it does |
|---|---|---|
| **Stall detection** | `lib/ai/stall.ts` | Detects a stopped train from report *patterns* before AI-1 confirms: adjacent-station clustering from distinct devices, escalating wait bands, and the **absence** of onward-progress reports as a veto. Triggers the push poll. |
| **Reporter reliability** | `lib/status.ts` | Each device gets a weight in [0.25, 1.5] from its historical agreement with eventual consensus, settled when an incident resolves. It down-weights, never bans. |
| **Journey planning** | `lib/planner.ts` | Multimodal Dijkstra with a binary heap over a graph of ~4,200 stops: board edges cost half the scheduled headway, ride edges use real inter-stop seconds, walk transfers within 350 m via a spatial grid. Sub-millisecond queries. |
| **Ridership statistics** | `lib/ridership.ts` | Reproduces the weekday/weekend analysis from 2,769 daily rows: Kelana Jaya -46.66% weekend drop, all lines -38.8%, with Monorail's shallow -14.7% as the leisure-line control. |
| **Timetable derivation** | `lib/schedule.ts` | Derives first train, last train and service bands per station and direction from frequency-based GTFS plus per-stop offsets. |

---

## 3. Data engineering

**Sources, all open and key-free.**

| Dataset | Volume | Use |
|---|---|---|
| GTFS Static, rail | 187 stops, 8 routes | Stations, topology, colours, timetables |
| GTFS Static, bus | 4,053 stops, 136 routes, 87,936 stop-times | Bus and feeder network, planner |
| GTFS-Realtime, protobuf | ~215 vehicles per poll, 2 feeds | Live bus positions, the only official realtime that exists |
| `ridership_headline` | 2,769 daily rows, 2019 to 2026 | Demand statistics, cost model |
| `ridership_od_rapidrail_daily` | 3.66 M rows, 183 MB | Impact and stranding model |

**Pipeline discipline.**
- The 4-requests-per-minute API limit is respected by a server-side cache with a 45-second
  minimum per feed and a 5-minute backoff on HTTP 429. The app never calls upstream per user.
- The OD file is streamed with a resumable download and aggregated line by line; it is never
  loaded into memory, and only the ~1 MB aggregate is retained.
- Failures surface as `Unknown` with the reason and the command to fix it. The app never
  silently substitutes fake data.

**Provenance as a data discipline.** Every displayed value is typed as `OFFICIAL`,
`COMMUNITY`, `DERIVED` or `SEEDED`, and the badge is rendered next to it. Derived figures
disclose their arithmetic on request.

---

## 4. What this is not

- **Not machine learning where it is not.** AI-4 is constrained optimisation; AI-2's default
  path is a deterministic rule engine. Both are labelled as such.
- **No trained model, no training data.** Nothing here is fitted; the parameters are
  documented choices, tunable and readable.
- **No validated accuracy claim.** Without a public incident log there is no ground truth
  for AI-1, so no precision or recall figure is claimed beyond the seeded scenario.
- **No time-of-day resolution** in the impact model, because the published data has none.
