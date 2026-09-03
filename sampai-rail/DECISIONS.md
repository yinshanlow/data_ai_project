# DECISIONS

One paragraph per significant choice, as required by the build spec.

**Next.js (App Router) + TypeScript.** One command (`npm run dev`) starts UI and API together,
which the spec's "one command, no keys" rule makes decisive. API routes give us the server-side
cache layer the data.gov.my 4-req/min limit demands, and file-based routing maps 1:1 onto the
seven screens.

**`node:sqlite` for persistence.** Node ≥22 ships SQLite natively, so local-first persistence
that survives restarts costs zero native dependencies (`better-sqlite3` would need a compile
step on install — a real first-run risk on a marker's machine). WAL mode, one file at
`data/sampai.db`.

**Polling, not WebSockets.** Status polls every 10 s, rooms every 4 s. At prototype scale the
simplicity beats socket infrastructure: no connection state, no reconnect logic, works through
any proxy, and the failure mode is a stale screen rather than a dead one. The trade-off (up to
one poll interval of latency) is irrelevant for information that changes on the minute scale.

**Own DBSCAN implementation for AI-1 (~40 lines) instead of `@turf/clusters-dbscan`.** Turf
clusters lat/lon with haversine distance, but the correct metric here is topological — hops
along the line from GTFS stop sequences. Two stations 500 m apart on different lines are not
neighbours. The distance function is the whole point of the model, so we own it.

**Rule-based offline triage as the AI-2 default.** The app must run with no API key, so the
deterministic keyword matcher is the default provider, and doubles as the baseline any LLM
provider must beat. The Anthropic provider activates only if `ANTHROPIC_API_KEY` is set, and
degrades to the offline result on any error or on evidence-validation failure.

**OD download is opt-in (`npm run fetch:od`).** The station-pair dataset is ~183 MB — forcing
it into first-run would violate the "runs on first clone" spirit. Until fetched, every panel
that needs it renders `Unknown` with the exact reason and the command to fix it (honesty rule
§2.1). The fetch streams via `curl -C -` (resumable) and stores only a ~1 MB aggregate.

**Device identity, no passwords (v1).** A random UUID in localStorage is the only identity for
reporting; carpool adds OTP-verified phone on top. No password store to breach, no signup
friction for reporters. Trade-off (multi-device users look like two people; clearing storage
resets identity) documented in LIMITATIONS.md, per the spec's §12.

**Seeded users auto-accept carpool matches.** Mutual accept is the rule (§7.4), but a solo
marker cannot be two people. Seeded demo users auto-accept when the candidate passes their hard
constraints, labelled SEEDED in the UI; real↔real matches require both real accepts. The
alternative — a fake second browser session — would demo worse and hide the constraint logic.

**i18n as a hand-rolled dictionary, not a framework.** Two locales (EN/BM), ~200 keys, zero
pluralisation complexity worth a library. All UI strings are externalised in
`lib/i18n/strings.ts`; adding 中文/தமிழ் is adding a column, not a refactor.

**Station-name matching for interchanges (AI-3).** The Prasarana GTFS ships no `transfers.txt`,
so the network graph links stations that share a normalised name across lines (MASJID JAMEK on
AG/PH ↔ KJ). This is a heuristic and is labelled as such in the UI; it slightly overstates
connectivity where same-named stations are long walks apart.

**Groups as the carpool primitive (v4) — borrowed from Flyte, deliberately.** Flyte (ISAE-
SUPAERO student carpool app, Jan 2025) posts rides into member-only groups instead of an open
marketplace: trust from belonging, cold-start one group at a time, and a feed that gives the
app a daily pulse. We take the mechanic and the feed-not-form front door, and take none of
their driver side, in-app payments (their 10% commission and price corridor are their answer
to French cost-sharing law; our answer to Act 715 is never touching money at all), or their
thin safety model — ratings, completion history, women-only rooms, share-my-trip and
report-and-block all stay. Caveat honoured from the teardown: Flyte shows ~500 installs and a
friends-and-family review base — we copied mechanics, not validated metrics.

**Feed joins skip mutual accept; Tinder matching keeps it.** Posting a ride into a group is an
open invitation to that group, so a feed join is one tap (v4 DoD 8a2). The mutual-accept
handshake remains for stranger matching in the Right-now deck, where no shared context exists.
Two consent models for two trust contexts, each stated in the UI.

**Email-domain verification is the one identity gate we treat as real.** Campus/employer
groups verify by domain match (the code is on-screen in the prototype — no SMTP — but the
logic is production's). It is the only genuinely enforceable trust signal this product has,
which is why verified-domain groups outrank open-join ones in the matcher.
