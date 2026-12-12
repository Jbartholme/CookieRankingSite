// npm run seed -- [--remote] [--force] [--dry-run] contests/2026-christmas.json
//
// Creates or updates a contest and its cookies from a JSON file. Safe to run again and again:
// it upserts by contest slug and cookie key, so renaming a cookie is just editing its "name"
// in the JSON and re-running this. Votes and photos stay attached (they point at the cookie id).
import fs from "node:fs";
import { planSeed, stateQueries, validateSeed, type CurrentState } from "./lib/seed-plan";
import { d1Exec, d1Query, label, parseArgs } from "./lib/wrangler";

const { flags, positional, target } = parseArgs(process.argv.slice(2));
const file = positional[0];
if (!file) {
  console.error("Usage: npm run seed -- [--remote] [--force] [--dry-run] contests/2026-christmas.json");
  process.exit(1);
}

const seed = validateSeed(JSON.parse(fs.readFileSync(file, "utf8")));
console.log(`Seeding "${seed.slug}" into ${label(target)}…`);

const q = stateQueries(seed.slug);
const contest = d1Query<NonNullable<CurrentState["contest"]>>(target, q.contest)[0] ?? null;
const state: CurrentState = {
  contest,
  cookies: contest ? d1Query<CurrentState["cookies"][number]>(target, q.cookies) : [],
  otherCurrentSlugs: d1Query<{ slug: string }>(target, q.otherCurrent).map((r) => r.slug),
};

const plan = planSeed(seed, state, { force: flags.has("force") });
for (const b of plan.blocked) console.warn(`SKIPPED: ${b}`);
if (!plan.changes.length) {
  console.log("Nothing to change. The database already matches the file.");
} else {
  console.log("Changes:");
  for (const c of plan.changes) console.log(`  - ${c}`);
  if (flags.has("dry-run")) console.log("(dry run: nothing written)");
  else {
    d1Exec(target, plan.statements);
    console.log("Done.");
  }
}
if (plan.blocked.length) process.exitCode = 2;
