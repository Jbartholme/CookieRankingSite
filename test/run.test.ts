import { beforeEach, describe, expect, it } from "vitest";
import { Browser, OPEN_TIME, picksFor, resetDb, seed } from "./helpers";
import { runProblem } from "../src/shared/run";
import type { RunBoardDto, RunFinishDto } from "../src/shared/types";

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

async function play(b: Browser, ballotId: string, cookies: number, meters: number, ms = 60_000) {
  at(b, 0);
  const s = await b.json<{ runId: string }>("POST", "/api/run/start", { ballotId });
  expect(s.status).toBe(200);
  at(b, ms);
  return b.json<RunFinishDto & Err>("POST", "/api/run/finish", { runId: s.body.runId, cookies, meters });
}

describe("run score rules", () => {
  it("accepts a believable run and rejects impossible ones", () => {
    expect(runProblem(30, 400, 60_000)).toBeNull();
    expect(runProblem(0, 0, 5000)).toBeNull();
    expect(runProblem(30, 400, 500)).toMatch(/too short/);
    expect(runProblem(1, 2000, 60_000)).toMatch(/faster/); // 2000 m in a minute
    expect(runProblem(5000, 100, 60_000)).toMatch(/more cookies/);
    expect(runProblem(1, 30_000, 99 * 3_600_000)).toBeTruthy();
    expect(runProblem(-1, 5, 10_000)).toBeTruthy();
    expect(runProblem(1.5, 5, 10_000)).toBeTruthy();
  });
});

describe("POST /api/run/start and /finish", () => {
  it("saves a run and reports best, rank and new-best flags", async () => {
    const { b, ballotId } = await voter("Mia");
    const r = await play(b, ballotId, 12, 300);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ bestCookies: 12, bestMeters: 300, newCookiesBest: true, newMetersBest: true, rankCookies: 1, rankMeters: 1, players: 1 });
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
    expect(board.body.cookies).toEqual([{ name: "Mia", value: 4, mine: true }]);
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
    expect((await b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body.players).toBe(0);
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
    const { body } = await leo.b.json<RunBoardDto>("GET", "/api/run/leaderboard");
    expect(body.cookies.map((r) => [r.name, r.value, r.mine])).toEqual([["Mia", 20, false], ["Zoe", 20, false], ["Leo", 10, true]]);
    expect(body.meters.map((r) => [r.name, r.value])).toEqual([["Leo", 900], ["Mia", 300], ["Zoe", 100]]);
    expect(body.players).toBe(3);
    const r = await play(zoe.b, zoe.ballotId, 3, 50);
    expect(r.body).toMatchObject({ rankCookies: 2, rankMeters: 3 });
  });

  it("hides zero scores and follows name edits", async () => {
    const mia = await voter("Mia");
    await play(mia.b, mia.ballotId, 0, 0);
    expect((await mia.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body).toEqual({ cookies: [], meters: [], players: 1 });
    await play(mia.b, mia.ballotId, 2, 40);
    const c = await mia.b.contest();
    await mia.b.vote("Mia R", picksFor(c.cookies), { ballotId: mia.ballotId });
    expect((await mia.b.json<RunBoardDto>("GET", "/api/run/leaderboard")).body.cookies[0]!.name).toBe("Mia R");
  });

  it("is readable by anyone and never exposes ids", async () => {
    const mia = await voter("Mia");
    await play(mia.b, mia.ballotId, 2, 40);
    const res = await new Browser().req("GET", "/api/run/leaderboard");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(mia.ballotId);
    expect(JSON.parse(text).cookies[0]).toEqual({ name: "Mia", value: 2, mine: false });
  });
});
