// npm run reset-votes -- [--remote]          show how many ballots there are (changes nothing)
// npm run reset-votes -- [--remote] --yes    delete EVERY ballot, real and pretend, and start the vote fresh
//
// Keeps the contest, cookies, photos and music. Clears ballots, Santa's cached lines, the frozen
// final results and rate-limit counters, and bumps the results version so no stale results show.
// There is no undo. Phones that voted before still hold a cookie for their old ballot: open
// <site>/reset on that phone (or clear the site's data) so it shows up as a new voter.
import { sqlStr } from "./lib/seed-plan";
import { d1Exec, d1Query, label, parseArgs } from "./lib/wrangler";

const { flags, target } = parseArgs(process.argv.slice(2));

const contest = d1Query<{ id: string; slug: string }>(target, "SELECT id, slug FROM contest WHERE is_current = 1;")[0];
if (!contest) {
  console.error(`No current contest in ${label(target)}. Run the seed first.`);
  process.exit(1);
}
const c = sqlStr(contest.id);
const count = (where: string) => d1Query<{ n: number }>(target, `SELECT COUNT(*) AS n FROM voter WHERE contest_id = ${c}${where};`)[0]?.n ?? 0;
const total = count("");
const demo = count(" AND id LIKE 'demo-%'");
const names = d1Query<{ name_display: string }>(target, `SELECT name_display FROM voter WHERE contest_id = ${c} AND id NOT LIKE 'demo-%' ORDER BY created_at;`);

console.log(`${label(target)}: ${total} ballot(s), ${demo} pretend and ${total - demo} real.`);
if (names.length) console.log(`Real voters: ${names.map((r) => r.name_display).join(", ")}`);

if (!flags.has("yes")) {
  console.log(`\nNothing was changed. To delete all ${total} ballot(s) for good, run again with --yes.`);
  process.exit(0);
}

d1Exec(target, [
  `DELETE FROM vote WHERE voter_id IN (SELECT id FROM voter WHERE contest_id = ${c});`,
  `DELETE FROM run_best WHERE contest_id = ${c};`,
  `DELETE FROM run_session WHERE contest_id = ${c};`,
  `DELETE FROM voter WHERE contest_id = ${c};`,
  `DELETE FROM verdict_cache WHERE contest_id = ${c};`,
  `DELETE FROM result_snapshot WHERE contest_id = ${c};`,
  `DELETE FROM rate_limit;`,
  `UPDATE contest SET results_version = results_version + 1 WHERE id = ${c};`,
]);
console.log(`Deleted ${total} ballot(s) from ${label(target)}. The vote starts fresh.`);
console.log("On any phone or computer that voted before, open the site's /reset page so it shows up as a new voter.");
