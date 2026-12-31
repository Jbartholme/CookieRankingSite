// npm run demo -- [--remote] [--count 18]      add pretend ballots so the results page has something to show
// npm run demo -- [--remote] --clear            remove every pretend ballot (real ballots are never touched)
//
// Pretend voters are named "Demo Elf 1", "Demo Elf 2", ... and their ids start with "demo-",
// which is what --clear deletes by. To see the results page with them, open the site, tap
// "I already voted" and enter "Demo Elf 1".
//
// Run --clear before you share the link with family, so real results never mix with pretend ones.
import { sqlStr } from "./lib/seed-plan";
import { d1Exec, d1Query, label, parseArgs } from "./lib/wrangler";
import { normalizeName } from "../src/shared/normalize";
import { CLASSIC_PICKS } from "../src/shared/types";

const { flags, target } = parseArgs(process.argv.slice(2));
const count = Number(flags.get("count") ?? 18);
if (!Number.isInteger(count) || count < 1 || count > 200) {
  console.error("--count must be a whole number from 1 to 200.");
  process.exit(1);
}

const contest = d1Query<{ id: string; slug: string }>(target, "SELECT id, slug FROM contest WHERE is_current = 1;")[0];
if (!contest) {
  console.error(`No current contest in ${label(target)}. Run the seed first.`);
  process.exit(1);
}
const c = sqlStr(contest.id);
// Pretend results change the lists, so drop cached verdicts and bump the version the results cache keys on.
const refresh = [`DELETE FROM verdict_cache WHERE contest_id = ${c};`, `UPDATE contest SET results_version = results_version + 1 WHERE id = ${c};`];

if (flags.has("clear")) {
  const n = d1Query<{ n: number }>(target, `SELECT COUNT(*) AS n FROM voter WHERE id LIKE 'demo-%' AND contest_id = ${c};`)[0]?.n ?? 0;
  d1Exec(target, [
    `DELETE FROM vote WHERE voter_id IN (SELECT id FROM voter WHERE id LIKE 'demo-%' AND contest_id = ${c});`,
    `DELETE FROM voter WHERE id LIKE 'demo-%' AND contest_id = ${c};`,
    ...refresh,
  ]);
  const real = d1Query<{ n: number }>(target, `SELECT COUNT(*) AS n FROM voter WHERE contest_id = ${c};`)[0]?.n ?? 0;
  console.log(`Removed ${n} pretend ballot(s) from ${label(target)}. Real ballots left: ${real}.`);
  process.exit(0);
}

const already = d1Query<{ n: number }>(target, `SELECT COUNT(*) AS n FROM voter WHERE id LIKE 'demo-%' AND contest_id = ${c};`)[0]?.n ?? 0;
if (already) {
  console.error(`${label(target)} already has ${already} pretend ballots. Run with --clear first, then add again.`);
  process.exit(1);
}

const cookies = d1Query<{ id: string; grp: string; name: string }>(target, `SELECT id, grp, name FROM cookie WHERE contest_id = ${c} ORDER BY name;`);
const classics = cookies.filter((k) => k.grp === "classic");
const newcomers = cookies.filter((k) => k.grp === "newcomer");
if (classics.length < CLASSIC_PICKS * 2) {
  console.error("Need enough classics to make a ballot.");
  process.exit(1);
}

// Small seeded random so every run makes the same believable spread: each cookie gets a hidden
// "popularity", and voters lean toward it, so the nice and naughty lists come out clear.
let s = 20261214;
const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const pop = new Map(cookies.map((k) => [k.id, rand()]));
const pickWeighted = (pool: typeof classics, weight: (id: string) => number) => {
  const total = pool.reduce((a, k) => a + weight(k.id), 0);
  let r = rand() * total;
  for (const k of pool) if ((r -= weight(k.id)) <= 0) return k;
  return pool[pool.length - 1]!;
};

const now = new Date().toISOString();
const statements: string[] = [];
for (let i = 1; i <= count; i++) {
  const id = `demo-${crypto.randomUUID()}`;
  const name = `Demo Elf ${i}`;
  statements.push(
    `INSERT INTO voter (id, contest_id, name_display, name_norm, created_at, updated_at) VALUES (${sqlStr(id)}, ${c}, ${sqlStr(name)}, ${sqlStr(normalizeName(name))}, ${sqlStr(now)}, ${sqlStr(now)});`,
  );
  const left = [...classics];
  const take = (w: (id: string) => number) => {
    const k = pickWeighted(left, w);
    left.splice(left.indexOf(k), 1);
    return k;
  };
  for (let n = 0; n < CLASSIC_PICKS; n++) statements.push(vote(id, take((x) => pop.get(x)! ** 2 + 0.02).id, "top"));
  for (let n = 0; n < CLASSIC_PICKS; n++) statements.push(vote(id, take((x) => (1 - pop.get(x)!) ** 2 + 0.02).id, "bottom"));
  for (const k of newcomers) statements.push(vote(id, k.id, rand() < 0.25 + 0.6 * pop.get(k.id)! ? "keep" : "trash"));
}
d1Exec(target, [...statements, ...refresh]);
console.log(`Added ${count} pretend ballots to ${label(target)}.`);
console.log('To see results: open the site, tap "I already voted", enter "Demo Elf 1".');
console.log(`Before family votes: npm run demo -- ${target.remote ? "--remote " : ""}--clear`);

function vote(voterId: string, cookieId: string, choice: string) {
  return `INSERT INTO vote (voter_id, cookie_id, choice) VALUES (${sqlStr(voterId)}, ${sqlStr(cookieId)}, ${sqlStr(choice)});`;
}
