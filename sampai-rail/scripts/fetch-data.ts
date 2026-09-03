/**
 * Downloads and caches the real open data this app runs on. No API keys.
 *
 *   npm run fetch:data          -> GTFS Static zip + full ridership_headline history
 *   npm run fetch:data -- --od  -> additionally the large OD bulk file (~tens of MB)
 *
 * Sources (all open, no key, CC BY 4.0 where stated):
 *  - GTFS Static, Rapid Rail KL:
 *      https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl
 *  - ridership_headline (daily trips per line, 2019 -> present):
 *      https://api.data.gov.my/data-catalogue?id=ridership_headline
 *  - ridership_od_rapidrail_daily (bulk download only, no API; each annual file
 *    exceeds Excel's row limit and the API returns HTTP 413 over ~30MB, hence
 *    streaming download to disk):
 *      https://storage.data.gov.my/transportation/rail/rapidrail_2026_daily.csv
 *
 * Rule §0.1: on failure this script says exactly what failed and leaves any
 * existing cache untouched. The app degrades with a clear message, it never
 * silently falls back to fake data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { unzipSync } from 'fflate';

const DATA_DIR = path.join(process.cwd(), 'data');
const GTFS_DIR = path.join(DATA_DIR, 'gtfs');
const META_PATH = path.join(DATA_DIR, 'meta.json');

const GTFS_URL =
  'https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl';
const GTFS_BUS_URL =
  'https://api.data.gov.my/gtfs-static/prasarana?category=rapid-bus-kl';
const RIDERSHIP_URL =
  'https://api.data.gov.my/data-catalogue?id=ridership_headline';
const OD_URL =
  'https://storage.data.gov.my/transportation/rail/rapidrail_2026_daily.csv';

type Meta = Record<string, unknown>;

function readMeta(): Meta {
  try {
    return JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function writeMeta(patch: Meta) {
  const meta = { ...readMeta(), ...patch };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2));
}

async function fetchGtfsZip(url: string, destDir: string, metaKey: string, label: string): Promise<boolean> {
  console.log(`[${label}] downloading ${url}`);
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    const files = unzipSync(buf, {
      filter: (f) => f.name.endsWith('.txt') && !f.name.startsWith('__MACOSX'),
    });
    const names = Object.keys(files);
    if (!names.includes('routes.txt') || !names.includes('stops.txt')) {
      throw new Error(`zip did not contain routes.txt/stops.txt (got: ${names.join(', ')})`);
    }
    fs.mkdirSync(destDir, { recursive: true });
    for (const [name, data] of Object.entries(files)) {
      fs.writeFileSync(path.join(destDir, path.basename(name)), data);
    }
    writeMeta({
      [metaKey]: { fetchedAt: new Date().toISOString(), url, files: names },
    });
    console.log(`[${label}] OK, ${names.length} files: ${names.join(', ')}`);
    return true;
  } catch (err) {
    console.error(`[${label}] FAILED: ${(err as Error).message}`);
    console.error(`[${label}] Existing cache (if any) left untouched.`);
    return false;
  }
}

const fetchGtfs = () => fetchGtfsZip(GTFS_URL, GTFS_DIR, 'gtfs', 'gtfs');
const fetchGtfsBus = () =>
  fetchGtfsZip(GTFS_BUS_URL, path.join(DATA_DIR, 'gtfs-bus'), 'gtfsBus', 'gtfs-bus');

async function fetchRidership(): Promise<boolean> {
  console.log(`[ridership] downloading ${RIDERSHIP_URL}`);
  try {
    // The catalogue API ignores `offset` (verified empirically), but the full
    // ridership_headline history is small (~1MB, well under the ~30MB cap that
    // applies to the OD files), so one generous-limit request fetches it all.
    const limit = 10000;
    const res = await fetch(`${RIDERSHIP_URL}&limit=${limit}&sort=date`, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()) as Record<string, unknown>[];
    if (!Array.isArray(rows)) throw new Error('unexpected response shape');
    if (rows.length === limit) {
      console.warn(`[ridership] WARNING: got exactly ${limit} rows, history may be truncated; raise the limit.`);
    }
    if (rows.length === 0) throw new Error('API returned zero rows');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(DATA_DIR, 'ridership_headline.json'),
      JSON.stringify(rows),
    );
    const dates = rows.map((r) => String(r.date)).sort();
    writeMeta({
      ridership: {
        fetchedAt: new Date().toISOString(),
        url: RIDERSHIP_URL,
        rows: rows.length,
        earliest: dates[0],
        latest: dates[dates.length - 1],
      },
    });
    console.log(`[ridership] OK, ${rows.length} daily rows, ${dates[0]} → ${dates[dates.length - 1]}`);
    return true;
  } catch (err) {
    console.error(`[ridership] FAILED: ${(err as Error).message}`);
    console.error('[ridership] Existing cache (if any) left untouched.');
    return false;
  }
}

async function fetchOd(): Promise<boolean> {
  console.log(`[od] streaming ${OD_URL} to disk (large file, do not load into memory)`);
  try {
    const res = await fetch(OD_URL);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const dest = path.join(DATA_DIR, 'rapidrail_2026_daily.csv');
    const tmp = dest + '.part';
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), fs.createWriteStream(tmp));
    fs.renameSync(tmp, dest);
    // Count rows without loading the file into memory.
    let rowCount = 0;
    await new Promise<void>((resolve, reject) => {
      const stream = fs.createReadStream(dest);
      stream.on('data', (chunk: string | Buffer) => {
        const b = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        for (let i = 0; i < b.length; i++) if (b[i] === 10) rowCount++;
      });
      stream.on('end', () => resolve());
      stream.on('error', reject);
    });
    writeMeta({
      od: {
        fetchedAt: new Date().toISOString(),
        url: OD_URL,
        rows: rowCount - 1,
        file: 'rapidrail_2026_daily.csv',
      },
    });
    console.log(`[od] OK, ~${(rowCount - 1).toLocaleString()} rows`);
    return true;
  } catch (err) {
    console.error(`[od] FAILED: ${(err as Error).message}`);
    return false;
  }
}

async function main() {
  const wantOd = process.argv.includes('--od');
  // --if-missing (used by predev): only download what is not cached yet, so
  // `npm run dev` works offline once a first fetch has succeeded.
  if (process.argv.includes('--if-missing')) {
    const haveGtfs = fs.existsSync(path.join(GTFS_DIR, 'routes.txt'));
    const haveGtfsBus = fs.existsSync(path.join(DATA_DIR, 'gtfs-bus', 'routes.txt'));
    const haveRidership = fs.existsSync(path.join(DATA_DIR, 'ridership_headline.json'));
    const results: boolean[] = [];
    if (!haveGtfs) results.push(await fetchGtfs());
    if (!haveGtfsBus) results.push(await fetchGtfsBus());
    if (!haveRidership) results.push(await fetchRidership());
    if (results.length === 0) console.log('[fetch-data] cache present, nothing to do');
    if (results.some((r) => !r)) {
      console.error('[fetch-data] some downloads failed, the app will say so in the UI (rule §0.1); dev server will still start.');
    }
    return; // never block `npm run dev` on network failure
  }
  const results = [await fetchGtfs(), await fetchGtfsBus(), await fetchRidership()];
  if (wantOd) results.push(await fetchOd());
  if (results.every((r) => !r)) {
    console.error('\nAll downloads failed. The app will run but must display');
    console.error('"Unknown, data download failed" in place of real values (rule §0.1).');
    process.exit(1);
  }
  if (results.some((r) => !r)) process.exit(2);
}

main();
