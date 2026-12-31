import { sql } from "drizzle-orm";
import { integer, primaryKey, sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";

// All ids are text UUIDs (crypto.randomUUID). Times are ISO-8601 UTC text.
// There is deliberately no baker column anywhere: baker credits are never shown.

export const contest = sqliteTable(
  "contest",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    // UTC instant. 2026: end of 12/31 Pacific = 2027-01-01T07:59:59Z.
    closesAt: text("closes_at").notNull(),
    isCurrent: integer("is_current").notNull().default(0),
    // Set by the hourly closing job. Write rejection does not depend on it.
    closedAt: text("closed_at"),
    // Set by the 30-day cleanup once names and hashes are blanked.
    purgedAt: text("purged_at"),
    // R2 key of the host-supplied music file (null = synthesized carols only).
    musicKey: text("music_key"),
    // Bumped on every ballot write so every results payload carries a comparable version.
    resultsVersion: integer("results_version").notNull().default(0),
    createdAt: text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  },
  (t) => [uniqueIndex("contest_slug_uq").on(t.slug)],
);

export const cookie = sqliteTable(
  "cookie",
  {
    id: text("id").primaryKey(),
    contestId: text("contest_id")
      .notNull()
      .references(() => contest.id, { onDelete: "cascade" }),
    // Stable slug from the seed file. Renames change `name`, never `key`.
    key: text("key").notNull(),
    grp: text("grp", { enum: ["classic", "newcomer"] }).notNull(),
    name: text("name").notNull(),
    photoKey: text("photo_key"),
    // One short line shown under the name on the ballot. Comes from the seed file.
    description: text("description").notNull().default(""),
    // Not shipped to every household: shown with a note, and (for newcomers) optional to rate.
    limited: integer("limited", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [uniqueIndex("cookie_contest_key_uq").on(t.contestId, t.key), uniqueIndex("cookie_contest_name_uq").on(t.contestId, t.name)],
);

export const voter = sqliteTable(
  "voter",
  {
    id: text("id").primaryKey(),
    contestId: text("contest_id")
      .notNull()
      .references(() => contest.id, { onDelete: "cascade" }),
    // Personal columns are nullable so the 30-day cleanup can blank them
    // while the vote rows (and therefore the totals) survive.
    nameDisplay: text("name_display"),
    nameNorm: text("name_norm"),
    deviceHash: text("device_hash"),
    ipHash: text("ip_hash"),
    recoveryHash: text("recovery_hash"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  // Names are not unique: different people on different devices can share one.
  (t) => [index("voter_contest_name_idx").on(t.contestId, t.nameNorm), index("voter_recovery_idx").on(t.recoveryHash)],
);

export const vote = sqliteTable(
  "vote",
  {
    voterId: text("voter_id")
      .notNull()
      .references(() => voter.id, { onDelete: "cascade" }),
    cookieId: text("cookie_id")
      .notNull()
      .references(() => cookie.id, { onDelete: "cascade" }),
    choice: text("choice", { enum: ["top", "bottom", "keep", "trash", "na"] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.voterId, t.cookieId] }), index("vote_cookie_idx").on(t.cookieId)],
);

export const resultSnapshot = sqliteTable("result_snapshot", {
  contestId: text("contest_id")
    .primaryKey()
    .references(() => contest.id, { onDelete: "cascade" }),
  resultsJson: text("results_json").notNull(),
  createdAt: text("created_at").notNull(),
});

export const verdictCache = sqliteTable(
  "verdict_cache",
  {
    contestId: text("contest_id")
      .notNull()
      .references(() => contest.id, { onDelete: "cascade" }),
    listId: text("list_id", { enum: ["classics_nice", "classics_naughty", "newcomers_nice", "newcomers_naughty"] }).notNull(),
    inputHash: text("input_hash").notNull(),
    text: text("text").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.contestId, t.listId] })],
);

// Fixed one-hour windows of write counts per hashed IP. Raw IPs are never stored.
// Cleared by the closing job along with voter.ip_hash.
export const rateLimit = sqliteTable(
  "rate_limit",
  {
    kind: text("kind").notNull(),
    ipHash: text("ip_hash").notNull(),
    windowStart: text("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.kind, t.ipHash, t.windowStart] })],
);

// ---- Reindeer Run (the mini game) ----
// A run is opened by the server when a game starts (so the server owns the start time) and closed once
// by the finish call, which makes every score single-use and lets the server check it against the clock.
export const runSession = sqliteTable(
  "run_session",
  {
    id: text("id").primaryKey(),
    contestId: text("contest_id")
      .notNull()
      .references(() => contest.id, { onDelete: "cascade" }),
    voterId: text("voter_id")
      .notNull()
      .references(() => voter.id, { onDelete: "cascade" }),
    mode: text("mode", { enum: ["beginner", "normal", "insane"] }).notNull().default("normal"),
    startedAt: text("started_at").notNull(),
    finishedAt: text("finished_at"),
  },
  (t) => [index("run_session_started_idx").on(t.startedAt)],
);

// One row per voter per mode: their best cookie count and best distance (from any runs). Names come from the voter row.
export const runBest = sqliteTable(
  "run_best",
  {
    voterId: text("voter_id")
      .notNull()
      .references(() => voter.id, { onDelete: "cascade" }),
    mode: text("mode", { enum: ["beginner", "normal", "insane"] }).notNull().default("normal"),
    contestId: text("contest_id")
      .notNull()
      .references(() => contest.id, { onDelete: "cascade" }),
    bestCookies: integer("best_cookies").notNull().default(0),
    bestMeters: integer("best_meters").notNull().default(0),
    // When each best was set: the earlier one wins a tie.
    cookiesAt: text("cookies_at").notNull(),
    metersAt: text("meters_at").notNull(),
    plays: integer("plays").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.voterId, t.mode] }),
    index("run_best_cookies_idx").on(t.contestId, t.mode, t.bestCookies),
    index("run_best_meters_idx").on(t.contestId, t.mode, t.bestMeters),
  ],
);

// The secret /FMK game. Each row is one finished round: three cookies, one per door verdict.
// Kept apart from ballots, so it never touches the real vote.
export const fmkPlay = sqliteTable(
  "fmk_play",
  {
    id: text("id").primaryKey(),
    contestId: text("contest_id")
      .notNull()
      .references(() => contest.id, { onDelete: "cascade" }),
    // Optional contestant name; null shows as "Mystery contestant".
    name: text("name"),
    fuckId: text("fuck_id")
      .notNull()
      .references(() => cookie.id, { onDelete: "cascade" }),
    marryId: text("marry_id")
      .notNull()
      .references(() => cookie.id, { onDelete: "cascade" }),
    killId: text("kill_id")
      .notNull()
      .references(() => cookie.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("fmk_play_contest_idx").on(t.contestId, t.createdAt)],
);

// What each device looked at or found (page visits and Easter eggs), for the private /admin table.
// Keyed by the same SHA-256 device hash as voter.device_hash, so it lines up with that device's ballots.
// Event ids come from src/shared/track.ts. Cleared along with voter.device_hash by the 30-day cleanup.
export const activity = sqliteTable(
  "activity",
  {
    deviceHash: text("device_hash").notNull(),
    event: text("event").notNull(),
    count: integer("count").notNull().default(0),
    firstAt: text("first_at").notNull(),
    lastAt: text("last_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.deviceHash, t.event] })],
);
