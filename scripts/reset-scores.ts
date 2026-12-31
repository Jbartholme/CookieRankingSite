// Wipes Reindeer Run leaderboard scores. Ballots and votes are never touched.
//
//   npm run reset-scores -- [--remote]                          show every score (changes nothing)
//   npm run reset-scores -- [--remote] --name "Mia"             show Mia's scores
//   npm run reset-scores -- [--remote] --name "Mia" --yes       delete Mia's scores (both modes)
//   npm run reset-scores -- [--remote] --mode beginner --yes    delete everyone's Beginner scores (modes: beginner, normal, insane)
//   npm run reset-scores -- [--remote] --yes                    delete EVERY score
//
// Without --yes it only shows what it would delete. There is no undo.
import { d1Exec, d1Query, label, parseArgs } from "./lib/wrangler";
import { parseScoreFilter, previewSql, wipeStatements } from "./lib/reset-scores-plan";
import { sqlStr } from "./lib/seed-plan";

const { flags, target } = parseArgs(process.argv.slice(2));
const filter = parseScoreFilter(flags);
if (typeof filter === "string") {
  console.error(filter);
  process.exit(1);
}
const contest = d1Query<{ id: string }>(target, "SELECT id FROM contest WHERE is_current = 1;")[0];
if (!contest) {
  console.error(`No current contest in ${label(target)}. Run the seed first.`);
  process.exit(1);
}

const rows = d1Query<{ name: string | null; mode: string; cookies: number; meters: number; plays: number }>(target, previewSql(contest.id, filter));
const what = [filter.name ? `for "${filter.name}"` : "for everyone", filter.mode ? `in ${filter.mode} mode` : "in both modes"].join(" ");
console.log(`${label(target)}: ${rows.length} score row(s) ${what}.`);
for (const r of rows) console.log(`  ${r.mode.padEnd(8)} ${(r.name ?? "(removed)").padEnd(24)} ${String(r.cookies).padStart(5)} cookies  ${String(r.meters).padStart(6)} m  (${r.plays} plays)`);
if (filter.name && rows.length === 0) {
  const known = d1Query<{ name_display: string }>(target, `SELECT name_display FROM voter WHERE contest_id = ${sqlStr(contest.id)} ORDER BY name_display;`);
  console.log(`No scores found for that name. Voters: ${known.map((k) => k.name_display).join(", ") || "(none)"}`);
}

if (!flags.has("yes")) {
  console.log(`\nNothing was changed. To delete ${rows.length === 1 ? "this score" : `these ${rows.length} scores`} for good, run again with --yes.`);
  process.exit(0);
}
if (rows.length === 0) process.exit(0);
d1Exec(target, wipeStatements(contest.id, filter));
console.log(`Deleted ${rows.length} score row(s) from ${label(target)}. The leaderboard updates the next time it is opened.`);
