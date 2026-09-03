/**
 * Local-first persistence via Node's built-in `node:sqlite` (zero native deps).
 * The DB lives at data/sampai.db and survives restarts. A globalThis singleton
 * keeps one handle across Next.js dev hot reloads.
 *
 * PDPA posture (§8): precise coordinates are never stored anywhere in this
 * schema, reports carry a station ID resolved on the device. Retention jobs
 * (see lib/retention.ts, build step 5) purge room chat 24h after close and
 * device IDs from reports after 90 days.
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = path.join(process.cwd(), 'data', 'sampai.db');

function open(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,          -- random UUID from local storage; purged after 90 days (PDPA)
      line_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      station_name TEXT NOT NULL,
      is_delayed INTEGER NOT NULL,      -- 1 = YES, 0 = NO (negative reports are first-class evidence)
      wait_band TEXT,                   -- '<5' | '5-15' | '15-30' | '30+'
      could_board TEXT,                 -- 'yes' | 'full1' | 'full2' (crowding, data no official feed carries)
      free_text TEXT,
      triage_json TEXT,                 -- AI-2 structured extraction
      created_at INTEGER NOT NULL,      -- unix ms, SERVER-side (client clocks can't poison clustering)
      seeded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_reports_line_time ON reports(line_id, created_at);

    CREATE TABLE IF NOT EXISTS official_notices (
      id TEXT PRIMARY KEY,
      line_id TEXT NOT NULL,
      text TEXT NOT NULL,
      published_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    -- Incident log: every status transition the clustering engine produces.
    -- This table IS "our measured record" on the Record screen.
    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      line_id TEXT NOT NULL,
      status TEXT NOT NULL,             -- 'reports-coming-in' | 'confirmed' | 'recovering' | 'resolved'
      confidence REAL,
      explanation TEXT,
      method TEXT,                      -- 'dbscan' | 'baseline'
      station_from TEXT,
      station_to TEXT,
      cause TEXT,
      summary_en TEXT,
      summary_ms TEXT,
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      resolved_at INTEGER,
      seeded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_incidents_line ON incidents(line_id, started_at);

    -- Tier 1+ identity (§8). full_name is NEVER exposed by any API that serves
    -- other users, it exists for accountability (harassment report / police
    -- request) and nothing else.
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      device_id TEXT,
      full_name TEXT,
      display_name TEXT NOT NULL,
      phone TEXT,
      phone_verified INTEGER NOT NULL DEFAULT 0,
      gender TEXT,                      -- 'woman' | 'man' | 'other', SELF-DECLARED, see §7.7
      avatar TEXT,                      -- emoji avatar (no photo uploads in this prototype)
      home_area TEXT,                   -- district/neighbourhood ONLY, never an address
      work_area TEXT,
      usual_lines TEXT,                 -- JSON array of line ids
      commute_am TEXT,                  -- e.g. '07:30-09:00'
      commute_pm TEXT,
      employer TEXT,
      employer_domain TEXT,
      employer_verified INTEGER NOT NULL DEFAULT 0,
      language TEXT,                    -- 'ms' | 'en' | 'zh' | 'ta'
      bio TEXT,                         -- v4 rich profile (Flyte-style)
      interests TEXT,
      music TEXT,
      travel_mood TEXT,                 -- 'chatty' | 'quiet' | 'music' | 'any', soft preference only
      points INTEGER NOT NULL DEFAULT 0,
      last_seen_at INTEGER,             -- presence: "is this person online right now
      walk_m INTEGER,                   -- willing-to-walk radius, 0-800
      completed_rooms INTEGER NOT NULL DEFAULT 0,
      no_shows INTEGER NOT NULL DEFAULT 0,
      rating_sum INTEGER NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      line_id TEXT NOT NULL,
      origin_station_id TEXT NOT NULL,
      origin_station_name TEXT NOT NULL,
      dest_area TEXT NOT NULL,          -- AREA granularity, never an address
      room_type TEXT NOT NULL DEFAULT 'any',  -- 'any' | 'women' | 'employer'
      employer_domain TEXT,
      status TEXT NOT NULL DEFAULT 'forming', -- 'forming' | 'departing' | 'departed' | 'dissolved' | 'expired'
      mode TEXT NOT NULL DEFAULT 'now',       -- 'now' (urgent one-off) | 'regular' (recurring crew ride)
      group_id TEXT,                          -- v4: ride posted into a group; feed-visible to members only
      depart_mode TEXT,                 -- 'now' | 'at'
      depart_at INTEGER,
      depart_proposed_at INTEGER,
      meeting_point TEXT,               -- suggested, room can change; derived from GTFS coords
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,      -- created_at + 90 min, enforced
      closed_at INTEGER,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS room_members (
      room_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      group_size INTEGER NOT NULL DEFAULT 1,
      dest_area TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      is_creator INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room_id, created_at);

    -- Tinder-style mutual accept (§7.4): a match forms only when both sides accept.
    CREATE TABLE IF NOT EXISTS match_decisions (
      seeker_id TEXT NOT NULL,          -- user making the decision
      candidate_id TEXT NOT NULL,       -- user (or room) being decided on
      room_id TEXT,
      decision TEXT NOT NULL,           -- 'accept' | 'skip'
      created_at INTEGER NOT NULL,
      PRIMARY KEY (seeker_id, candidate_id)
    );

    -- The "AI notices, then asks" loop (§6.3): each triggered push poll is logged.
    CREATE TABLE IF NOT EXISTS push_polls (
      id TEXT PRIMARY KEY,
      line_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      triggered_at INTEGER NOT NULL,
      target_user_ids TEXT NOT NULL,    -- JSON array
      seeded INTEGER NOT NULL DEFAULT 0
    );

    -- Granular consent (§8), separate opt-ins, per device.
    CREATE TABLE IF NOT EXISTS consents (
      device_id TEXT NOT NULL,
      consent_key TEXT NOT NULL,        -- 'profile' | 'location' | 'history'
      granted INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (device_id, consent_key)
    );

    -- Rate limiting + reporter reliability (anti-abuse, §6.2).
    CREATE TABLE IF NOT EXISTS device_stats (
      device_id TEXT PRIMARY KEY,
      last_report_at INTEGER,
      reports_today INTEGER NOT NULL DEFAULT 0,
      today TEXT,
      agreements INTEGER NOT NULL DEFAULT 0,
      disagreements INTEGER NOT NULL DEFAULT 0
    );

    -- Groups (v4 §7.1b, borrowed from Flyte): the trust primitive. A ride is
    -- posted INTO a group and its feed is visible to members only.
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,               -- 'campus' | 'employer' | 'neighbourhood' | 'line' | 'event'
      description TEXT,
      domain TEXT,                      -- verified email domain for campus/employer
      line_id TEXT,                     -- for auto 'line regulars' groups
      event_ends_at INTEGER,            -- event groups are time-boxed, auto-archive after
      status TEXT NOT NULL DEFAULT 'pending', -- 'pending' (admin review, Flyte-style vetting) | 'active' | 'archived'
      created_by TEXT,
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS group_members (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      domain_verified INTEGER NOT NULL DEFAULT 0, -- email-domain check passed (campus/employer)
      PRIMARY KEY (group_id, user_id)
    );

    -- A ride is visible to every group its creator belongs to (one row each).
    CREATE TABLE IF NOT EXISTS room_groups (
      room_id TEXT NOT NULL,
      group_id TEXT NOT NULL,
      PRIMARY KEY (room_id, group_id)
    );

    -- Moments (v4 §7.1b): the post-ride layer, rides become memories.
    CREATE TABLE IF NOT EXISTS moments (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      group_id TEXT,
      user_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    -- Pending email-domain verifications (demo inbox, no SMTP in prototype).
    CREATE TABLE IF NOT EXISTS email_verifications (
      user_id TEXT NOT NULL,
      group_id TEXT NOT NULL,
      email TEXT NOT NULL,
      code TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, group_id)
    );

    -- Regular mode (v3 §7.2A): saved recurring commutes, the backbone of the
    -- daily-habit side. days is a string of ISO weekday digits ('12345').
    CREATE TABLE IF NOT EXISTS recurring_trips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      line_id TEXT NOT NULL,
      origin_station_id TEXT NOT NULL,
      origin_station_name TEXT NOT NULL,
      dest_area TEXT NOT NULL,
      days TEXT NOT NULL DEFAULT '12345',
      window_start TEXT NOT NULL,        -- 'HH:MM'
      window_end TEXT NOT NULL,
      paused INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    -- My crew (v3 §7.2): people you have successfully carpooled with.
    -- A crew is created automatically when a room departs with 2+ members.
    CREATE TABLE IF NOT EXISTS crews (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      line_id TEXT,
      dest_area TEXT,
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS crew_members (
      crew_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      PRIMARY KEY (crew_id, user_id)
    );

    -- In-app notifications (surge push §7.2, crew confirmations §7.2A).
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,               -- 'surge' | 'crew-confirmed'
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      room_id TEXT,
      created_at INTEGER NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    -- Active carpool seekers (answered the three questions, not yet in a room).
    CREATE TABLE IF NOT EXISTS seekers (
      user_id TEXT PRIMARY KEY,
      line_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      station_name TEXT NOT NULL,
      dest_area TEXT NOT NULL,
      group_size INTEGER NOT NULL DEFAULT 1,
      room_pref TEXT NOT NULL DEFAULT 'any',   -- 'any' | 'women'
      created_at INTEGER NOT NULL,
      seeded INTEGER NOT NULL DEFAULT 0
    );

    -- Demo OTPs (no SMS provider in the prototype, the code is shown in the
    -- UI, clearly labelled. Verification logic is identical to production.)
    CREATE TABLE IF NOT EXISTS otps (
      device_id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      code TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ratings (
      room_id TEXT NOT NULL,
      from_user TEXT NOT NULL,
      to_user TEXT NOT NULL,
      stars INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (room_id, from_user, to_user)
    );

    CREATE TABLE IF NOT EXISTS abuse_reports (
      id TEXT PRIMARY KEY,
      room_id TEXT,
      from_user TEXT NOT NULL,
      about_user TEXT NOT NULL,
      reason TEXT,
      created_at INTEGER NOT NULL
    );
  `);
  return db;
}

const g = globalThis as unknown as { __sampaiDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (!g.__sampaiDb) g.__sampaiDb = open();
  return g.__sampaiDb;
}

export function uid(): string {
  return crypto.randomUUID();
}
