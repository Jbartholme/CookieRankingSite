import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { Browser, CLOSES_AT, OPEN_TIME, picksFor, resetDb, seed } from "./helpers";
import { createApp } from "../src/worker/app";
import { normalizeName, displayNameError } from "../src/shared/normalize";
import { sha256Hex } from "../src/worker/lib/crypto";
import { verifyTurnstile } from "../src/worker/lib/turnstile";

beforeEach(async () => {
  await resetDb();
  await seed();
});

describe("GET /api/contest", () => {
  it("returns cookies A to Z within each group, classics first, with no baker field", async () => {
    const b = new Browser();
    const res = await b.req("GET", "/api/contest");
    const text = await res.text();
    const contest = JSON.parse(text);
    expect(contest.closesAt).toBe(CLOSES_AT);
    expect(contest.status).toBe("open");
    const classics = contest.cookies.filter((c: { grp: string }) => c.grp === "classic").map((c: { name: string }) => c.name);
    const newcomers = contest.cookies.filter((c: { grp: string }) => c.grp === "newcomer").map((c: { name: string }) => c.name);
    expect(classics).toHaveLength(21);
    expect(classics[0]).toBe("Fudge");
    expect(classics).toEqual([...classics].sort((a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" })));
    expect(newcomers).toEqual(["Chocolate Orange", "Cornflake Clusters", "Cranberry Orange Shortbread", "Havreflarn", "Ladylocks", "London Fog"]);
    expect(contest.cookies.findIndex((c: { grp: string }) => c.grp === "newcomer")).toBe(21);
    expect(contest.cookies.find((c: { name: string }) => c.name === "Krumkaka").description).toBe("Thin, crisp Norwegian cones");
    expect(text.toLowerCase()).not.toContain("baker");
  });

  it("sends security headers", async () => {
    const res = await new Browser().req("GET", "/api/contest");
    const csp = res.headers.get("Content-Security-Policy")!;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("https://challenges.cloudflare.com");
    expect(csp).toContain("wss://thecookiething.com");
    expect(csp).not.toContain("cloudflareinsights");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
  });
});

describe("choice rules", () => {
  it("accepts a valid ballot and returns a recovery token stored only as a hash", async () => {
    const b = new Browser();
    const c = await b.contest();
    const r = await b.vote("Mia", picksFor(c.cookies));
    expect(r.status).toBe(200);
    expect(r.body.recoveryToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = await env.DB.prepare("SELECT * FROM voter").first<Record<string, string>>();
    expect(row!.recovery_hash).toBe(await sha256Hex(r.body.recoveryToken!));
    expect(JSON.stringify(row)).not.toContain(r.body.recoveryToken!);
  });

  it.each([
    ["only 2 top", { top: [0, 1] }],
    ["6 top", { top: [0, 1, 2, 3, 4, 5] }],
    ["only 2 bottom", { bottom: [18, 19] }],
  ])("rejects %s", async (_label, opts) => {
    const b = new Browser();
    const c = await b.contest();
    const r = await b.vote("Mia", picksFor(c.cookies, opts));
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("bad_picks");
  });

  it("needs every newcomer rated except the ones not shipped to everyone", async () => {
    const c = await new Browser().contest();
    const limited = c.cookies.filter((k) => k.grp === "newcomer" && k.limited);
    expect(limited.map((k) => k.name)).toEqual(["Ladylocks"]);
    expect(c.cookies.filter((k) => k.limited).map((k) => k.name).sort()).toEqual(["Krumkaka", "Ladylocks", "Rosettes"]);
    const skipLady = picksFor(c.cookies);
    delete skipLady[limited[0]!.id];
    expect((await new Browser(undefined, "198.51.100.41").vote("Skips Ladylocks", skipLady)).status).toBe(200);
    const required = c.cookies.find((k) => k.grp === "newcomer" && !k.limited)!;
    const skipOther = picksFor(c.cookies);
    delete skipOther[required.id];
    const r = await new Browser(undefined, "198.51.100.42").vote("Skips Another", skipOther);
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("bad_picks");
  });

  it("accepts anywhere from 3 to 5 on Top and on Bottom", async () => {
    const c = await new Browser().contest();
    const r1 = await new Browser(undefined, "198.51.100.31").vote("Three", picksFor(c.cookies, { top: [0, 1, 2], bottom: [17, 18, 19] }));
    expect(r1.status).toBe(200);
    const r2 = await new Browser(undefined, "198.51.100.32").vote("Four Five", picksFor(c.cookies, { top: [0, 1, 2, 3], bottom: [15, 16, 17, 18, 19] }));
    expect(r2.status).toBe(200);
  });

  it("rejects a cookie that is both top and bottom (it can only hold one choice, so the counts break)", async () => {
    const b = new Browser();
    const c = await b.contest();
    const picks = picksFor(c.cookies, { top: [0, 1, 2], bottom: [2, 18, 19] });
    const r = await b.vote("Mia", picks);
    expect(r.status).toBe(400);
  });

  it("requires every newcomer", async () => {
    const b = new Browser();
    const c = await b.contest();
    const picks = picksFor(c.cookies);
    delete picks[c.cookies.find((x) => x.grp === "newcomer")!.id];
    expect((await b.vote("Mia", picks)).body.error).toBe("bad_picks");
  });

  it("takes NA on a newcomer (didn't get one): counts as answered, not as a vote", async () => {
    const b = new Browser();
    const c = await b.contest();
    const r = await b.vote("Mia", picksFor(c.cookies, { newcomers: "na" }));
    expect(r.status).toBe(200);
    const res = (await b.json<{ newcomers: { nice: unknown[]; naughty: unknown[] } }>("GET", "/api/results")).body;
    expect([...res.newcomers.nice, ...res.newcomers.naughty]).toHaveLength(0);
    const votes = (await b.json<{ newcomers: { choice: string | null }[] }[]>("GET", "/api/votes")).body;
    expect(votes[0]!.newcomers.every((n) => n.choice === "na")).toBe(true);
    const p = picksFor(c.cookies);
    p[c.cookies[0]!.id] = "na";
    expect((await new Browser(undefined, "198.51.100.51").vote("Classic NA", p)).status).toBe(400);
  });

  it("rejects keep/trash on a classic and top/bottom on a newcomer", async () => {
    const b = new Browser();
    const c = await b.contest();
    const p1 = picksFor(c.cookies);
    p1[c.cookies[5]!.id] = "keep";
    expect((await b.vote("Mia", p1)).status).toBe(400);
    const p2 = picksFor(c.cookies);
    p2[c.cookies.find((x) => x.grp === "newcomer")!.id] = "top";
    expect((await b.vote("Mia", p2)).status).toBe(400);
  });

  it("rejects cookie ids from outside the contest", async () => {
    const b = new Browser();
    const c = await b.contest();
    const picks = picksFor(c.cookies);
    picks["not-a-real-cookie"] = "keep";
    expect((await b.vote("Mia", picks)).body.error).toBe("bad_picks");
  });

  it("rejects malformed bodies and bad names", async () => {
    const b = new Browser();
    const c = await b.contest();
    expect((await b.json("POST", "/api/ballot", { name: "Mia" })).status).toBe(400);
    expect((await b.vote("M", picksFor(c.cookies))).body.error).toBe("bad_name");
    expect((await b.vote("x".repeat(41), picksFor(c.cookies))).body.error).toBe("bad_name");
    expect((await b.vote("Mia\u0007", picksFor(c.cookies))).body.error).toBe("bad_name");
  });

  it("rejects bodies over 16 KB", async () => {
    const b = new Browser();
    const res = await b.req("POST", "/api/ballot", { name: "Mia", picks: {}, pad: "x".repeat(17 * 1024) });
    expect(res.status).toBe(413);
  });
});

describe("names and the one-vote rule", () => {
  it("normalizes names", () => {
    expect(normalizeName("  José   O'Neil ")).toBe("jose o'neil");
    expect(normalizeName("ＭＩＡ")).toBe("mia");
    expect(displayNameError("Al")).toBeNull();
  });

  it("lets two different people with the same name vote from different devices", async () => {
    const a = new Browser();
    const c = await a.contest();
    const first = await a.vote("Zoë Smith", picksFor(c.cookies));
    expect(first.status).toBe(200);
    const b = new Browser(undefined, "198.51.100.2");
    const second = await b.vote("  zoe   SMITH ", picksFor(c.cookies, { top: [5, 6, 7, 8, 9] }));
    expect(second.status).toBe(200);
    expect(second.body.ballotId).not.toBe(first.body.ballotId);
    const r = await b.json<{ ballots: number }>("GET", "/api/results");
    expect(r.body.ballots).toBe(2);
  });

  it("lists who voted for what, by cookie name, for anyone", async () => {
    const a = new Browser();
    const c = await a.contest();
    // Grandma didn't get Ladylocks (not shipped to everyone), so it's skipped and left off her row.
    const picks = picksFor(c.cookies, { newcomers: ["keep", "trash", "keep", "trash", "keep", "keep"] });
    const lady = c.cookies.find((k) => k.name === "Ladylocks")!;
    delete picks[lady.id];
    expect((await a.vote("Grandma", picks)).status).toBe(200);
    type P = { name: string; photoUrl: string | null };
    const r = await new Browser(undefined, "198.51.100.9").json<{ name: string; top: P[]; bottom: P[]; newcomers: (P & { choice: string | null })[] }[]>(
      "GET",
      "/api/votes",
    );
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(1);
    const row = r.body[0]!;
    expect(row.name).toBe("Grandma");
    expect(row.top).toHaveLength(5);
    expect(row.bottom).toHaveLength(5);
    expect(row.newcomers.map((n) => n.choice)).toEqual(["keep", "trash", "keep", "trash", "keep"]);
    expect(row.newcomers.map((n) => n.name)).toEqual(c.cookies.filter((k) => k.grp === "newcomer" && k.name !== "Ladylocks").map((k) => k.name));
    const names = new Set(c.cookies.map((k) => k.name));
    expect([...row.top, ...row.bottom, ...row.newcomers].every((n) => names.has(n.name))).toBe(true);
  });

  it("/reset forgets this device's ballots so it shows up as a new voter", async () => {
    const a = new Browser();
    const c = await a.contest();
    expect((await a.vote("Grandpa", picksFor(c.cookies))).status).toBe(200);
    expect((await a.json<unknown[]>("GET", "/api/ballot/mine")).body).toHaveLength(1);
    const r = await a.req("GET", "/reset");
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("/?fresh=1");
    expect(r.headers.getSetCookie().filter((x) => /Max-Age=0/i.test(x))).toHaveLength(2);
    expect((await a.json<unknown[]>("GET", "/api/ballot/mine")).body).toHaveLength(0);
    expect((await a.json("GET", "/api/results")).status).toBe(403);
  });

  it("blocks one device from holding two ballots under the same name", async () => {
    const a = new Browser();
    const c = await a.contest();
    expect((await a.vote("Zoë Smith", picksFor(c.cookies))).status).toBe(200);
    const r = await a.vote("  zoe   SMITH ", picksFor(c.cookies));
    expect(r.status).toBe(409);
    expect(r.body.message).toBe("This device already has a ballot with that name. Tap Edit on the results page, or add a last initial.");
  });

  it("never stores a raw IP", async () => {
    const b = new Browser(undefined, "192.0.2.55");
    const c = await b.contest();
    await b.vote("Mia", picksFor(c.cookies));
    const dump = JSON.stringify([
      (await env.DB.prepare("SELECT * FROM voter").all()).results,
      (await env.DB.prepare("SELECT * FROM rate_limit").all()).results,
    ]);
    expect(dump).not.toContain("192.0.2.55");
    expect(dump).toContain(await sha256Hex("192.0.2.55" + "test-salt"));
  });

  it("rate limits ballot writes to 12 per hour per network", async () => {
    const b = new Browser();
    const c = await b.contest();
    for (let i = 0; i < 12; i++) {
      // Fresh device each time so the device cap doesn't interfere.
      const d = new Browser(b.now, b.ip);
      expect((await d.vote(`Voter ${i}`, picksFor(c.cookies))).status).toBe(200);
    }
    const r = await new Browser(b.now, b.ip).vote("Voter 13", picksFor(c.cookies));
    expect(r.status).toBe(429);
    // Another household is unaffected, and the next hour resets.
    expect((await new Browser(b.now, "198.51.100.9").vote("Other", picksFor(c.cookies))).status).toBe(200);
    expect((await new Browser(new Date(b.now.getTime() + 3600_000), b.ip).vote("Later", picksFor(c.cookies))).status).toBe(200);
  });
});

describe("closing time", () => {
  it("accepts one second before and rejects one second after 2026-12-27T07:59:59Z", async () => {
    const c = await new Browser().contest();
    const before = new Browser(new Date("2026-12-27T07:59:58Z"));
    expect((await before.vote("Early", picksFor(c.cookies))).status).toBe(200);
    const lastSecond = new Browser(new Date("2026-12-27T07:59:59.500Z"));
    expect((await lastSecond.vote("Buzzer", picksFor(c.cookies))).status).toBe(200);
    const after = new Browser(new Date("2026-12-27T08:00:00Z"));
    const r = await after.vote("Late", picksFor(c.cookies));
    expect(r.status).toBe(410);
    expect(r.body.error).toBe("closed");
    // And an existing ballot can't be edited after close either.
    const edit = await before.vote("Early", picksFor(c.cookies, { top: [5, 6, 7, 8, 9] }), { ballotId: (await before.json<{ ballotId: string }[]>("GET", "/api/ballot/mine")).body[0]!.ballotId });
    expect(edit.status).toBe(200);
    before.now = new Date("2026-12-27T08:00:01Z");
    const late = await before.vote("Early", picksFor(c.cookies), { ballotId: "x" });
    expect(late.status).toBe(410);
  });

  it("reports closed status from /api/contest after close", async () => {
    const c = await new Browser(new Date("2026-12-27T08:00:00Z")).contest();
    expect(c.status).toBe("closed");
  });
});

describe("devices, updates and personal links", () => {
  it("lets one device hold several ballots, up to 10", async () => {
    const b = new Browser();
    const c = await b.contest();
    for (let i = 0; i < 10; i++) {
      b.ip = `198.51.100.${i}`; // dodge the rate limit; this test is about the device cap
      expect((await b.vote(`Kid ${i}`, picksFor(c.cookies))).status).toBe(200);
    }
    const mine = await b.json<{ name: string }[]>("GET", "/api/ballot/mine");
    expect(mine.body).toHaveLength(10);
    b.ip = "198.51.100.200";
    const r = await b.vote("Kid 11", picksFor(c.cookies));
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("device_full");
  });

  it("updates an owned ballot by ballotId and refuses one this device doesn't own", async () => {
    const a = new Browser();
    const c = await a.contest();
    const created = await a.vote("Mia", picksFor(c.cookies));
    const id = created.body.ballotId!;
    const upd = await a.vote("Mia", picksFor(c.cookies, { top: [5, 6, 7, 8, 9], newcomers: "trash" }), { ballotId: id });
    expect(upd.status).toBe(200);
    expect(upd.body.recoveryToken).toBeUndefined();
    const mine = await a.json<{ ballotId: string; picks: Record<string, string> }[]>("GET", "/api/ballot/mine");
    expect(mine.body).toHaveLength(1);
    expect(Object.values(mine.body[0]!.picks).filter((p) => p === "trash")).toHaveLength(6);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM voter").first<{ n: number }>())!.n).toBe(1);

    const stranger = new Browser(undefined, "198.51.100.3");
    const r = await stranger.vote("Mia", picksFor(c.cookies), { ballotId: id });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("not_yours");
  });

  it("rejects a forged ballot cookie", async () => {
    const a = new Browser();
    const c = await a.contest();
    const id = (await a.vote("Mia", picksFor(c.cookies))).body.ballotId!;
    const forger = new Browser(undefined, "198.51.100.4");
    const fake = btoa(JSON.stringify({ d: "x", ids: [id] })).replace(/=+$/, "");
    forger.jar.set("cv_ballot", `${fake}.AAAA`);
    expect((await forger.vote("Mia", picksFor(c.cookies), { ballotId: id })).status).toBe(403);
  });

  it("claims a ballot with the personal link on another device, then allows editing", async () => {
    const a = new Browser();
    const c = await a.contest();
    const created = await a.vote("Grandpa Joe", picksFor(c.cookies));
    const other = new Browser(undefined, "198.51.100.5");
    expect((await other.json("POST", "/api/ballot/claim", { token: "wrong-token-123456" })).status).toBe(404);
    const claim = await other.json("POST", "/api/ballot/claim", { token: created.body.recoveryToken });
    expect(claim.status).toBe(200);
    expect((await other.json("GET", "/api/results")).status).toBe(200);
    const edit = await other.vote("Grandpa Joe", picksFor(c.cookies, { newcomers: "trash" }), { ballotId: created.body.ballotId });
    expect(edit.status).toBe(200);
  });

  it("rate limits personal-link claims", async () => {
    const b = new Browser(undefined, "198.51.100.77");
    for (let i = 0; i < 12; i++) expect((await b.json("POST", "/api/ballot/claim", { token: `guess-${i}-abcdefgh` })).status).toBe(404);
    expect((await b.json("POST", "/api/ballot/claim", { token: "guess-13-abcdefgh" })).status).toBe(429);
  });
});

describe("results gating", () => {
  it("is 403 before voting, allowed after voting", async () => {
    const b = new Browser();
    const c = await b.contest();
    const before = await b.json("GET", "/api/results");
    expect(before.status).toBe(403);
    expect(before.body.error).toBe("vote_first");
    await b.vote("Mia", picksFor(c.cookies));
    const after = await b.json<{ ballots: number }>("GET", "/api/results");
    expect(after.status).toBe(200);
    expect(after.body.ballots).toBe(1);
  });

  it("is allowed after a name lookup (read-only), and 404s an unknown name", async () => {
    const a = new Browser();
    const c = await a.contest();
    await a.vote("Aunt Sue", picksFor(c.cookies));
    const v = new Browser(undefined, "198.51.100.6");
    expect((await v.json("POST", "/api/results/lookup", { name: "Nobody" })).body.message).toBe("No ballot under that name.");
    expect((await v.json("POST", "/api/results/lookup", { name: "aunt sue" })).status).toBe(200);
    expect((await v.json("GET", "/api/results")).status).toBe(200);
    // Read-only: the view cookie can't edit.
    const mine = await v.json<unknown[]>("GET", "/api/ballot/mine");
    expect(mine.body).toEqual([]);
  });

  it("rate limits name lookups to 20 per hour", async () => {
    const v = new Browser(undefined, "198.51.100.66");
    for (let i = 0; i < 20; i++) expect((await v.json("POST", "/api/results/lookup", { name: `n${i}x` })).status).toBe(404);
    expect((await v.json("POST", "/api/results/lookup", { name: "n21x" })).status).toBe(429);
  });

  it("is public to everyone after close", async () => {
    const c = await new Browser().contest();
    await new Browser().vote("Mia", picksFor(c.cookies));
    const late = new Browser(new Date("2026-12-27T08:00:00Z"), "198.51.100.8");
    const r = await late.json<{ status: string; ballots: number }>("GET", "/api/results");
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("closed");
    expect(r.body.ballots).toBe(1);
  });

  it("shows lists from the very first ballot, with no names", async () => {
    const b = new Browser();
    const c = await b.contest();
    // One ballot gives each classic at most 1 mention, so the 3-mention rule keeps Classics lists empty,
    // but newcomers already have a majority.
    await b.vote("Mia", picksFor(c.cookies, { newcomers: ["keep", "keep", "trash", "trash", "trash", "trash"] }));
    const res = await b.req("GET", "/api/results");
    const text = await res.text();
    const r = JSON.parse(text);
    expect(r.ballots).toBe(1);
    expect(r.newcomers.nice.map((x: { name: string }) => x.name)).toEqual(["Chocolate Orange", "Cornflake Clusters"]);
    expect(r.newcomers.naughty).toHaveLength(4);
    // One ballot already fills both Classics lists (5 Tops, 5 Bottoms).
    expect(r.classics.nice).toHaveLength(5);
    expect(r.classics.naughty).toHaveLength(5);
    expect(text).not.toContain("Mia");
    expect(text.toLowerCase()).not.toContain("baker");
  });
});

describe("Turnstile", () => {
  it("rejects a missing token and passes the documented test token", async () => {
    const b = new Browser();
    const c = await b.contest();
    const missing = await b.json("POST", "/api/ballot", { name: "Mia", picks: picksFor(c.cookies) });
    expect(missing.status).toBe(403);
    expect(missing.body.message).toBe("Please try again.");
    const wrong = await b.vote("Mia", picksFor(c.cookies), { turnstileToken: "not-the-dummy" });
    expect(wrong.status).toBe(403);
    expect((await b.vote("Mia", picksFor(c.cookies))).status).toBe(200);
  });

  it("uses siteverify for real secrets and fails closed", async () => {
    const calls: string[] = [];
    const ok: typeof fetch = async (input) => {
      calls.push(String(input));
      return Response.json({ success: true });
    };
    const bad: typeof fetch = async () => Response.json({ success: false });
    const boom: typeof fetch = async () => {
      throw new Error("network");
    };
    expect(await verifyTurnstile("tok", "real-secret", "1.2.3.4", ok)).toBe(true);
    expect(calls[0]).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(await verifyTurnstile("tok", "real-secret", null, bad)).toBe(false);
    expect(await verifyTurnstile("tok", "real-secret", null, boom)).toBe(false);
    expect(await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", "2x0000000000000000000000000000000AA", null, ok)).toBe(false);
  });
});

describe("media and misc", () => {
  it("streams R2 photos with immutable caching and 404s unknown keys", async () => {
    await env.MEDIA.put("2026-christmas/abc123.jpg", new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: "image/jpeg" } });
    const b = new Browser();
    const res = await b.req("GET", "/img/2026-christmas/abc123.jpg");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect((await b.req("GET", "/img/2026-christmas/nope.jpg")).status).toBe(404);
    expect((await b.req("GET", "/img/no-folder.jpg")).status).toBe(404);
  });

  it("refuses cross-origin POSTs", async () => {
    const b = new Browser();
    const res = await b.req("POST", "/api/results/lookup", { name: "x" }, { Origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });
});

describe("old addresses", () => {
  it.each(["cookies.kyngrove.com", "www.thecookiething.com"])("%s sends people to thecookiething.com, same path", async (host) => {
    const app = createApp({ now: () => OPEN_TIME, fetch });
    const ctx = createExecutionContext();
    const res = await app.fetch(new Request(`https://${host}/votes?x=1`), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("https://thecookiething.com/votes?x=1");
  });
});
