/**
 * Demo seed (§10): a realistic Kelana Jaya line disruption modelled on the
 * real 24 February 2026 incident, a ~90-minute morning delay between
 * Asia Jaya and Taman Bahagia caused by a manually-driven train bottleneck,
 * which prompted a ministerial investigation.
 *
 * Every station name is resolved from the downloaded GTFS feed at seed time,
 * if a name is missing from the feed, seeding fails loudly rather than
 * inventing a station (rule §2.1). Every row is flagged seeded=1 and badged
 * SEEDED in the UI. `npm run seed:clear` removes all of it.
 */
import { getDb, uid } from './db.ts';
import { lineTopology } from './topology.ts';
import { gtfsAvailable } from './gtfs.ts';
import { triageOffline } from './ai/triage.ts';

const LINE = 'kelana-jaya';

function station(nameFragment: string) {
  const topo = lineTopology(LINE);
  if (!topo) throw new Error('GTFS not downloaded, cannot seed without real station names');
  const s = topo.stations.find((x) => x.name.toUpperCase().includes(nameFragment.toUpperCase()));
  if (!s) throw new Error(`Station "${nameFragment}" not found in the real GTFS feed, refusing to invent it`);
  return s;
}

export function isSeeded(): boolean {
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(*) AS n FROM reports WHERE seeded = 1`).get() as { n: number };
  return row.n > 0;
}

export function clearSeed(): void {
  const db = getDb();
  db.prepare(`DELETE FROM room_members WHERE room_id IN (SELECT id FROM rooms WHERE seeded = 1)`).run();
  for (const t of ['reports', 'official_notices', 'incidents', 'users', 'rooms', 'messages', 'push_polls'])
    db.prepare(`DELETE FROM ${t} WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM device_stats WHERE device_id LIKE 'seed-device-%'`).run();
  db.prepare(`DELETE FROM seekers WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM crew_members WHERE crew_id IN (SELECT id FROM crews WHERE seeded = 1)`).run();
  db.prepare(`DELETE FROM crews WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM recurring_trips WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM notifications WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM group_members WHERE group_id IN (SELECT id FROM groups WHERE seeded = 1)`).run();
  db.prepare(`DELETE FROM groups WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM moments WHERE seeded = 1`).run();
  db.prepare(`DELETE FROM room_groups WHERE room_id LIKE 'seed-room-%'`).run();
  console.log('[seed] cleared all seeded rows');
}

export interface SeedReport {
  m: number; // minutes before "now"
  st: { stopId: string; name: string };
  yes: boolean;
  dev: number;
  wait?: string;
  board?: string;
  text?: string;
}

/** The 24-Feb-2026-style scenario, shared by seed and replay. */
export function buildScenario() {
  // --- Real stations on the affected segment (GTFS names, not hardcoded strings) ---
  const asiaJaya = station('ASIA JAYA');
  const tamanJaya = station('TAMAN JAYA');
  const tamanParamount = station('TAMAN PARAMOUNT');
  const tamanBahagia = station('TAMAN BAHAGIA');
  const kelanaJaya = station('KELANA JAYA');
  const universiti = station('UNIVERSITI');
  const klSentral = station('KL SENTRAL');
  const wangsaMaju = station('WANGSA MAJU');

  // ~20 reports over ~25 simulated minutes (§10): NOs early, escalating YESes,
  // a couple of contradictions, free text in EN / BM / Manglish.
  const timeline: SeedReport[] = [
    { m: 25, st: wangsaMaju, yes: false, dev: 0 },
    { m: 24, st: klSentral, yes: false, dev: 1 },
    { m: 22, st: asiaJaya, yes: true, dev: 2, wait: '<5', text: 'train tak gerak lagi ni, dah nak pukul 8' },
    { m: 20, st: asiaJaya, yes: true, dev: 3, wait: '5-15', board: 'yes', text: 'Train stuck at platform, announcement says technical issue' },
    { m: 19, st: wangsaMaju, yes: false, dev: 4 },
    { m: 18, st: tamanParamount, yes: true, dev: 5, wait: '5-15', text: 'walao eh train stop already 10 min, still havent move' },
    { m: 17, st: tamanBahagia, yes: true, dev: 6, wait: '5-15', board: 'full1', text: 'tren rosak kat Taman Bahagia, semua orang kena tunggu' },
    { m: 15, st: asiaJaya, yes: true, dev: 7, wait: '15-30', board: 'full1' },
    { m: 14, st: tamanJaya, yes: true, dev: 8, wait: '5-15', text: 'platform penuh gila, train delay' },
    { m: 13, st: asiaJaya, yes: false, dev: 9, text: 'just boarded, moving slowly but moving' },
    { m: 12, st: tamanParamount, yes: true, dev: 10, wait: '15-30', board: 'full2', text: 'two trains passed, both full sardine, cannot board' },
    { m: 11, st: tamanBahagia, yes: true, dev: 11, wait: '15-30', text: 'driver cakap manual driving, slow gila' },
    { m: 10, st: asiaJaya, yes: true, dev: 2, wait: '15-30', board: 'full2' },
    { m: 9, st: universiti, yes: true, dev: 12, wait: '5-15', text: 'delay jugak kat Universiti, dah 10 minit' },
    { m: 8, st: tamanJaya, yes: true, dev: 8, wait: '15-30', board: 'full1', text: 'still stuck lah, announcement pun takde' },
    { m: 7, st: kelanaJaya, yes: false, dev: 13, text: 'kelana jaya side ok, train came normal' },
    { m: 6, st: asiaJaya, yes: true, dev: 3, wait: '30+', board: 'full2', text: 'Been here half an hour. Getting a Grab quote of RM34, insane' },
    { m: 5, st: tamanParamount, yes: true, dev: 5, wait: '30+', text: 'confirm rosak ni, stesen announce delay 30 minit' },
    { m: 3, st: tamanBahagia, yes: true, dev: 6, wait: '30+', board: 'full2' },
    { m: 2, st: asiaJaya, yes: true, dev: 7, wait: '30+', text: 'masih takde train. memang teruk kj line ni' },
  ];

  const noticeText = `LRT Kelana Jaya Line: Please expect longer travel time from ${tamanBahagia.name} to ${asiaJaya.name} due to technical issue. Trains are moving with delay. We apologise for the inconvenience.`;
  return { timeline, noticeText, noticeM: 4, stations: { asiaJaya, tamanBahagia, tamanParamount, tamanJaya, kelanaJaya } };
}

export function seedScenario(now = Date.now()): void {
  const db = getDb();
  const min = (m: number) => now - m * 60_000;
  const devices = Array.from({ length: 14 }, (_, i) => `seed-device-${i + 1}`);
  const { timeline, noticeText, noticeM, stations } = buildScenario();
  // A fresh demo scenario supersedes any incident state derived from an older
  // run of it (the engine will re-derive everything from the new reports).
  db.prepare(`DELETE FROM incidents WHERE line_id = ?`).run(LINE);
  db.prepare(`DELETE FROM push_polls WHERE line_id = ?`).run(LINE);
  const { asiaJaya, tamanBahagia, tamanParamount, tamanJaya, kelanaJaya } = stations;

  const insReport = db.prepare(
    `INSERT INTO reports (id, device_id, line_id, station_id, station_name, is_delayed, wait_band, could_board, free_text, triage_json, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  for (const r of timeline) {
    insReport.run(
      uid(), devices[r.dev], LINE, r.st.stopId, r.st.name,
      r.yes ? 1 : 0, r.wait ?? null, r.board ?? null, r.text ?? null,
      r.text ? JSON.stringify(triageOffline(r.text)) : null, min(r.m),
    );
  }

  // One OFFICIAL notice arriving late (§10), so "operator silent for N min
  // while commuters reported" is visible. Modelled on @myrapidkl phrasing.
  db.prepare(
    `INSERT INTO official_notices (id, line_id, text, published_at, seeded) VALUES (?, ?, ?, ?, 1)`,
  ).run(uid(), LINE, noticeText, min(noticeM));

  // --- 12 user profiles with varied completeness (§10) ---
  // Fictional people; avatars are emoji (no photo uploads in the prototype).
  const users = [
    { id: 'seed-user-1', full: 'Nurul Syafiqah binti Ahmad', disp: 'Nurul S.', gender: 'woman', avatar: '🧕', phone: '+60121110001', home: 'Kelana Jaya', work: 'Bangsar', lines: ['kelana-jaya'], am: '07:30-08:30', pm: '18:00-19:00', employer: 'Maybank', domain: 'maybank.com', empVerified: 1, lang: 'ms', walk: 400, completed: 6, noShows: 0, ratingSum: 29, ratingCount: 6 },
    { id: 'seed-user-2', full: 'Aiman Rashid bin Osman', disp: 'Aiman R.', gender: 'man', avatar: '👨🏽', phone: '+60121110002', home: 'Taman Paramount', work: 'KL Sentral', lines: ['kelana-jaya'], am: '08:00-09:00', pm: '18:30-19:30', employer: null, domain: null, empVerified: 0, lang: 'en', walk: 600, completed: 3, noShows: 1, ratingSum: 12, ratingCount: 3 },
    { id: 'seed-user-3', full: 'Tan Mei Ling', disp: 'Mei Ling T.', gender: 'woman', avatar: '👩🏻', phone: '+60121110003', home: 'SS2, Petaling Jaya', work: 'Mid Valley area', lines: ['kelana-jaya'], am: '07:45-08:45', pm: '17:45-18:45', employer: 'Gamuda', domain: 'gamuda.com.my', empVerified: 1, lang: 'zh', walk: 300, completed: 8, noShows: 0, ratingSum: 39, ratingCount: 8 },
    { id: 'seed-user-4', full: 'Kavitha Rajendran', disp: 'Kavitha R.', gender: 'woman', avatar: '👩🏾', phone: '+60121110004', home: 'Taman Bahagia', work: 'Damansara Heights', lines: ['kelana-jaya'], am: '07:30-08:30', pm: null, employer: null, domain: null, empVerified: 0, lang: 'ta', walk: 500, completed: 2, noShows: 0, ratingSum: 10, ratingCount: 2 },
    { id: 'seed-user-5', full: 'Muhammad Farid bin Hassan', disp: 'Farid H.', gender: 'man', avatar: '🧔🏽', phone: '+60121110005', home: null, work: null, lines: ['kelana-jaya', 'kajang'], am: null, pm: null, employer: null, domain: null, empVerified: 0, lang: 'ms', walk: null, completed: 0, noShows: 0, ratingSum: 0, ratingCount: 0 },
    { id: 'seed-user-6', full: 'Lim Jia Wei', disp: 'Jia Wei L.', gender: 'man', avatar: '👨🏻', phone: '+60121110006', home: 'Subang Jaya', work: 'Bangsar', lines: ['kelana-jaya'], am: '07:00-08:00', pm: '18:00-19:30', employer: 'Maybank', domain: 'maybank.com', empVerified: 1, lang: 'en', walk: 800, completed: 5, noShows: 1, ratingSum: 21, ratingCount: 5 },
    { id: 'seed-user-7', full: 'Siti Nabila binti Kamal', disp: 'Siti N.', gender: 'woman', avatar: '🧕', phone: '+60121110007', home: 'Wangsa Maju', work: 'KLCC area', lines: ['kelana-jaya'], am: '08:00-09:00', pm: null, employer: null, domain: null, empVerified: 0, lang: 'ms', walk: 400, completed: 1, noShows: 0, ratingSum: 5, ratingCount: 1 },
    { id: 'seed-user-8', full: 'Daniel Ong Wei Sheng', disp: 'Daniel O.', gender: 'man', avatar: '👨🏻‍💼', phone: '+60121110008', home: null, work: 'Mid Valley area', lines: ['kelana-jaya'], am: null, pm: null, employer: null, domain: null, empVerified: 0, lang: 'en', walk: null, completed: 0, noShows: 2, ratingSum: 6, ratingCount: 2 },
    { id: 'seed-user-9', full: 'Priya Menon', disp: 'Priya M.', gender: 'woman', avatar: '👩🏽', phone: '+60121110009', home: 'Asia Jaya area', work: 'Bangsar', lines: ['kelana-jaya'], am: '07:30-08:30', pm: '18:00-19:00', employer: 'CIMB', domain: 'cimb.com', empVerified: 1, lang: 'en', walk: 500, completed: 4, noShows: 0, ratingSum: 19, ratingCount: 4 },
    { id: 'seed-user-10', full: 'Hafiz Anuar bin Ismail', disp: 'Hafiz A.', gender: 'man', avatar: '👨🏽‍💻', phone: '+60121110010', home: 'Kelana Jaya', work: 'KL Sentral', lines: ['kelana-jaya'], am: '08:00-09:00', pm: '17:30-18:30', employer: null, domain: null, empVerified: 0, lang: 'ms', walk: 700, completed: 7, noShows: 0, ratingSum: 33, ratingCount: 7 },
    { id: 'seed-user-11', full: 'Wong Chee Keong', disp: 'Chee Keong W.', gender: 'man', avatar: '👴🏻', phone: '+60121110011', home: null, work: null, lines: [], am: null, pm: null, employer: null, domain: null, empVerified: 0, lang: 'zh', walk: null, completed: 0, noShows: 0, ratingSum: 0, ratingCount: 0 },
    { id: 'seed-user-12', full: 'Aisyah binti Borhan', disp: 'Aisyah B.', gender: 'woman', avatar: '👩🏻‍🎓', phone: '+60121110012', home: 'Taman Jaya area', work: 'Universiti Malaya', lines: ['kelana-jaya'], am: '07:00-08:00', pm: '17:00-18:00', employer: 'Universiti Malaya', domain: 'um.edu.my', empVerified: 1, lang: 'ms', walk: 300, completed: 3, noShows: 0, ratingSum: 15, ratingCount: 3 },
  ];
  const insUser = db.prepare(
    `INSERT INTO users (id, device_id, full_name, display_name, phone, phone_verified, gender, avatar, home_area, work_area, usual_lines, commute_am, commute_pm, employer, employer_domain, employer_verified, language, walk_m, completed_rooms, no_shows, rating_sum, rating_count, bio, interests, music, travel_mood, points, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  // v4 rich profiles (Flyte-style): bio/interests/music/travel mood + points.
  const rich: Record<string, [string, string, string, string, number]> = {
    'seed-user-1': ['Banker by day, baker by weekend', 'baking, K-drama', 'K-pop', 'chatty', 80],
    'seed-user-2': ['Getting to Sentral is my cardio', 'football, FIFA', 'indie rock', 'quiet', 40],
    'seed-user-3': ['Site engineer, early riser', 'hiking', 'Mandopop', 'music', 110],
    'seed-user-4': ['Tamil podcasts on loop', 'podcasts, cooking', 'Kollywood OSTs', 'music', 30],
    'seed-user-5': ['Just trying to reach class', 'gaming', 'lo-fi', 'quiet', 0],
    'seed-user-6': ['Coffee first, talk later', 'specialty coffee', 'jazz', 'quiet', 70],
    'seed-user-7': ['New to KL, learning the lines', 'photography', 'pop', 'chatty', 10],
    'seed-user-8': ['Perpetually 5 minutes late', 'futsal', 'hip hop', 'any', 15],
    'seed-user-9': ['CIMB analyst, Bangsar bound', 'running, brunch', 'Top 40', 'chatty', 60],
    'seed-user-10': ['Two kids, zero patience for delays', 'family, DIY', 'oldies', 'any', 95],
    'seed-user-11': ['Retired, rides for fun', 'chess, kopitiam', 'classic Chinese', 'chatty', 5],
    'seed-user-12': ['Final year at UM', 'debate club', 'indie', 'any', 45],
  };
  users.forEach((u, i) => {
    const r = rich[u.id] ?? ['', '', '', 'any', 0];
    insUser.run(
      u.id, `seed-device-${i + 1}`, u.full, u.disp, u.phone, u.gender, u.avatar,
      u.home, u.work, JSON.stringify(u.lines), u.am, u.pm, u.employer, u.domain,
      u.empVerified, u.lang, u.walk, u.completed, u.noShows, u.ratingSum, u.ratingCount,
      r[0], r[1], r[2], r[3], r[4],
      min(60 * 24 * 30), // profiles created ~a month ago
    );
  });

  // --- 4 carpool rooms in 4 states (§10) ---
  const meeting = (s: { name: string; lat: number; lon: number }) =>
    `Main entrance, ${s.name} station (street level), public, well-lit. Suggested from GTFS coordinates (${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}); the room can change it.`;

  const rooms = [
    { id: 'seed-room-1', origin: asiaJaya, dest: 'Bangsar', type: 'any', status: 'forming', mode: null as string | null, departAt: null as number | null, created: min(9), members: [{ u: 'seed-user-9', size: 1, dest: 'Bangsar', creator: 1 }] },
    { id: 'seed-room-2', origin: tamanParamount, dest: 'KL Sentral area', type: 'any', status: 'forming', mode: null, departAt: null, created: min(14), members: [{ u: 'seed-user-2', size: 1, dest: 'KL Sentral area', creator: 1 }, { u: 'seed-user-10', size: 2, dest: 'KL Sentral area', creator: 0 }] },
    { id: 'seed-room-3', origin: asiaJaya, dest: 'Mid Valley area', type: 'any', status: 'departed', mode: 'now', departAt: min(10), created: min(22), members: [{ u: 'seed-user-3', size: 1, dest: 'Mid Valley area', creator: 1 }, { u: 'seed-user-8', size: 1, dest: 'Mid Valley area', creator: 0 }, { u: 'seed-user-6', size: 2, dest: 'Bangsar', creator: 0 }] },
    { id: 'seed-room-4', origin: tamanBahagia, dest: 'Damansara Heights', type: 'women', status: 'forming', mode: 'at', departAt: now + 20 * 60_000, created: min(12), members: [{ u: 'seed-user-4', size: 1, dest: 'Damansara Heights', creator: 1 }, { u: 'seed-user-1', size: 1, dest: 'Bangsar', creator: 0 }] },
  ];
  const insRoom = db.prepare(
    `INSERT INTO rooms (id, line_id, origin_station_id, origin_station_name, dest_area, room_type, status, depart_mode, depart_at, meeting_point, created_at, expires_at, closed_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  const insMember = db.prepare(
    `INSERT INTO room_members (room_id, user_id, group_size, dest_area, joined_at, is_creator) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const r of rooms) {
    insRoom.run(
      r.id, LINE, r.origin.stopId, r.origin.name, r.dest, r.type, r.status,
      r.mode, r.departAt, meeting(r.origin), r.created, r.created + 90 * 60_000,
      r.status === 'departed' ? min(10) : null,
    );
    r.members.forEach((m, i) => insMember.run(r.id, m.u, m.size, m.dest, r.created + i * 2 * 60_000, m.creator));
  }

  // Seeded seekers, stranded people not yet in a room, so the Tinder deck has
  // real cards on first run. Varied trust profiles so ranking is visible:
  // Daniel (2 no-shows) should rank below Siti/Aisyah despite similar geometry.
  const seekers = [
    { u: 'seed-user-5', st: asiaJaya, dest: 'KL Sentral area', size: 1 },
    { u: 'seed-user-7', st: tamanParamount, dest: 'KLCC area', size: 1 },
    { u: 'seed-user-8', st: asiaJaya, dest: 'Mid Valley area', size: 1 },
    { u: 'seed-user-12', st: tamanJaya, dest: 'Bangsar', size: 2 },
  ];
  const insSeeker = db.prepare(
    `INSERT INTO seekers (user_id, line_id, station_id, station_name, dest_area, group_size, room_pref, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, 'any', ?, 1)`,
  );
  for (const s of seekers) insSeeker.run(s.u, LINE, s.st.stopId, s.st.name, s.dest, s.size, min(8));

  // --- v3 Regular mode seed (§10): recurring trips, a crew of 3, 2 regular rooms ---
  const insRt = db.prepare(
    `INSERT INTO recurring_trips (id, user_id, line_id, origin_station_id, origin_station_name, dest_area, days, window_start, window_end, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  const rts: [string, { stopId: string; name: string }, string, string, string, string][] = [
    ['seed-user-1', kelanaJaya, 'Bangsar', '12345', '07:45', '08:15'],
    ['seed-user-9', asiaJaya, 'Bangsar', '12345', '07:30', '08:15'],
    ['seed-user-6', kelanaJaya, 'Bangsar', '1235', '07:45', '08:30'],
    ['seed-user-10', kelanaJaya, 'KL Sentral area', '12345', '08:00', '08:45'],
    ['seed-user-2', tamanParamount, 'KL Sentral area', '12345', '08:00', '09:00'],
    ['seed-user-12', tamanJaya, 'Bangsar', '12345', '07:00', '08:00'],
  ];
  for (const [u, st, dest, days, ws, we] of rts) insRt.run(uid(), u, LINE, st.stopId, st.name, dest, days, ws, we, min(60 * 24 * 20));

  // The existing crew of 3 (v3 §10), Nurul, Priya, Jia Wei ride to Bangsar together.
  db.prepare(`INSERT INTO crews (id, name, line_id, dest_area, created_at, seeded) VALUES ('seed-crew-1', 'Crew to Bangsar', ?, 'Bangsar', ?, 1)`).run(LINE, min(60 * 24 * 10));
  const insCm = db.prepare(`INSERT INTO crew_members (crew_id, user_id) VALUES ('seed-crew-1', ?)`);
  for (const u of ['seed-user-1', 'seed-user-9', 'seed-user-6']) insCm.run(u);

  // Two REGULAR-mode rooms: one confirmed crew for tomorrow morning, one forming.
  const tomorrow = new Date(now + 86_400_000);
  tomorrow.setHours(8, 0, 0, 0);
  insRoom.run(
    'seed-room-5', LINE, kelanaJaya.stopId, kelanaJaya.name, 'Bangsar', 'any', 'forming',
    'at', tomorrow.getTime(), meeting(kelanaJaya), min(60 * 12), tomorrow.getTime() + 90 * 60_000, null,
  );
  db.prepare(`UPDATE rooms SET mode = 'regular' WHERE id IN ('seed-room-5', 'seed-room-6')`).run();
  insMember.run('seed-room-5', 'seed-user-1', 1, 'Bangsar', min(60 * 12), 1);
  insMember.run('seed-room-5', 'seed-user-9', 1, 'Bangsar', min(60 * 11), 0);
  insMember.run('seed-room-5', 'seed-user-6', 1, 'Bangsar', min(60 * 10), 0);
  insRoom.run(
    'seed-room-6', LINE, tamanParamount.stopId, tamanParamount.name, 'KL Sentral area', 'any', 'forming',
    'at', tomorrow.getTime() + 30 * 60_000, meeting(tamanParamount), min(60 * 6), tomorrow.getTime() + 120 * 60_000, null,
  );
  db.prepare(`UPDATE rooms SET mode = 'regular' WHERE id = 'seed-room-6'`).run();
  insMember.run('seed-room-6', 'seed-user-2', 1, 'KL Sentral area', min(60 * 6), 1);
  insMember.run('seed-room-6', 'seed-user-10', 2, 'KL Sentral area', min(60 * 5), 0);

  // --- v4 §10: 4 seeded groups with active feeds ---
  const insGroup = db.prepare(
    `INSERT INTO groups (id, name, type, description, domain, line_id, event_ends_at, status, created_at, seeded)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, 1)`,
  );
  insGroup.run('seed-group-campus', 'Universiti Malaya', 'campus', 'UM students and staff, verified @um.edu.my', 'um.edu.my', null, null, min(60 * 24 * 25));
  insGroup.run('seed-group-employer', 'Maybank Menara', 'employer', 'Maybank HQ commuters, verified @maybank.com', 'maybank.com', null, null, min(60 * 24 * 22));
  insGroup.run('seed-group-hood', 'Kelana Jaya residents', 'neighbourhood', 'Open to KJ-area residents; rated members only.', null, null, null, min(60 * 24 * 20));
  insGroup.run('seed-group-event', 'Merdeka concert, Bukit Jalil', 'event', 'Time-boxed: auto-archives after the concert (31 Aug).', null, null, now + 12 * 86_400_000, min(60 * 24 * 5));
  const insGm = db.prepare(`INSERT INTO group_members (group_id, user_id, joined_at, domain_verified) VALUES (?, ?, ?, ?)`);
  for (const [g, u, v] of [
    ['seed-group-campus', 'seed-user-12', 1], ['seed-group-campus', 'seed-user-5', 0], ['seed-group-campus', 'seed-user-7', 0],
    ['seed-group-employer', 'seed-user-1', 1], ['seed-group-employer', 'seed-user-6', 1],
    ['seed-group-hood', 'seed-user-1', 0], ['seed-group-hood', 'seed-user-10', 0], ['seed-group-hood', 'seed-user-3', 0], ['seed-group-hood', 'seed-user-9', 0], ['seed-group-hood', 'seed-user-2', 0],
    ['seed-group-event', 'seed-user-2', 0], ['seed-group-event', 'seed-user-8', 0], ['seed-group-event', 'seed-user-11', 0], ['seed-group-event', 'seed-user-4', 0],
  ] as [string, string, number][]) insGm.run(g, u, min(60 * 24 * 5), v);

  // Feed rides: tag seeded rooms into groups so every group's feed is live.
  // room_groups is the visibility join (a ride can reach several groups).
  const insRg = db.prepare(`INSERT OR IGNORE INTO room_groups (room_id, group_id) VALUES (?, ?)`);
  for (const [room, group] of [
    ['seed-room-1', 'seed-group-hood'], ['seed-room-2', 'seed-group-hood'], ['seed-room-3', 'seed-group-hood'],
    ['seed-room-5', 'seed-group-employer'], ['seed-room-6', 'seed-group-campus'], ['seed-room-7', 'seed-group-event'],
  ] as [string, string][]) insRg.run(room, group);

  db.prepare(`UPDATE rooms SET group_id = 'seed-group-hood' WHERE id IN ('seed-room-1', 'seed-room-2')`).run();
  db.prepare(`UPDATE rooms SET group_id = 'seed-group-employer' WHERE id = 'seed-room-5'`).run();
  db.prepare(`UPDATE rooms SET group_id = 'seed-group-campus' WHERE id = 'seed-room-6'`).run();
  // Event-group ride: to the concert, forming.
  insRoom.run(
    'seed-room-7', LINE, kelanaJaya.stopId, kelanaJaya.name, 'Bukit Jalil (concert)', 'any', 'forming',
    'at', now + 6 * 3600_000, meeting(kelanaJaya), min(45), now + 7 * 3600_000, null,
  );
  db.prepare(`UPDATE rooms SET group_id = 'seed-group-event' WHERE id = 'seed-room-7'`).run();
  insMember.run('seed-room-7', 'seed-user-2', 1, 'Bukit Jalil (concert)', min(45), 1);
  insMember.run('seed-room-7', 'seed-user-8', 1, 'Bukit Jalil (concert)', min(40), 0);

  // Moments (v4): the departed room becomes a memory in the neighbourhood feed.
  db.prepare(`UPDATE rooms SET group_id = 'seed-group-hood' WHERE id = 'seed-room-3'`).run();
  const insMoment = db.prepare(`INSERT INTO moments (id, room_id, group_id, user_id, text, created_at, seeded) VALUES (?, ?, ?, ?, ?, ?, 1)`);
  insMoment.run(uid(), 'seed-room-3', 'seed-group-hood', 'seed-user-3', 'Made it to Mid Valley in 25 min, thanks korang! 🚗💨', min(5));
  insMoment.run(uid(), 'seed-room-3', 'seed-group-hood', 'seed-user-8', 'cheaper than my morning kopi. same time tomorrow?', min(3));

  console.log(`[seed] scenario seeded: ${timeline.length} reports, 1 official notice, ${users.length} users, 7 rooms, 4 groups`);
}

/** Auto-seed on first run so the app looks alive (§10), skipped once real data exists. */
/** True when the demo has aged out (its forming rooms expired), so it no longer plays. */
export function seedIsStale(now = Date.now()): boolean {
  const db = getDb();
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM rooms WHERE seeded = 1 AND mode = 'now' AND expires_at > ?`)
    .get(now) as { n: number };
  const any = db.prepare(`SELECT COUNT(*) AS n FROM rooms WHERE seeded = 1`).get() as { n: number };
  return any.n > 0 && row.n === 0;
}

export function ensureSeeded(): void {
  if (process.env.SAMPAI_NO_SEED === '1') return;
  if (!gtfsAvailable()) return; // cannot seed real station names without the feed
  const db = getDb();
  const any = db.prepare(`SELECT COUNT(*) AS n FROM reports`).get() as { n: number };
  if (any.n === 0) {
    seedScenario();
    return;
  }
  // A demo that has aged past its 90-minute rooms cannot play: re-stamp it.
  if (seedIsStale()) {
    clearSeed();
    seedScenario();
  }
}
