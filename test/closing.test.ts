import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { Browser, picksFor, resetDb, seed, testEnv } from "./helpers";
import { runClosingJob } from "../src/worker/lib/closing";
import { computeLiveResults, getCurrentContest, getDb } from "../src/worker/lib/data";

beforeEach(async () => {
  await resetDb();
  await seed();
});

async function castBallots() {
  const c = await new Browser().contest();
  for (let i = 0; i < 4; i++) {
    const b = new Browser(undefined, `198.51.100.${i}`);
    await b.vote(`Voter ${i}`, picksFor(c.cookies, { top: [0, 1, 2, 3, 4], bottom: [15, 16, 17, 18, 19], newcomers: i < 3 ? "keep" : "trash" }));
  }
}

describe("closing job", () => {
  it("does nothing before close", async () => {
    await castBallots();
    const report = await runClosingJob(testEnv, new Date("2027-01-01T07:59:59Z"));
    expect(report).toEqual({ closed: false, purged: false });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM result_snapshot").first("n")).toBe(0);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM voter WHERE ip_hash IS NOT NULL").first("n")).toBe(4);
  });

  it("after close: writes the snapshot, clears ip_hash, sets closed_at; a second run changes nothing", async () => {
    await castBallots();
    const at = new Date("2027-01-01T08:00:00Z");
    expect(await runClosingJob(testEnv, at)).toEqual({ closed: true, purged: false });
    const contest = (await getCurrentContest(getDb(env.DB)))!;
    expect(contest.closedAt).toBe(at.toISOString());
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM voter WHERE ip_hash IS NOT NULL").first("n")).toBe(0);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM rate_limit").first("n")).toBe(0);
    const snap = JSON.parse((await env.DB.prepare("SELECT results_json FROM result_snapshot").first<string>("results_json"))!);
    expect(snap.final).toBe(true);
    expect(snap.ballots).toBe(4);
    expect(snap.classics.nice).toHaveLength(5);

    const before = JSON.stringify((await env.DB.prepare("SELECT * FROM result_snapshot").all()).results);
    expect(await runClosingJob(testEnv, new Date("2027-01-01T09:00:00Z"))).toEqual({ closed: false, purged: false });
    expect(JSON.stringify((await env.DB.prepare("SELECT * FROM result_snapshot").all()).results)).toBe(before);

    // Results are now public and served from the frozen snapshot.
    const r = await new Browser(new Date("2027-01-02T00:00:00Z"), "192.0.2.1").json<{ final: boolean; ballots: number }>("GET", "/api/results");
    expect(r.status).toBe(200);
    expect(r.body.final).toBe(true);
  });

  it("30 days after close: blanks names and hashes while totals still match", async () => {
    await castBallots();
    await runClosingJob(testEnv, new Date("2027-01-01T08:00:00Z"));
    // 29 days later: no purge yet.
    expect((await runClosingJob(testEnv, new Date("2027-01-30T08:00:00Z"))).purged).toBe(false);
    await env.DB.prepare(
      "INSERT INTO verdict_cache (contest_id, list_id, input_hash, text, created_at) SELECT id, 'classics_nice', 'h', 'x', 'now' FROM contest",
    ).run();
    expect(await runClosingJob(testEnv, new Date("2027-01-31T08:00:00Z"))).toEqual({ closed: false, purged: true });
    const leftovers = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM voter
        WHERE name_display IS NOT NULL OR name_norm IS NOT NULL OR device_hash IS NOT NULL OR recovery_hash IS NOT NULL OR ip_hash IS NOT NULL`,
    ).first("n");
    expect(leftovers).toBe(0);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM verdict_cache").first("n")).toBe(0);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM vote").first("n")).toBe(4 * 16); // 10 classic picks + 6 newcomers each

    const contest = (await getCurrentContest(getDb(env.DB)))!;
    expect(contest.purgedAt).not.toBeNull();
    const snap = JSON.parse((await env.DB.prepare("SELECT results_json FROM result_snapshot").first<string>("results_json"))!);
    const live = await computeLiveResults(env, contest, new Date("2027-01-31T08:00:00Z"));
    expect(live.ballots).toBe(snap.ballots);
    expect(live.classics.all.map((c) => [c.name, c.top, c.bottom])).toEqual(snap.classics.all.map((c: { name: string; top: number; bottom: number }) => [c.name, c.top, c.bottom]));
    expect(live.newcomers.all.map((c) => [c.keep, c.trash])).toEqual(snap.newcomers.all.map((c: { keep: number; trash: number }) => [c.keep, c.trash]));
    // Running again is a no-op.
    expect(await runClosingJob(testEnv, new Date("2027-02-01T08:00:00Z"))).toEqual({ closed: false, purged: false });
  });

  it("rejects writes after close even if the job never ran", async () => {
    const c = await new Browser().contest();
    const r = await new Browser(new Date("2027-01-03T00:00:00Z")).vote("Late", picksFor(c.cookies));
    expect(r.status).toBe(410);
  });
});
