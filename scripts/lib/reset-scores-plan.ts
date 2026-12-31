// Builds the SQL that wipes Reindeer Run scores: everyone's, one person's, and/or one mode's.
// Pure (no database access) so a test can run it against the local D1.
import { normalizeName } from "../../src/shared/normalize";
import { isRunMode, type RunMode } from "../../src/shared/run";
import { sqlStr } from "./seed-plan";

export interface ScoreFilter {
  /** Only voters with this name (matched like the ballot: case, accents and spacing ignored). */
  name?: string;
  mode?: RunMode;
}

export function parseScoreFilter(flags: Map<string, string | true>): ScoreFilter | string {
  const name = flags.get("name");
  const mode = flags.get("mode");
  if (name === true || (typeof name === "string" && !name.trim())) return "--name needs a person's name, like --name \"Mia\".";
  if (mode === true || (mode !== undefined && !isRunMode(mode))) return "--mode must be beginner, normal or insane.";
  return { name: name as string | undefined, mode: mode as RunMode | undefined };
}

/** The WHERE clause (on run_best, alias b) for a filter inside one contest. */
export function scoreWhere(contestId: string, f: ScoreFilter): string {
  const parts = [`b.contest_id = ${sqlStr(contestId)}`];
  if (f.mode) parts.push(`b.mode = ${sqlStr(f.mode)}`);
  if (f.name) parts.push(`b.voter_id IN (SELECT id FROM voter WHERE contest_id = ${sqlStr(contestId)} AND name_norm = ${sqlStr(normalizeName(f.name))})`);
  return parts.join(" AND ");
}

/** What would be wiped, one row per person and mode. */
export const previewSql = (contestId: string, f: ScoreFilter) =>
  `SELECT v.name_display AS name, b.mode AS mode, b.best_cookies AS cookies, b.best_meters AS meters, b.plays AS plays
     FROM run_best b JOIN voter v ON v.id = b.voter_id
    WHERE ${scoreWhere(contestId, f)}
    ORDER BY b.mode, v.name_display;`;

/** The delete statements. Runs in progress for the same people are dropped too, so a late finish can't bring a score back. */
export function wipeStatements(contestId: string, f: ScoreFilter): string[] {
  const sessionWhere = [`s.contest_id = ${sqlStr(contestId)}`];
  if (f.mode) sessionWhere.push(`s.mode = ${sqlStr(f.mode)}`);
  if (f.name) sessionWhere.push(`s.voter_id IN (SELECT id FROM voter WHERE contest_id = ${sqlStr(contestId)} AND name_norm = ${sqlStr(normalizeName(f.name))})`);
  return [
    `DELETE FROM run_best WHERE rowid IN (SELECT b.rowid FROM run_best b WHERE ${scoreWhere(contestId, f)});`,
    `DELETE FROM run_session WHERE id IN (SELECT s.id FROM run_session s WHERE ${sessionWhere.join(" AND ")});`,
  ];
}
