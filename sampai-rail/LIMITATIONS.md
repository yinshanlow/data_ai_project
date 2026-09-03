# LIMITATIONS

An honest list. Several of these are findings, not apologies.

## Data
1. **No realtime feed exists for KV rail** — the official docs say service alerts are "in our
   pipeline for 2026". Everything live here is commuter-reported. If the official feed ships
   during this project, the app gains an OFFICIAL live source and the COMMUNITY layer becomes
   corroboration — the provenance system is designed for exactly that.
2. **The OD data has no time-of-day dimension** (only Komuter is hourly), so AI-3 impact is
   daily, not peak-hour. A morning disruption's real stranding is worse than the daily average
   suggests.
3. **The OD dataset is 183 MB** and therefore opt-in (`npm run fetch:od`); until fetched, the
   impact panels say Unknown and why.
4. **MKBF and official counts stop where the publisher stopped** — April 2025 per-line MKBF,
   dashboard stale since 1 June 2025. The staleness counter is the feature.

## Validation
5. **AI-1 has no ground truth.** Precision/recall can only be reported against the seeded
   scenario; no official incident log exists to validate against (that absence is documented on
   the Why screen). This is stated in the UI.
6. **Reporter reliability settlement is coarse**: YES during a confirmed incident counts as
   agreement, NO as disagreement. It bounds weights to [0.25, 1.5] so it can never silence
   anyone, but it will mis-score edge cases (e.g. a genuinely fine platform inside a disrupted
   segment).

## Cold start — the one that kills products like this
7. Pigeon (Google), HopStop Live and every pure "users file reports" transit product died of
   participation collapse. Sampai's mitigation is that the Record/Why/reliability layers work
   from open data with **zero** users, and the report flow needs no account. The carpool side
   still needs a critical mass of stranded users on the same line at the same time. That is a
   real, unsolved adoption risk.

## Identity & safety
8. **Gender is self-declared and unverifiable in Malaysia** (JPN has stated the IC's last digit
   does not encode gender; we refuse to collect IC numbers regardless). Women-only rooms are
   therefore a *preference the system honours*, not a guarantee — stated verbatim in the room
   UI. Enforceable gates (verified phone, ≥1 completed carpool, no outstanding reports) raise
   the cost of abuse; they cannot eliminate it.
   **Production path (documented, not built):** third-party eKYC (~RM1–3/user, excludes
   undocumented users, creates a breach honeypot), moderated vouching (cheap, slow, gameable),
   or human review for women-only access (scales poorly). Each trades safety against adoption
   and data exposure differently; none is free.
9. **Employer verification is stubbed.** The schema and matcher support verified email domains;
   the actual email-verification loop is not built. Seeded users carry the flag for demo.
10. **No-show tracking is honest-best-effort**: departure marks completion; the prototype cannot
    observe who actually got in the car.
11. **Device identity** (no passwords, §12): clearing browser storage resets identity;
    two devices are two people. Acceptable for v1, noted here as the spec requires.
12. **Share-my-trip links** are unlisted URLs (the room UUID). Anyone with the link can view the
    room's public card. Production would add expiring signed tokens.

## Groups (v4)
17. **The group mechanic is borrowed from an unvalidated product.** Flyte's groups idea is
    sound design, but Flyte itself shows ~500 installs and an all-5★ friends-and-family review
    base after 19 months — the mechanic is plausible, not proven. Our cold-start plan (campus
    first, events strongest) inherits that uncertainty.
18. **Group creation review is a demo button.** The approval queue exists, but anyone can press
    "Approve (demo admin)" — production needs a real admin role.
19. **Email verification shows the code on screen** (no SMTP in the no-key build); the domain
    matching logic is production's.
20. **Feed rides are open-join within a group** by design (posting = invitation); a hostile
    group member can join any ride in that group. The counterweights are group vetting,
    ratings, report-dissolves-room — and women-only rooms remain available in the deck flow.

## Engineering
0. **BM coverage is complete for the commuter-facing flows** (report, status, carpool, profile,
   push poll) but the dense analytic panels (AI-3 impact, engine-vs-baseline internals) and the
   evidence texts are English-only in this build. 中文/தமிழ் are schema-ready, not translated.
13. Polling latency: up to 10 s (status) / 4 s (rooms).
14. The interchange graph is name-matched (no transfers.txt) — it can join same-named stations
    that are long walks apart, slightly understating stranding.
15. `npm run replay` clears live incidents for the replayed line — demo tool, not production.
16. Seeded demo users auto-accept matches and auto-confirm departures (labelled SEEDED); real
    users never do.
