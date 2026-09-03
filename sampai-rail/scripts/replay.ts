/**
 * `npm run replay`, replays the seeded scenario LIVE through the real API so
 * you can watch the line escalate Normal → Reports coming in → Confirmed,
 * driven by the actual clustering engine (DoD #2), and watch the stall
 * detector fire the push poll (§6.3).
 *
 * 1 simulated minute = 6 real seconds (25 sim-min ≈ 2.5 real minutes).
 * Requires the dev server to be running (default http://localhost:3000).
 */
import { clearSeed, buildScenario } from '../lib/seed.ts';
import { getDb, uid } from '../lib/db.ts';

const BASE = process.env.SAMPAI_URL ?? 'http://localhost:3000';
const SCALE = 6; // real seconds per simulated minute
const LINE = 'kelana-jaya';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function status(): Promise<string> {
  const d = await fetch(`${BASE}/api/status`).then((r) => r.json());
  const s = d.statuses?.find((x: { lineId: string }) => x.lineId === LINE);
  return s ? `${s.status} (conf ${(s.confidence * 100).toFixed(0)}%)` : '?';
}

const { timeline, noticeText, noticeM } = buildScenario();
clearSeed();
// also clear any live incidents/reports for a clean replay
const db = getDb();
db.prepare(`DELETE FROM incidents WHERE line_id = ?`).run(LINE);
db.prepare(`DELETE FROM push_polls WHERE line_id = ?`).run(LINE);

console.log(`[replay] ${timeline.length} reports over ~${(timeline[0].m * SCALE) / 60} real minutes. Watch ${BASE}\n`);

const t0 = timeline[0].m; // earliest (largest minutes-ago)
const start = Date.now();
let noticeSent = false;
for (const r of timeline) {
  const targetMs = (t0 - r.m) * SCALE * 1000; // offset from replay start
  const wait = targetMs - (Date.now() - start);
  if (wait > 0) await sleep(wait);
  // late OFFICIAL notice lands at its scenario offset
  if (!noticeSent && r.m <= noticeM) {
    db.prepare(`INSERT INTO official_notices (id, line_id, text, published_at, seeded) VALUES (?, ?, ?, ?, 1)`).run(
      uid(), LINE, noticeText, Date.now(),
    );
    console.log(`  📢 OFFICIAL notice published (late, as in the real incident)`);
    noticeSent = true;
  }
  const res = await fetch(`${BASE}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: `seed-device-${r.dev + 1}`,
      lineId: LINE,
      stationId: r.st.stopId,
      isDelayed: r.yes,
      waitBand: r.wait ?? null,
      couldBoard: r.board ?? null,
      freeText: r.text ?? null,
    }),
  }).then((x) => x.json());
  const poll = res.pushPollTriggered ? '  ⚡ PUSH POLL TRIGGERED' : '';
  console.log(
    `  ${r.yes ? '🔴 YES' : '🟢 NO '} @ ${r.st.name.padEnd(18)} → line: ${await status()}${poll}`,
  );
  if (res.pushPollTriggered) console.log(`      reason: ${res.pushPollTriggered.reason}`);
}
console.log(`\n[replay] done. Final: ${await status()}`);
