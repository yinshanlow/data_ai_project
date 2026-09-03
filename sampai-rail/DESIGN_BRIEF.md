# Sampai — Design Brief for Claude Design

**Purpose of this document:** a complete inventory of every screen, function, component and
state in the current Sampai application, written so a design-focused session can redesign the
visual layer without re-deriving the product. Everything listed here exists and works in code;
nothing is aspirational. Where a function has an honesty constraint (provenance badges,
"Unknown + reason", self-declared-gender labels), that constraint is part of the function and
must survive the redesign.

---

## 1. What the product is (one paragraph)

Sampai is a mobile-first web app for Klang Valley public-transport commuters. Its main feature
is an **always-on carpool** organised around **groups** (campus / employer / neighbourhood /
line regulars / events) with a ride feed, a recurring-commute mode that builds stable crews,
and a disruption surge that connects the two when a train line dies. Around it sits a full
transit layer: multimodal journey planner, live bus map (the only official realtime data KV
transit has), community-reported rail status (no official rail feed exists), timetables,
station detail, and an accountability record comparing our measurements with the operator's
published figures. **Sampai never books rides or touches money.**

## 2. Non-negotiable design constraints

| Constraint | Detail |
|---|---|
| **Mobile-first, 390 px** | Primary user is on a platform holding a phone one-handed. Design at 390 px, scale up gracefully to desktop (max-w ~672 px content column today). |
| **Provenance badges everywhere** | Every displayed value carries one of 4 badges: `OFFICIAL` / `COMMUNITY` / `DERIVED` / `SEEDED`. The badge system is the product's identity — make it beautiful, never remove it. |
| **Honesty states** | Missing data renders `Unknown — <reason>` with the command or cause. Never a fake number, never an empty dash without explanation. |
| **Bilingual** | Every string exists in EN and BM (header toggle). BM copy runs ~20–30% longer — allow for text expansion. 中文/தமிழ் are future columns. |
| **Accessibility** | Tap targets ≥44 px, real focus states, aria roles on radio groups/tabs/alerts, adequate contrast. The YES/NO report buttons are used by angry people in motion — oversize them. |
| **Line colours are data** | Rail line colours come from the GTFS feed (KJL #D50032, KGL #047940, AGL/SPL #E57200, PYL #FFCD00, MRL #84BD00, SAL #00A9E0) — never invent brand colours for lines. |
| **Legal line** | Carpool screens carry the "Sampai never books rides, never handles money" statement visibly. Keep it visible. |
| **Safety visibility** | Safety affordances live in the UI where people see them, never buried in settings. |

## 3. Global components (design once, used everywhere)

1. **Provenance badge** — 4 variants (`OFFICIAL` blue, `COMMUNITY` amber, `COMMUNITY`→`DERIVED` purple, `SEEDED` dashed grey today). Inline with text at any size.
2. **Status pill** — 4 line states: `Normal` (green) / `Reports coming in` (amber) / `Confirmed disruption` (red) / `Recovering` (sky).
3. **Bottom navigation** — 7 tabs: Carpool ⇄ · Plan ➜ · Now ◉ · Report ✚ · Profile ☺ · Record ▤ · Why §. Carpool leads (main feature). Needs active state, 7-across at 390 px.
4. **Header** — wordmark "Sampai", tagline "Get to the office on time", EN/BM language toggle.
5. **Push-poll banner** (amber, global) — "Sampai noticed something — is your train delayed right now?" with the AI's reason, one-tap YES/NO, dismiss.
6. **Notification banner** (global) — two kinds: **surge** (red: "LRT Kelana Jaya Line is down — your usual crew is forming a Right-now ride — join?") and **crew-confirmed** (green: "Your crew is confirmed — 3 of 4 aboard"), with Join/View + dismiss.
7. **Epistemic banner** — "No live data feed exists for Klang Valley trains… Bus positions are live from the official feed."
8. **"How is this calculated?" disclosure** — expandable arithmetic walkthrough, used by the cost meter (and pattern for any derived figure).
9. **Source citation** — inline superscript/tooltip linking a figure to its source.
10. **Empty / loading / error states** — every list needs: loading, honest-empty ("An honest zero, not a missing number"), and `Unknown — reason` error.

## 4. Screen-by-screen function inventory

### 4.1 CARPOOL (main tab) — 4 sub-tabs + shared header
**Shared:** mode tab bar (📣 Feed · ⚡ Right now · 🔁 Regular · 👥 My crew); surge strip (red, when a line is confirmed down) vs always-on strip (grey); legal line footer; Tier-1 gate checklist (profile / verified phone / gender → "Set up in Profile") when identity incomplete.

**A. Feed (default — the front door)**
1. Ride cards from MY groups only: origin → destination area, group name, leaving now / leaves-in-N-min, member avatars + names + ratings, "N seats left", **one-tap Join** (no form)
2. Empty states: no groups yet → prompt to join below; groups but no rides → "post one"
3. **Post a ride** (collapsible): group select, line chips, station select, destination area → creates room
4. **Groups browser**: card per group — type icon (🎓🏢🏘🚈🎪), name, type label, member count, description, event auto-archive date; states: Join (open) / ✉ Verify email (domain-gated) / Member ✓ (+Verified) / Leave / Pending review + demo-admin Approve
5. **Email-domain verification flow** (inline): email input → demo code display (labelled DEMO/SEEDED) → code input → verified
6. **Per-group leaderboard** (expandable): rank, avatar, name, points
7. **Request a new group**: name, type select, domain (campus/employer), review-queue note

**B. Right now**
8. Line chips (all lines) + **the three questions**: station (pre-filled), destination area ("area only, never an address" hint), group size 1–4
9. Women-only room toggle (only if user's gender = woman) with self-declared honesty note
10. "Find my people" CTA
11. **Tinder deck** (fallback after feed): one card at a time — avatar, name, destination, party size, trust line (✓ phone · N completed · rating★), "Why this match" reason list + AI-4 score, big ✗ Skip / ✓ Accept; room-cards variant ("Room forming → Bangsar, 2 of 4"); matched → room; pending → "waiting for them to accept you back"
12. Baseline honesty note under deck ("greedy baseline would have proposed X")
13. SEEDED auto-accept explanation note

**C. Regular**
14. Recurring trip list cards: origin → dest, day letters, window, paused state; actions: **Match my crew now** / Pause–Resume / Delete
15. Save-recurring-trip form: line chips, station, destination, 7-day picker, time window (2 pickers)
16. Match result feedback ("Crew formed — 2 matched" / "no compatible trips yet")

**D. My crew**
17. Crew cards: name ("Crew to Bangsar"), member avatars + names + ratings, **🚗 Ride again** (one tap → new room)
18. Empty state ("crews form automatically after your first completed carpool")

### 4.2 ROOM (carpool room) — the richest screen
19. **Seat counter hero** — "3 of 4 seats filled — 1 more needed" / "Car is full — decide when to go" / "🚗 N aboard" (departed); origin → dest + SEEDED badge
20. Women-only honesty label (purple): self-declared gender + enforceable extra gates
21. **Member list** (disclosure ladder step 2): avatar, display name, creator ★, party size, dest, ✓ phone, rating, completed count; **phone numbers appear only after departure**; ⚠ Report button per member (report dissolves room — confirm dialog)
22. **Departure control**: "We're going now" / time picker + Propose → proposed state with countdown ("Leaving in N min") → second-member **Confirm departure** → departed state ("phones now visible — book your Grab and split the fare in the Grab app")
23. **Meeting point** card — GTFS-derived suggestion, "the room can change it", edit
24. **Cost split** — struck-through RM18 solo (OFFICIAL) vs RM/person (DERIVED), "You're saving RMx", updates live with occupancy
25. **Chat** — scrolling bubbles, member avatars, SEEDED tags, input + send
26. **Moments** (after departure) — post-ride notes feed + composer ("Made it in 25 min — same time tomorrow?")
27. **Rate your co-riders** — 5-star row per member (after departure)
28. **Safety block** (amber, always visible): 4 rules, 🔗 Share my trip (copies link), Leave room
29. Dissolved / expired terminal states

### 4.3 TRIP SHARE (public read-only page)
30. Room summary for a trusted contact: status, origin→dest, departure time, meeting point, member display names; explanation footer

### 4.4 PLAN (journey planner)
31. From/To **autocomplete inputs** (rail 🚈 vs bus 🚌 results), swap button, "Plan journey" CTA
32. **Result**: total minutes hero + DERIVED badge
33. **Disruption warning** block per affected line (status pill + explanation + carpool CTA)
34. **Leg list**: mode icons (🚶🚈🚌🚍🚐), route chip in real line colour, minutes, stop count, from→to
35. **Fare panel**: honest Unknown (no fare tables in feed) + My50 note
36. Schedule-basis footnote; "no route found" state

### 4.5 NOW (status board + live map)
37. Epistemic banner
38. **Live map toggle** → Leaflet map: rail polylines in line colours, station dots (popup → station page), **live buses** (green dot = moving, grey = stationary, square = MRT feeder), vehicle popup (route, km/h, moving/stationary, OFFICIAL label), legend + "213 live buses · updated Ns ago · OFFICIAL" meta line
39. **Line rows**: colour chip, name, status pill; **evidence line** ("16 reports from 6 stations in the last 25 min" + COMMUNITY) — never a status without evidence; clustering explanation; **last official word + age** (+ "operator silent for N min" callout when stale during a disruption); scheduled headway (OFFICIAL)
40. **Carpool CTA** appears on confirmed lines only

### 4.6 REPORT (15-second flow)
41. Anonymous note ("No account needed…")
42. Line chips (coloured when selected), station select + **📍 Use nearest** (privacy note: coordinates never sent)
43. **Giant YES / NO** buttons (min 96 px) with sublabels
44. Follow-ups: wait bands (<5 / 5–15 / 15–30 / 30+), **"Could you board?"** (Yes / Full-1-train / Full-2+), optional free text (BM/EN/Manglish)
45. **Confirmation screen**: "You're the 4th person reporting at Asia Jaya in the last 10 minutes" + Report again; carpool entry at this moment
46. Rate-limit error states (60 s cooldown / 12-per-day)

### 4.7 LINE (one line's detail)
47. Header: name + status pill
48. **Status card**: cluster explanation + confidence % + contradictions + device count
49. **Engine vs baseline** panel (AI-1 vs fixed threshold, side by side)
50. **AI-2 incident summary** — one-liners in 🇬🇧 EN + 🇲🇾 BM, cause histogram ("train-component ×3"), never-invent-causes note, provider label
51. **Cost meter** (during disruption): big RM figure + affected trips + duration + full **"How is this calculated?"** 5-step disclosure
52. **AI-3 network impact** panel: affected daily trips vs no-alternative-path trips (2 stat tiles), top stranded destinations (carpool pre-warm), daily-not-peak caveat
53. **Reliability record**: our measured count vs Cilisos count (2 tiles), **MKBF progress bar** vs target (Kelana Jaya 24% in red — make it unmissable), caveats
54. **24 h timeline**: interleaved commuter reports (🔴/🟢, station, wait, crowding, free-text quotes) and OFFICIAL notices, all badged
55. **Station list** (expandable): each links to Station + "Report from here"

### 4.8 STATION
56. Header: name, line chips + status pills, ♿ OKU accessibility flag (OFFICIAL)
57. **Timetable card per direction**: headsign, service day, "Next train ~N min (scheduled every M min)" + no-live-feed caveat, **First / Last train tiles**, frequency-band table (hours × every-N-min), bands-not-per-train note
58. **Interchange** chips → other lines' station pages
59. **Nearby bus stops**: name, distance, routes with 🚐 feeder / BRT tags, live-map pointer
60. **Report from here** CTA

### 4.9 PROFILE (tiered identity)
61. Tier-0 explainer card (anonymous by default)
62. **Tier 1**: full legal name (with "never shown to others" why-copy), display name, gender radio (3 options + why-copy), avatar emoji picker, save
63. **Phone OTP flow**: number input → demo-code display (labelled) → code input → verified state
64. **Tier 2**: home/work area (district only), usual-lines multi-select, commute windows, employer/campus, language select, walk radius, **bio / interests / music / travel-mood picker** (💬🤫🎧🤷 — soft preference note)
65. **Tier 3 — "What Sampai has inferred"**: habitual line/station/hour, reporter reliability %, completion record, peer rating, **points**; consent off-switch note
66. **Consents**: 3 independent toggles + "declining still leaves a usable app"
67. **Data rights**: ⬇ Download my data (real JSON) + Delete my account (confirm dialog) — working buttons
68. **"Who sees what"** disclosure-ladder summary

### 4.10 RECORD (accountability)
69. **Our measured disruption count** (honest-zero state when unmeasured; seeded note)
70. **AI-3 stranding table**: per line — daily trips touching line, stranded-if-line-fails, stranding score % (red > 50 %), "Unknown — not in OD data yet" row for LRT3
71. **Dashboard staleness counter** — "labelled 'Updated Weekly'. Most recent data 1 June 2025 — **N days ago**" (computed live; the single hardest-hitting component — give it drama)
72. **Three counts of the same thing** table (press statement vs parliamentary reply vs Cilisos) + 5-minute-definition explainer + unreconciled-75 note
73. **MKBF per line** bars vs target
74. **Weekday vs weekend table** (recomputed live from the API; Monorail as control)

### 4.11 WHY (evidence)
75. Every §2/§3 claim with source + link; **"What we could not find"** verified-absences section; prior-art / cold-start-warning section; data licences

## 5. Key flows to design end-to-end (happy paths)

1. **Stranded commuter**: Report YES → confirmation → carpool CTA → feed/deck → room → depart → phones → rate → Moment
2. **Daily regular**: Save recurring trip → "Match my crew now" → crew-confirmed push → tomorrow's room
3. **The surge** (the product's money shot): line confirmed → red surge push → pre-warmed room join
4. **Group onboarding**: browse groups → domain verify (fail → succeed) → feed populates → one-tap join
5. **Anonymous transit user**: Plan a journey → see disruption warning → Now map → station timetable — all with zero identity

## 6. Design debt / open opportunities for the designer

- No dark mode; no app icon/wordmark; nav strains at 7 tabs on 390 px (consider a More sheet or merging Record/Why)
- Map marker design is functional CSS dots — deserves proper vehicle/station iconography
- The Tinder deck has buttons, not swipe gestures
- Timeline, stranding table and MKBF bars are honest but plain — data-viz opportunity
- Empty states are text-only; illustration opportunity
- The four provenance badges + status pills define the visual language — a coherent token system for them is the highest-leverage design move
