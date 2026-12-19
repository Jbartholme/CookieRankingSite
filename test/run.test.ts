import { beforeEach, describe, expect, it } from "vitest";
import { Browser, OPEN_TIME, picksFor, resetDb, seed } from "./helpers";
import { runProblem } from "../src/shared/run";
import type { RunBoardDto, RunFinishDto } from "../src/shared/types";
import type { RunMode } from "../src/shared/run";
import { parseScoreFilter, wipeStatements, scoreWhere } from "../scripts/lib/reset-scores-plan";
import { env } from "cloudflare:workers";

beforeEach(async () => {
  await resetDb();
  await seed();
});

/** A browser with one ballot under `name`; returns its ballot id. */
async function voter(name: string, ip = "203.0.113.7") {
  const b = new Browser(OPEN_TIME, ip);
  const c = await b.contest();
  const r = await b.vote(name, picksFor(c.cookies));
  return { b, ballotId: r.body.ballotId! };
}
const at = (b: Browser, ms: number) => (b.now = new Date(OPEN_TIME.getTime() + ms));
type Err = { error?: string };

async function play(b: Browser, ballotId: string, cookies: number, meters: number, ms = 60_000, mode?: RunMode) {
  at(b, 0);
  const s = await b.json<{ runId: string }>("POST", "/api/run/start", { ballotId, ...(mode ? { mode } : {}) });
  expect(s.status).toBe(200);
  at(b, ms);
  return b.json<RunFinishDto & Err>("POST", "/api/run/finish", { runId: s.body.runId, cookies, meters });
}

describe("run score rules", () => {
  it("accepts a believable run and rejects impossible ones", () => {
    expect(runProblem("normal", 30, 400, 60_000)).toBeNull();
    expect(runProblem("normal", 0, 0, 5000)).toBeNull();
    expect(runProblem("normal", 30, 400, 500)).toMatch(/too short/);
    expect(runProblem("normal", 1, 2000, 60_000)).toMatch(/faster/); // 2000 m in a minute
    expect(runProblem("normal", 5000, 100, 60_000)).toMatch(/more cookies/);
    expect(runProblem("normal", 1, 30_000, 99 * 3_600_000)).toBeTruthy();
    expect(runProblem("normal", -1, 5, 10_000)).toBeTruthy();
    expect(runProblem("normal", 1.5, 5, 10_000)).toBeTruthy();
  });

  it("holds each mode to its own top speed", () => {
    expect(runProblem("insane", 5, 800, 60_000)).toBeNull();
    expect(runProblem("normal", 5, 800, 60_000)).toMatch(/faster/);
    expect(runProblem("normal", 5, 500, 60_000)).toBeNull();
    expect(runProblem("beginner", 5, 500, 60_000)).toMatch(/faster/);
    expect(runProblem("beginner", 5, 250, 60_000)).toBeNull();
  });
});

describe("POST /api/run/start and /finish", () => {
  it("saves a run and reports best, rank and new-best flags", async () => {
    const { b, ballotId } = await voter("Mia");
    const r = await play(b, ballotId, 12, 300);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ mode: "normal", bestCookies: 12, bestMeters: 300, newCookiesBest: true, newMetersBest: true, rankCookies: 1, rankMeters: 1, players: 1 });
    // A worse cookie run but a farther run: only the distance record moves.
    const r2 = await play(b, ballotId, 5, 450);
    expect(r2.body).toMatchObject({ bestCookies: 12, bestMeters: 450, newCookiesBest: false, newMetersBest: true });
    // A weaker run changes nothing.
    const r3 = await play(b, ballotId, 1, 10);
    expect(r3.body).toMatchObject({ bestCookies: 12, bestMeters: 450, newCookiesBest: false, newMetersBest: false });
  });

  it("only counts a run once", async () => {
    const { b, ballotId } = await voter("Mia");
    const s = await b.json<{ runId: string }>("POST", "/api/run/start", { ballotId });
    at(b, 60_000);
    const body = { runId: s.body.runId, cookies: 4, meters: 100 };
    expect((await b.json("POST", "/api/run/finish", body)).status).toBe(200);
    const again = await b.json<Err>("POST", "/api/run/finish", { ...body, cookies: 400, meters: 600 });
    expect(again.status).toBe(409);
    const board = await b.json<RunBoardDto>("GET", "/api/run/leaderboard");
    expect(board.body.normal.cookies).toEqual([{ name: "Mia", value: 4, mine: true }]);
  });

  it("rejects scores faster than the server clock allows, and the bad run can't be retried", async () => {
    const { b, ballotId } = await voter("Mia");
    const s = await b.json<{ runId: string }>("POST", "/api/run/start", { ballotId });
    at(b, 20_000);
    const bad = await b.json<Err>("POST", "/api/run/finish", { runId: s.body.runId, cookies: 5, meters: 5000 });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("invalid_run");
    const retry = await b.json("POST", "/api/run/finish", { runId: s.body.runId, cookies: 5, meters: 50 });
    expect(retry.status).toBe(409);
    expect((await b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body.normal.players).toBe(0);
  });

  it("rejects instant finishes and unknown runs", async () => {
    const { b, ballotId } = await voter("Mia");
    const s = await b.json<{ runId: string }>("POST", "/api/run/start", { ballotId });
    expect((await b.json("POST", "/api/run/finish", { runId: s.body.runId, cookies: 1, meters: 1 })).status).toBe(400);
    expect((await b.json("POST", "/api/run/finish", { runId: "nope", cookies: 1, meters: 1 })).status).toBe(409);
  });

  it("needs a ballot on this device, and only that device can finish its run", async () => {
    const mia = await voter("Mia");
    const stranger = new Browser(OPEN_TIME, "203.0.113.9");
    expect((await stranger.json("POST", "/api/run/start", { ballotId: mia.ballotId })).status).toBe(403);
    expect((await stranger.json("POST", "/api/run/start", { ballotId: "x" })).status).toBe(403);
    const s = await mia.b.json<{ runId: string }>("POST", "/api/run/start", { ballotId: mia.ballotId });
    stranger.now = new Date(OPEN_TIME.getTime() + 60_000);
    expect((await stranger.json("POST", "/api/run/finish", { runId: s.body.runId, cookies: 1, meters: 50 })).status).toBe(409);
    // ...and the owner can still finish it afterwards (the stranger didn't burn it).
    at(mia.b, 60_000);
    expect((await mia.b.json("POST", "/api/run/finish", { runId: s.body.runId, cookies: 1, meters: 50 })).status).toBe(200);
  });

  it("validates the body", async () => {
    const { b, ballotId } = await voter("Mia");
    expect((await b.json("POST", "/api/run/start", {})).status).toBe(400);
    const s = await b.json<{ runId: string }>("POST", "/api/run/start", { ballotId });
    at(b, 60_000);
    for (const bad of [{ cookies: -1, meters: 5 }, { cookies: 1.5, meters: 5 }, { cookies: "9", meters: 5 }, { cookies: 1 }]) {
      expect((await b.json("POST", "/api/run/finish", { runId: s.body.runId, ...bad })).status).toBe(400);
    }
    // Those bad bodies never burned the run.
    expect((await b.json("POST", "/api/run/finish", { runId: s.body.runId, cookies: 1, meters: 5 })).status).toBe(200);
  });

  it("rate limits run starts per network", async () => {
    const { b, ballotId } = await voter("Mia");
    let last = 200;
    for (let i = 0; i < 301; i++) last = (await b.json("POST", "/api/run/start", { ballotId })).status;
    expect(last).toBe(429);
  });
});

describe("GET /api/run/leaderboard", () => {
  it("keeps two boards, best first, earlier score wins ties, marks this device's rows", async () => {
    const mia = await voter("Mia", "203.0.113.1");
    const leo = await voter("Leo", "203.0.113.2");
    const zoe = await voter("Zoe", "203.0.113.3");
    await play(mia.b, mia.ballotId, 20, 300);
    await play(leo.b, leo.ballotId, 10, 900, 120_000);
    await play(zoe.b, zoe.ballotId, 20, 100, 90_000); // ties Mia on cookies but later
    const body = (await leo.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body.normal;
    expect(body.cookies.map((r) => [r.name, r.value, r.mine])).toEqual([["Mia", 20, false], ["Zoe", 20, false], ["Leo", 10, true]]);
    expect(body.meters.map((r) => [r.name, r.value])).toEqual([["Leo", 900], ["Mia", 300], ["Zoe", 100]]);
    expect(body.players).toBe(3);
    const r = await play(zoe.b, zoe.ballotId, 3, 50);
    expect(r.body).toMatchObject({ rankCookies: 2, rankMeters: 3 });
  });

  it("hides zero scores and follows name edits", async () => {
    const mia = await voter("Mia");
    await play(mia.b, mia.ballotId, 0, 0);
    expect((await mia.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body.normal).toEqual({ cookies: [], meters: [], players: 1 });
    await play(mia.b, mia.ballotId, 2, 40);
    const c = await mia.b.contest();
    await mia.b.vote("Mia R", picksFor(c.cookies), { ballotId: mia.ballotId });
    expect((await mia.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body.normal.cookies[0]!.name).toBe("Mia R");
  });

  it("is readable by anyone and never exposes ids", async () => {
    const mia = await voter("Mia");
    await play(mia.b, mia.ballotId, 2, 40);
    const res = await new Browser().req("GET", "/api/run/leaderboard");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(mia.ballotId);
    expect(JSON.parse(text).normal.cookies[0]).toEqual({ name: "Mia", value: 2, mine: false });
  });
});

describe("modes", () => {
  it("keeps Beginner and Normal scores on separate boards", async () => {
    const mia = await voter("Mia");
    const leo = await voter("Leo", "203.0.113.2");
    await play(mia.b, mia.ballotId, 30, 200, 60_000, "beginner");
    await play(mia.b, mia.ballotId, 8, 500, 60_000, "normal");
    await play(leo.b, leo.ballotId, 12, 150, 60_000, "beginner");
    const board = (await leo.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body;
    expect(board.beginner.cookies.map((r) => [r.name, r.value])).toEqual([["Mia", 30], ["Leo", 12]]);
    expect(board.normal.cookies.map((r) => [r.name, r.value])).toEqual([["Mia", 8]]);
    expect(board.beginner.meters.map((r) => r.value)).toEqual([200, 150]);
    expect(board.normal.meters.map((r) => r.value)).toEqual([500]);
    expect([board.beginner.players, board.normal.players]).toEqual([2, 1]);
    // Ranks are per mode too.
    const r = await play(leo.b, leo.ballotId, 2, 20, 60_000, "normal");
    expect(r.body).toMatchObject({ mode: "normal", rankCookies: 2, rankMeters: 2, players: 2 });
  });

  it("checks a run against the mode it was started in", async () => {
    const { b, ballotId } = await voter("Mia");
    const bad = await play(b, ballotId, 5, 600, 60_000, "normal");
    expect(bad.status).toBe(400);
    expect((await play(b, ballotId, 5, 600, 60_000, "insane")).status).toBe(200);
  });

  it("rejects an unknown mode", async () => {
    const { b, ballotId } = await voter("Mia");
    expect((await b.json("POST", "/api/run/start", { ballotId, mode: "nightmare" })).status).toBe(400);
  });
});

describe("wiping scores (npm run reset-scores)", () => {
  const exec = async (stmts: string[]) => env.DB.batch(stmts.map((q) => env.DB.prepare(q)));
  const count = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM run_best").first<{ n: number }>())!.n;
  const contestId = async () => (await env.DB.prepare("SELECT id FROM contest WHERE is_current = 1").first<{ id: string }>())!.id;

  async function setup() {
    const mia = await voter("Mia", "203.0.113.1");
    const leo = await voter("Leo", "203.0.113.2");
    for (const m of ["beginner", "normal"] as const) {
      await play(mia.b, mia.ballotId, 5, 100, 60_000, m);
      await play(leo.b, leo.ballotId, 6, 120, 60_000, m);
    }
    return { mia, leo, id: await contestId() };
  }

  it("wipes one person, matching the name like a ballot does", async () => {
    const { leo, id } = await setup();
    const f = parseScoreFilter(new Map([["name", "  MIA "]]));
    expect(typeof f).toBe("object");
    await exec(wipeStatements(id, f as never));
    expect(await count()).toBe(2);
    const board = (await leo.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body;
    expect(board.normal.cookies.map((r) => r.name)).toEqual(["Leo"]);
    expect(board.beginner.cookies.map((r) => r.name)).toEqual(["Leo"]);
  });

  it("wipes one mode for everyone", async () => {
    const { leo, id } = await setup();
    await exec(wipeStatements(id, { mode: "beginner" }));
    const board = (await leo.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body;
    expect(board.beginner.players).toBe(0);
    expect(board.normal.players).toBe(2);
  });

  it("wipes one person in one mode", async () => {
    const { id } = await setup();
    await exec(wipeStatements(id, { name: "Mia", mode: "normal" }));
    expect(await count()).toBe(3);
  });

  it("wipes everything but leaves ballots, and a late finish can't bring a score back", async () => {
    const { mia, id } = await setup();
    const s = await mia.b.json<{ runId: string }>("POST", "/api/run/start", { ballotId: mia.ballotId });
    await exec(wipeStatements(id, {}));
    expect(await count()).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM voter").first<{ n: number }>())!.n).toBe(2);
    at(mia.b, 60_000);
    expect((await mia.b.json("POST", "/api/run/finish", { runId: s.body.runId, cookies: 9, meters: 90 })).status).toBe(409);
    expect(await count()).toBe(0);
  });

  it("builds a safe filter from the command line", () => {
    expect(parseScoreFilter(new Map([["mode", "hard"]]))).toMatch(/beginner, normal or insane/);
    expect(parseScoreFilter(new Map([["name", true]]))).toMatch(/needs a person/);
    expect(parseScoreFilter(new Map())).toEqual({ name: undefined, mode: undefined });
    // A quote in a name can't break out of the SQL.
    expect(scoreWhere("c1", { name: "O'Neil" })).toContain("o''neil");
  });
});

describe("Insane mode (12/19)", () => {
  it("has its own leaderboard next to Beginner and Normal", async () => {
    const { b, ballotId } = await voter("Mia");
    expect((await play(b, ballotId, 9, 700, 60_000, "insane")).status).toBe(200);
    const board = (await b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body;
    expect(Object.keys(board).sort()).toEqual(["beginner", "insane", "normal"]);
    expect(board.insane.meters.map((r) => r.value)).toEqual([700]);
    expect(board.normal.meters).toEqual([]);
  });
});
