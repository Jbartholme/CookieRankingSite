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
    // UTC instant. 2026: end of 12/26 Pacific = 2026-12-27T07:59:59Z.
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
  // SQLite allows many NULLs under a unique index, so purged rows do not collide.
  (t) => [uniqueIndex("voter_contest_name_uq").on(t.contestId, t.nameNorm), index("voter_recovery_idx").on(t.recoveryHash)],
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
    choice: text("choice", { enum: ["top", "bottom", "keep", "trash"] }).notNull(),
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
