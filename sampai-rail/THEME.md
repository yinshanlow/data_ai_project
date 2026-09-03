# Sampai — Colour System & Theme Tokens

**Research basis.** Line colours are extracted from the live Prasarana GTFS feeds
(`routes.txt`, rail + bus) — they are operator brand data, not design choices. Every other
token below was checked computationally: WCAG 2.1 contrast ratios calculated for each
foreground/surface pair, and the categorical line-colour set run through a CVD (colour-vision-
deficiency) palette validator. Two findings from that research shape the whole system:

> **Finding 1 — the official line colours fail as a colour-only code.** As a categorical set
> they fail CVD separation (SPL maroon `#76232F` vs BRT green `#115740`: ΔE 3.0 under
> deuteranopia — indistinguishable) and three lines sit under 3:1 against white (PYL 1.46:1,
> MRL 2.21:1, SAL 2.64:1). **Rule: line colour is never the only encoding.** Every coloured
> line element carries its short-name label (KJL, KGL, AGL/SPL, PYL, MRL, SAL, BRT) — chips,
> map polylines (popup label), planner legs, everywhere.
>
> **Finding 2 — the feed's `route_text_color` (white for all lines) is wrong for 4 lines.**
> White on PYL yellow is 1.50:1. We deviate from the feed deliberately (documented here):
> light lines get dark ink `#18181B`.

---

## 1. Line colours — OFFICIAL, from the feeds (never invent, never alter)

| Line | Token | Hex | On-chip text (computed) | Contrast |
|---|---|---|---|---|
| LRT Kelana Jaya | `--line-kj` | `#D50032` | white `#FFFFFF` | 5.42 ✓ |
| MRT Kajang | `--line-kg` | `#047940` | white `#FFFFFF` | 5.51 ✓ |
| LRT Ampang | `--line-ag` | `#E57200` | **dark `#18181B`** | 5.68 ✓ (white = 3.12 ✗) |
| LRT Sri Petaling | `--line-sp` | `#76232F` | white `#FFFFFF` | 10.24 ✓ |
| MRT Putrajaya | `--line-py` | `#FFCD00` | **dark `#18181B`** | 11.80 ✓ (white = 1.50 ✗) |
| KL Monorail | `--line-mr` | `#84BD00` | **dark `#18181B`** | 7.81 ✓ (white = 2.27 ✗) |
| LRT Shah Alam | `--line-sa` | `#00A9E0` | **dark `#18181B`** | 6.54 ✓ (white = 2.71 ✗) |
| BRT Sunway (rail feed) | `--line-brt` | `#115740` | white `#FFFFFF` | 8.53 ✓ |
| BRT Sunway (bus feed) | `--line-brt-bus` | `#21618C` | white `#FFFFFF` | 6.66 ✓ |
| Rapid KL bus routes | `--line-bus` | `#006CFF` | white `#FFFFFF` | 4.58 ✓ |
| MRT feeder buses | `--line-feeder` | `#006CFF` + square marker shape | white | — shape is the differentiator |

Rules: label always accompanies colour (Finding 1) · never lighten/darken a line colour to
"fix" it — change the ink instead · the app displays AGL/SPL as one line using AG orange
`#E57200` (SP maroon kept for future per-branch UI).

## 2. Neutrals (Tailwind zinc scale — the app's chrome)

| Role | Token | Light | Dark surface equivalent |
|---|---|---|---|
| Page background | `--bg` | zinc-50 `#FAFAFA` | zinc-950 `#09090B` |
| Card surface | `--surface` | white `#FFFFFF` | zinc-900 `#18181B` |
| Subtle fill (wells, chips off) | `--fill` | zinc-100 `#F4F4F5` | zinc-800 `#27272A` |
| Border | `--border` | zinc-200 `#E4E4E7` | zinc-800 `#27272A` |
| Strong border | `--border-strong` | zinc-300 `#D4D4D8` | zinc-700 `#3F3F46` |
| Primary ink | `--ink` | zinc-900 `#18181B` (17.72:1) | zinc-50 `#FAFAFA` (19.06:1) |
| Secondary ink | `--ink-2` | zinc-600 `#52525B` | zinc-300 `#D4D4D8` (13.46:1) |
| Muted ink / captions | `--ink-3` | zinc-500 `#71717A` (4.83:1) | zinc-400 `#A1A1AA` (7.76:1) |
| Primary action (buttons) | `--action` | zinc-900 `#18181B` + white text | zinc-50 `#FAFAFA` + dark text |

## 3. Status colours — line states (reserved; never reused as series colours)

Each status ships as a trio (text / bg / border) and **always with its label** — never colour
alone. All text steps pass 4.5:1 on their surface (computed).

| State | Text (light) | Bg | Border | Text (dark surface) |
|---|---|---|---|---|
| `Normal` | emerald-900 `#064E3B` | emerald-100 `#D1FAE5` | emerald-300 `#6EE7B7` | emerald-400 `#34D399` (10.35:1) |
| `Reports coming in` | amber-900 `#78350F` | amber-100 `#FEF3C7` | amber-300 `#FCD34D` | amber-400 `#FBBF24` (11.92:1) |
| `Confirmed disruption` | red-900 `#7F1D1D` | red-100 `#FEE2E2` | red-300 `#FCA5A5` | red-400 `#F87171` (7.19:1) |
| `Recovering` | sky-900 `#0C4A6E` | sky-100 `#E0F2FE` | sky-300 `#7DD3FC` | sky-400 `#38BDF8` (9.29:1) |

Standalone status text on white: emerald-700 `#047857` (5.48) · amber-700 `#B45309` (5.02) ·
red-600 `#DC2626` (4.83) · sky-700 `#0369A1` (5.93).

## 4. Provenance badges — the product's identity (4 variants)

| Badge | Text (light) | Bg | Border | Text (dark) |
|---|---|---|---|---|
| `OFFICIAL` | blue-800 `#1E40AF` (8.72:1) | blue-50 `#EFF6FF` | blue-200 `#BFDBFE` | blue-300 `#93C5FD` (11.03:1) |
| `COMMUNITY` | amber-900 `#78350F` (9.07:1) | amber-50 `#FFFBEB` | amber-300 `#FCD34D` | amber-300 `#FCD34D` (13.80:1) |
| `DERIVED` | purple-800 `#6B21A8` (8.72:1) | purple-50 `#FAF5FF` | purple-200 `#E9D5FF` | purple-300 `#D8B4FE` (11.25:1) |
| `SEEDED` | zinc-600 `#52525B` | zinc-50 `#FAFAFA` | zinc-400 **dashed** `#A1A1AA` | zinc-400 `#A1A1AA` (7.76:1) |

SEEDED's dashed border is part of its semantics (demo data) — keep a non-colour cue.

## 5. Semantic accents (single-purpose; never repurposed)

| Purpose | Hex | Where |
|---|---|---|
| Success / join / go / savings | emerald-600 `#059669` (bg + white text) · emerald-700 `#047857` (text) | Join buttons, NO-report button, departed state, cost savings |
| Danger / surge / YES-report | red-600 `#DC2626` | YES button, surge banner (red-50 bg `#FEF2F2` + red-400 border `#F87171`), report-member, confirmed ring |
| Warning / safety / push-poll | amber trio (amber-50 `#FFFBEB` bg, amber-400 border `#FBBF24`, amber-900 ink `#78350F`) | Push-poll banner, safety block, gate checklist, demo-code wells |
| Women-only | purple-50 `#FAF5FF` bg · purple-200 border · purple-900 ink `#581C87` | Room-type label + honesty note (distinct from DERIVED by context + ♀ icon) |
| Info / official notices | sky-50 `#F0F9FF` bg · sky-200 border · sky-900 ink `#0C4A6E` | Timeline notice rows |
| Crew-confirmed push | emerald-50 bg `#ECFDF5` · emerald-400 border `#34D399` · emerald-950 ink `#022C22` | Notification banner (green variant) |

## 6. Map colours

| Element | Hex | Note |
|---|---|---|
| Bus **moving** | emerald-600 `#059669`, white 2px ring | 3.77:1 vs white — passes 3:1 UI-component minimum |
| Bus **stationary** | gray-400 `#9CA3AF`, white 2px ring | 2.54:1 — below 3:1: compensated by the white ring + shadow; dark-mode uses gray-500 `#6B7280` |
| MRT feeder | same fills, **square** shape | shape = the feeder cue (CVD-safe) |
| Rail polylines | line colours §1 at 85% opacity, 4px | station popups carry the name label |
| Station dot | white fill, 2px line-colour ring | |

## 7. Charts & data-viz (MKBF bars, stranding table, timeline)

- MKBF progress: ≥100% emerald-500 `#10B981` · 60–99% amber-500 `#F59E0B` · <60% red-500
  `#EF4444`, on zinc-100 track `#F4F4F5` — thresholds are semantic (status), labelled with the % value.
- Stranding scores >50% use red-700 text `#B91C1C`; the number is always printed (colour never alone).
- Timeline dots: 🔴/🟢 emoji carry report polarity (works in forced-colors mode).
- Never use line colours as chart series colours — they mean "this line", nothing else.

## 8. Dark mode (specified, not yet built — validated steps above)

Surfaces: bg `#09090B` · card `#18181B` · fill `#27272A`. Semantic/status/badge text moves to
the 300–400 steps listed per-table above (all ≥7:1, computed). Line colours stay identical
(brand data) — chips keep their computed ink; PYL/MRL/SAL/AGL chips already carry dark ink so
they work unchanged on dark surfaces. Map tiles: use a dark tile set or dim overlay; vehicle
ring flips to `#18181B`.

## 9. Usage rules (summary)

1. Line colour ⇒ always with its short-name label (Finding 1).
2. Chip ink per line comes from §1's computed column — never the feed's `route_text_color` (Finding 2).
3. Status and provenance colours are reserved words — never decoration, never series colours.
4. One accent meaning per hue: emerald=go/success, red=stop/surge, amber=caution/attention,
   purple=women-only or DERIVED (context-separated), sky/blue=official/info.
5. Muted ink `#71717A` is the floor for text on white (4.83:1) — nothing lighter carries words.
6. Every colour-encoded meaning has a non-colour twin: label, icon, shape (feeder squares,
   SEEDED dashes), or number.
