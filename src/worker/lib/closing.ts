import type { Env } from "../env";
import { computeLiveResults, getCurrentContest, getDb, isOpen } from "./data";
import { invalidateResultsCache, roomFor } from "./service";

export const PURGE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export interface ClosingReport {
  closed: boolean;
  purged: boolean;
}

/**
 * The hourly cron job. Idempotent: each step runs once, guarded by closed_at / purged_at.
 * Rejecting writes after close never depends on this job (see isOpen), so a late or missed run
 * can't reopen voting.
 */
export async function runClosingJob(env: Env, now: Date): Promise<ClosingReport> {
  const db = getDb(env.DB);
  const contest = await getCurrentContest(db);
  const report: ClosingReport = { closed: false, purged: false };
  if (!contest) return report;
  const nowIso = now.toISOString();

  // 1. Freeze the final results once voting is over.
  if (!isOpen(contest, now) && !contest.closedAt) {
    const results = { ...(await computeLiveResults(env, contest, now)), status: "closed" as const, final: true };
    // One batch: snapshot, forget IPs (voter rows and rate-limit rows), mark closed.
    // `closed_at IS NULL` in the UPDATE keeps a second overlapping run from doing it twice.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO result_snapshot (contest_id, results_json, created_at) VALUES (?, ?, ?)
         ON CONFLICT (contest_id) DO NOTHING`,
      ).bind(contest.id, JSON.stringify(results), nowIso),
      env.DB.prepare(`UPDATE voter SET ip_hash = NULL WHERE contest_id = ?`).bind(contest.id),
      env.DB.prepare(`DELETE FROM rate_limit`),
      env.DB.prepare(`UPDATE contest SET closed_at = ? WHERE id = ? AND closed_at IS NULL`).bind(nowIso, contest.id),
    ]);
    invalidateResultsCache(contest.id);
    report.closed = true;
    try {
      await roomFor(env, contest).pushNow(contest.id);
    } catch (err) {
      console.error("final push failed", err);
    }
  }

  // 2. Thirty days after close: blank every personal column. Vote rows and the snapshot stay,
  // so the totals survive with no names attached.
  if (now.getTime() >= Date.parse(contest.closesAt) + PURGE_AFTER_MS && !contest.purgedAt) {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE voter
            SET name_display = NULL
              , name_norm = NULL
              , device_hash = NULL
              , recovery_hash = NULL
              , ip_hash = NULL
          WHERE contest_id = ?`,
      ).bind(contest.id),
      env.DB.prepare(`DELETE FROM activity`),
      env.DB.prepare(`DELETE FROM verdict_cache WHERE contest_id = ?`).bind(contest.id),
      env.DB.prepare(`UPDATE fmk_play SET name = NULL WHERE contest_id = ?`).bind(contest.id),
      env.DB.prepare(`UPDATE contest SET purged_at = ? WHERE id = ? AND purged_at IS NULL`).bind(nowIso, contest.id),
    ]);
    report.purged = true;
  }
  return report;
}
