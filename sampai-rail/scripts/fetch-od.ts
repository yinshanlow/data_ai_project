/**
 * `npm run fetch:od`, streams the real station-pair OD dataset (§3):
 *   https://storage.data.gov.my/transportation/rail/rapidrail_2026_daily.csv
 * (~183 MB, >1M rows, far beyond Excel's limit, hence streaming; the file is
 * never held in memory and never fully written to disk. CC BY 4.0.)
 *
 * Output: data/cache/od_aggregate.json, mean daily ridership per station
 * pair over the most recent full months, which is all AI-3 needs.
 *
 * This is OPT-IN (not part of `npm run fetch:data`) because of its size; the
 * impact panel says exactly that (rule §2.1: Unknown + why) until it runs.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const URL = 'https://storage.data.gov.my/transportation/rail/rapidrail_2026_daily.csv';
const OUT = path.join(process.cwd(), 'data', 'cache', 'od_aggregate.json');
const RAW = path.join(process.cwd(), 'data', 'cache', 'od_raw.csv');
const SINCE = '2026-06-01'; // aggregate window start (recent demand)

async function main() {
  fs.mkdirSync(path.dirname(RAW), { recursive: true });
  // curl with resume (-C -) survives flaky connections on a 183 MB file far
  // better than a single in-process fetch stream. Mid-body HTTP/2 resets are
  // common on this host, so we loop-resume until the size matches the
  // server's Content-Length. The raw file is deleted after aggregation.
  const head = await fetch(URL, { method: 'HEAD' });
  const expected = Number(head.headers.get('content-length') ?? 0);
  console.log(`[od] downloading ${URL} (${(expected / 1e6).toFixed(0)} MB, resumable)…`);
  const sizeOf = () => (fs.existsSync(RAW) ? fs.statSync(RAW).size : 0);
  for (let attempt = 1; attempt <= 12 && (!expected || sizeOf() < expected); attempt++) {
    try {
      execFileSync('curl', ['-fSL', '--retry', '5', '--retry-all-errors', '-C', '-', '-o', RAW, URL], { stdio: 'inherit' });
    } catch {
      console.log(`[od] attempt ${attempt} interrupted at ${(sizeOf() / 1e6).toFixed(0)} MB, resuming…`);
    }
  }
  if (expected && sizeOf() < expected)
    throw new Error(`download incomplete: ${sizeOf()} of ${expected} bytes after 12 attempts`);
  console.log('[od] download complete, aggregating…');
  const rl = readline.createInterface({ input: fs.createReadStream(RAW), crlfDelay: Infinity });

  const sums = new Map<string, { sum: number; days: number }>();
  const names = new Map<string, string>();
  let rows = 0;
  let kept = 0;
  let maxDate = '';
  for await (const line of rl) {
    rows++;
    if (rows === 1) continue; // header: origin,destination,date,ridership
    const parts = line.split(',');
    if (parts.length < 4) continue;
    const [o, d, date, r] = parts;
    if (date > maxDate) maxDate = date;
    if (date < SINCE) continue;
    const oc = o.split(':')[0].trim();
    const dc = d.split(':')[0].trim();
    if (oc === 'A0' || dc === 'A0') continue; // "All Stations" totals, derivable, skip
    if (!names.has(oc)) names.set(oc, o.split(':').slice(1).join(':').trim());
    if (!names.has(dc)) names.set(dc, d.split(':').slice(1).join(':').trim());
    const key = `${oc}|${dc}`;
    const cur = sums.get(key) ?? { sum: 0, days: 0 };
    cur.sum += Number(r) || 0;
    cur.days += 1;
    sums.set(key, cur);
    kept++;
    if (rows % 1_000_000 === 0) console.log(`[od] ${rows.toLocaleString()} rows…`);
  }
  const pairs = [...sums.entries()].map(([k, v]) => {
    const [o, d] = k.split('|');
    return { o, d, mean: +(v.sum / v.days).toFixed(1) };
  });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    JSON.stringify({
      source: URL,
      license: 'CC BY 4.0 (data.gov.my)',
      aggregatedAt: new Date().toISOString(),
      window: { since: SINCE, latestDateSeen: maxDate },
      note: 'Mean daily trips per station pair. No time-of-day dimension exists in this dataset (§9 AI-3 known limit).',
      stationNames: Object.fromEntries(names),
      pairs,
    }),
  );
  fs.rmSync(RAW, { force: true });
  console.log(`[od] done: ${rows.toLocaleString()} rows read, ${kept.toLocaleString()} kept, ${pairs.length.toLocaleString()} pairs → ${OUT}`);
}

main().catch((e) => {
  console.error(`[od] FAILED: ${e.message}, the impact panel will show Unknown with this reason.`);
  process.exit(1);
});
