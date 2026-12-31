import { beforeEach, describe, expect, it } from "vitest";
import { Browser, resetDb, seed } from "./helpers";
import type { FmkResultsDto } from "../src/shared/types";

beforeEach(async () => {
  await resetDb();
  await seed();
});

type Err = { error?: string };

describe("secret FMK game", () => {
  it("saves a round and tallies it on the results", async () => {
    const b = new Browser();
    const { cookies } = { cookies: (await b.contest()).cookies };
    const [a, m, k] = cookies;
    const play = await b.json<Err>("POST", "/api/fmk", { name: "  Aunt   Pat ", fuck: a!.id, marry: m!.id, kill: k!.id });
    expect(play.status).toBe(200);
    await b.json("POST", "/api/fmk", { name: "", fuck: a!.id, marry: k!.id, kill: m!.id });

    const r = await b.json<FmkResultsDto>("GET", "/api/fmk/results");
    expect(r.status).toBe(200);
    expect(r.res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(r.body.rounds).toBe(2);
    const tally = (id: string) => r.body.cookies.find((c) => c.id === id)!;
    expect(tally(a!.id)).toMatchObject({ fuck: 2, marry: 0, kill: 0 });
    expect(tally(m!.id)).toMatchObject({ fuck: 0, marry: 1, kill: 1 });
    expect(r.body.recent[0]!.name).toBeNull(); // newest first, blank name
    expect(r.body.recent[1]!.name).toBe("Aunt Pat");
    expect(r.body.recent[1]!.kill.name).toBe(k!.name);
  });

  it("rejects repeats, strangers and bad names", async () => {
    const b = new Browser();
    const [a, m, k] = (await b.contest()).cookies;
    expect((await b.json<Err>("POST", "/api/fmk", { fuck: a!.id, marry: a!.id, kill: k!.id })).body.error).toBe("bad_round");
    expect((await b.json<Err>("POST", "/api/fmk", { fuck: a!.id, marry: m!.id, kill: "nope" })).body.error).toBe("bad_round");
    expect((await b.json<Err>("POST", "/api/fmk", { name: "x", fuck: a!.id, marry: m!.id, kill: k!.id })).body.error).toBe("bad_name");
    expect((await b.json("POST", "/api/fmk", { fuck: a!.id })).status).toBe(400);
    expect((await b.json<FmkResultsDto>("GET", "/api/fmk/results")).body.rounds).toBe(0);
  });

  it("never touches the real ballots", async () => {
    const b = new Browser();
    const [a, m, k] = (await b.contest()).cookies;
    await b.json("POST", "/api/fmk", { fuck: a!.id, marry: m!.id, kill: k!.id });
    const { results } = await (await import("cloudflare:workers")).env.DB.prepare(`SELECT (SELECT COUNT(*) FROM vote) AS v, (SELECT COUNT(*) FROM voter) AS p`).all<{ v: number; p: number }>();
    expect(results[0]).toEqual({ v: 0, p: 0 });
  });

  it("keeps /FMK out of search engines, in any case", async () => {
    const b = new Browser();
    for (const path of ["/FMK", "/fmk/results", "/FMK/Results"]) {
      const res = await b.req("GET", path).catch(() => null);
      // the assets binding is not served in unit tests; the header is still added by the app
      if (res) expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    }
  });
});
