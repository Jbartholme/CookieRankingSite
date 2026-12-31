import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { fmkResults } from "../src/worker/lib/fmk";
import { cachedResults } from "../src/worker/lib/service";
import { getCurrentContest, getDb } from "../src/worker/lib/data";
import type { FmkResultsDto } from "../src/shared/types";
import { Browser, OPEN_TIME, picksFor, resetDb, seed, testEnv } from "./helpers";

// D1's daily row limit is shared by every site on the account, so an open tab must not re-read
// whole tables on every refresh. These count the SQL statements a repeat request runs.

function counting() {
  const sql: string[] = [];
  const DB = new Proxy(env.DB, {
    get(t, p) {
      if (p === "prepare") return (q: string) => (sql.push(q), t.prepare(q));
      const v = Reflect.get(t, p) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
  });
  return { sql, env: { ...testEnv, DB, VERDICTS_ENABLED: "0" } };
}

beforeEach(async () => {
  await resetDb();
  await seed();
});

describe("repeat refreshes stay cheap", () => {
  it("results are tallied once until a ballot changes them", async () => {
    const b = new Browser();
    const { cookies } = await b.contest();
    await b.vote("Mia Walker", picksFor(cookies));
    const c = counting();
    const contest = async () => (await getCurrentContest(getDb(env.DB)))!;
    const at = (s: number) => new Date(OPEN_TIME.getTime() + s * 1000);
    expect((await cachedResults(c.env, await contest(), at(0))).ballots).toBe(1);
    c.sql.length = 0;
    await cachedResults(c.env, await contest(), at(60));
    expect(c.sql).toEqual([]);

    // A ballot saved through another isolate only shows up as a newer version on the contest row.
    await env.DB.prepare(`UPDATE contest SET results_version = results_version + 1`).run();
    await cachedResults(c.env, await contest(), at(61));
    expect(c.sql.length).toBeGreaterThan(0);
    c.sql.length = 0;
    await cachedResults(c.env, await contest(), at(61 + 301));
    expect(c.sql.length).toBeGreaterThan(0);
  });

  it("the FMK scoreboard only looks for a newer round, and shows it when there is one", async () => {
    const b = new Browser();
    const [x, y, z] = (await b.contest()).cookies;
    const play = () => b.json("POST", "/api/fmk", { fuck: x!.id, marry: y!.id, kill: z!.id });
    await play();
    const id = (await getCurrentContest(getDb(env.DB)))!.id;
    const c = counting();
    await fmkResults(c.env, id, OPEN_TIME);
    c.sql.length = 0;
    await fmkResults(c.env, id, new Date(OPEN_TIME.getTime() + 20_000));
    expect(c.sql).toHaveLength(1);
    expect(c.sql[0]).toContain("LIMIT 1");

    b.now = new Date(OPEN_TIME.getTime() + 30_000);
    await play();
    expect((await b.json<FmkResultsDto>("GET", "/api/fmk/results")).body.rounds).toBe(2);
  });
});
