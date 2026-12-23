import { leadersKey, listLeaders } from "./results";
import { safeVerdict } from "./verdict-check";
import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { byName } from "../../shared/normalize";
import type { CookieDto, ListId, ResultsDto } from "../../shared/types";
import { computeResults, type Tally } from "./results";

export type Db = ReturnType<typeof getDb>;
export const getDb = (d1: D1Database) => drizzle(d1, { schema });

export type ContestRow = typeof schema.contest.$inferSelect;

export async function getCurrentContest(db: Db): Promise<ContestRow | null> {
  const row = await db.select().from(schema.contest).where(eq(schema.contest.isCurrent, 1)).orderBy(asc(schema.contest.createdAt)).get();
  return row ?? null;
}

/**
 * Voting is open through the whole final second: closes_at is 23:59:59 Pacific,
 * so 23:59:59.9 still counts and 00:00:00 the next day does not.
 * This check runs on every write and never depends on the closing job.
 */
export function isOpen(contest: Pick<ContestRow, "closesAt">, now: Date): boolean {
  return now.getTime() < Date.parse(contest.closesAt) + 1000;
}

export const photoUrl = (key: string | null) => (key ? `/img/${key}` : null);

/** Cookies A to Z within each group, Classics first. Never includes anything about bakers. */
export async function getCookies(db: Db, contestId: string): Promise<CookieDto[]> {
  const rows = await db.select().from(schema.cookie).where(eq(schema.cookie.contestId, contestId)).all();
  const dto = rows.map((r) => ({ id: r.id, grp: r.grp, name: r.name, description: r.description, photoUrl: photoUrl(r.photoKey), limited: !!r.limited }));
  return [...dto.filter((c) => c.grp === "classic").sort(byName), ...dto.filter((c) => c.grp === "newcomer").sort(byName)];
}

export async function getTallies(d1: D1Database, contestId: string): Promise<{ tallies: Map<string, Tally>; ballots: number }> {
  // Hand-written SQL: one pass over the vote rows. Leading commas, AS aliases (SQLite has no `Name = expr`).
  const { results } = await d1
    .prepare(
      `SELECT v.cookie_id AS cookie_id
            , SUM(CASE WHEN v.choice = 'top' THEN 1 ELSE 0 END) AS top
            , SUM(CASE WHEN v.choice = 'bottom' THEN 1 ELSE 0 END) AS bottom
            , SUM(CASE WHEN v.choice = 'keep' THEN 1 ELSE 0 END) AS keep
            , SUM(CASE WHEN v.choice = 'trash' THEN 1 ELSE 0 END) AS trash
         FROM vote AS v
         JOIN voter AS vr ON vr.id = v.voter_id
        WHERE vr.contest_id = ?
        GROUP BY v.cookie_id`,
    )
    .bind(contestId)
    .all<{ cookie_id: string; top: number; bottom: number; keep: number; trash: number }>();
  const ballotsRow = await d1.prepare(`SELECT COUNT(*) AS n FROM voter WHERE contest_id = ?`).bind(contestId).first<{ n: number }>();
  const tallies = new Map<string, Tally>();
  for (const r of results) tallies.set(r.cookie_id, { top: r.top, bottom: r.bottom, keep: r.keep, trash: r.trash });
  return { tallies, ballots: ballotsRow?.n ?? 0 };
}

export async function getVerdicts(db: Db, contestId: string) {
  const rows = await db.select().from(schema.verdictCache).where(eq(schema.verdictCache.contestId, contestId)).all();
  return rows;
}

/** Live results straight from D1 (no snapshot, no cache). Verdicts are whatever is cached right now. */
export async function computeLiveResults(env: { DB: D1Database }, contest: ContestRow, now: Date): Promise<ResultsDto> {
  const db = getDb(env.DB);
  const [cookies, { tallies, ballots }, cached, fresh] = await Promise.all([
    getCookies(db, contest.id),
    getTallies(env.DB, contest.id),
    getVerdicts(db, contest.id),
    // Re-read the version so a cached contest row can't make a payload look older than it is.
    db.select({ v: schema.contest.resultsVersion }).from(schema.contest).where(eq(schema.contest.id, contest.id)).get(),
  ]);
  const base = computeResults({
    cookies,
    tallies,
    ballots,
    version: fresh?.v ?? contest.resultsVersion,
    status: isOpen(contest, now) ? "open" : "closed",
  });
  return withVerdicts(base, cached);
}

export const EMPTY_LIST_VERDICT = "Santa found nobody to put here yet.";

/** Fills verdicts: a fixed line for empty lists, otherwise the cached line if it still matches the list. */
export function withVerdicts(
  r: ResultsDto,
  cached: { listId: ListId; inputHash: string; text: string }[],
  hashes?: Partial<Record<ListId, string>>,
): ResultsDto {
  const lists: Record<ListId, unknown[]> = {
    classics_nice: r.classics.nice,
    classics_naughty: r.classics.naughty,
    newcomers_nice: r.newcomers.nice,
    newcomers_naughty: r.newcomers.naughty,
  };
  const verdicts = { ...r.verdicts };
  const names = listLeaders(r);
  const allCookies = [...r.classics.all, ...r.newcomers.all].map((c) => c.name);
  for (const id of Object.keys(lists) as ListId[]) {
    if (lists[id]!.length === 0) {
      verdicts[id] = EMPTY_LIST_VERDICT;
      continue;
    }
    // A cached line is shown only while the podium it was written for is still the podium, and only
    // if it names nothing but those cookies. Otherwise a plain line built from the current podium
    // is shown, so the text always matches the cookies on top (a new joke follows within minutes).
    const key = hashes?.[id] ?? leadersKey(names[id]);
    const hit = cached.find((c) => c.listId === id && c.inputHash === key);
    verdicts[id] = safeVerdict(id, hit?.text ?? null, names[id], allCookies);
  }
  return { ...r, verdicts };
}

export async function getSnapshot(db: Db, contestId: string): Promise<ResultsDto | null> {
  const row = await db.select().from(schema.resultSnapshot).where(eq(schema.resultSnapshot.contestId, contestId)).get();
  return row ? (JSON.parse(row.resultsJson) as ResultsDto) : null;
}

/** Voters in this contest out of a list of ids (from the device cookie). */
export async function ownedVoterIds(db: Db, contestId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: schema.voter.id })
    .from(schema.voter)
    .where(and(eq(schema.voter.contestId, contestId), sql`${schema.voter.id} IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`))
    .all();
  const found = new Set(rows.map((r) => r.id));
  return ids.filter((i) => found.has(i));
}
