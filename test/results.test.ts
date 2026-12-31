import { describe, expect, it } from "vitest";
import { computeResults, wilsonScore, type Tally } from "../src/worker/lib/results";
import type { CookieDto } from "../src/shared/types";

const classic = (name: string): CookieDto => ({ id: name, grp: "classic", name, description: "", photoUrl: null, limited: false });
const newcomer = (name: string): CookieDto => ({ id: name, grp: "newcomer", name, description: "", photoUrl: null, limited: false });
const t = (p: Partial<Tally>): Tally => ({ top: 0, bottom: 0, keep: 0, trash: 0, ...p });

function run(cookies: CookieDto[], tallies: Record<string, Partial<Tally>>, ballots: number) {
  return computeResults({
    cookies,
    tallies: new Map(Object.entries(tallies).map(([k, v]) => [k, t(v)])),
    ballots,
    version: 1,
    status: "open",
  });
}

describe("classics lists (net score)", () => {
  const cookies = ["Apple", "Berry", "Cocoa", "Date", "Elf", "Fig", "Ginger"].map(classic);

  it("ranks Nice by Wilson score of the Top share; Naughty by the Bottom share", () => {
    const r = run(
      cookies,
      {
        Apple: { top: 5, bottom: 1 }, // net 4
        Berry: { top: 4, bottom: 0 }, // net 4, fewer tops than Apple
        Cocoa: { top: 3, bottom: 0 }, // net 3
        Date: { top: 0, bottom: 4 }, // net -4
        Elf: { top: 1, bottom: 4 }, // net -3
        Fig: { top: 2, bottom: 2 }, // net 0 -> neither list
        Ginger: { top: 2, bottom: 0 }, // net 2
      },
      10,
    );
    expect(r.classics.nice.map((x) => x.name)).toEqual(["Berry", "Cocoa", "Apple", "Ginger"]);
    expect(r.classics.nice.map((x) => x.rank)).toEqual([1, 2, 3, 4]);
    expect(r.classics.naughty.map((x) => x.name)).toEqual(["Date", "Elf"]);
    expect(r.classics.middle.map((x) => x.name)).toEqual(["Fig"]);
    expect(r.classics.all.map((x) => x.name)).toEqual(cookies.map((c) => c.name));
  });

  it("lists a cookie from its first mention (a handful of ballots still fills both lists)", () => {
    const r = run(cookies, { Apple: { top: 1 }, Berry: { top: 3 }, Cocoa: { bottom: 1 }, Date: { bottom: 3 } }, 1);
    expect(r.classics.nice.map((x) => x.name)).toEqual(["Berry", "Apple"]);
    expect(r.classics.naughty.map((x) => x.name)).toEqual(["Date", "Cocoa"]);
    expect(r.classics.middle.map((x) => x.name)).toEqual(["Elf", "Fig", "Ginger"]);
  });

  it("marks ties with a shared rank number", () => {
    const r = run(cookies, { Apple: { top: 3 }, Berry: { top: 3 }, Cocoa: { top: 4, bottom: 2 }, Date: { top: 2, bottom: 1 } }, 9);
    // Cocoa: net 2 top 4; Date: net 1 (3 mentions). Apple/Berry: net 3 top 3 (tie).
    expect(r.classics.nice.map((x) => [x.name, x.rank, x.tie])).toEqual([
      ["Apple", 1, true],
      ["Berry", 1, true],
      ["Cocoa", 3, false],
      ["Date", 4, false],
    ]);
  });
});

describe("wilsonScore", () => {
  it("rewards more votes at the same share and scores no votes 0", () => {
    expect(wilsonScore(1, 1)).toBe(20.7);
    expect(wilsonScore(7, 7)).toBe(64.6);
    expect(wilsonScore(6, 12)).toBeGreaterThan(wilsonScore(2, 4));
    expect(wilsonScore(0, 0)).toBe(0);
  });
});

describe("split classics and newcomer tie-breaks", () => {
  it("orders net-0 classics by Tops; unvoted cookies come last", () => {
    const cs = ["Apple", "Berry", "Cocoa"].map(classic);
    const r = run(cs, { Apple: {}, Berry: { top: 6, bottom: 6 }, Cocoa: { top: 2, bottom: 2 } }, 5);
    expect(r.classics.middle.map((x) => x.name)).toEqual(["Berry", "Cocoa", "Apple"]);
  });

  it("ranks newcomers by Wilson score", () => {
    const cs = ["Cran", "Lady", "Corn"].map(newcomer);
    const r = run(cs, { Corn: { keep: 11, trash: 5 }, Cran: { keep: 11, trash: 3 }, Lady: { keep: 11, trash: 4 } }, 17);
    expect(r.newcomers.nice.map((x) => [x.name, x.rank])).toEqual([["Cran", 1], ["Lady", 2], ["Corn", 3]]);
  });
});

describe("newcomer lists (strict majority)", () => {
  const cookies = ["Orange", "Fog", "Mint", "Pear"].map(newcomer);

  it("needs strictly more than 50%; exactly 50% is a split; never on both lists", () => {
    const r = run(
      cookies,
      { Orange: { keep: 7, trash: 3 }, Fog: { keep: 5, trash: 5 }, Mint: { keep: 2, trash: 8 }, Pear: { keep: 6, trash: 4 } },
      10,
    );
    expect(r.newcomers.nice.map((x) => x.name)).toEqual(["Orange", "Pear"]);
    expect(r.newcomers.naughty.map((x) => x.name)).toEqual(["Mint"]);
    expect(r.newcomers.split.map((x) => x.name)).toEqual(["Fog"]);
    const nice = new Set(r.newcomers.nice.map((x) => x.id));
    expect(r.newcomers.naughty.some((x) => nice.has(x.id))).toBe(false);
    expect(r.newcomers.nice[0]!.keepPct).toBeCloseTo(0.7);
  });

  it("works with the very first ballot", () => {
    const r = run(cookies, { Orange: { keep: 1 }, Fog: { trash: 1 }, Mint: { keep: 1 }, Pear: { trash: 1 } }, 1);
    expect(r.newcomers.nice.map((x) => x.name)).toEqual(["Mint", "Orange"]);
    expect(r.newcomers.nice.every((x) => x.rank === 1 && x.tie)).toBe(true);
    expect(r.newcomers.naughty).toHaveLength(2);
  });

  it("counts only ballots that rated the newcomer (ballots sent before it joined the plate)", () => {
    // 10 ballots, but only 4 rated Pear: 1 keep, 3 trash -> Naughty, 75% trash.
    const r = run(cookies, { Orange: { keep: 7, trash: 3 }, Pear: { keep: 1, trash: 3 } }, 10);
    expect(r.newcomers.naughty.map((x) => x.name)).toEqual(["Pear"]);
    expect(r.newcomers.naughty[0]!.trashPct).toBeCloseTo(0.75);
  });

  it("handles zero ballots", () => {
    const r = run(cookies, {}, 0);
    expect(r.newcomers.nice).toEqual([]);
    expect(r.newcomers.split).toHaveLength(4);
  });
});
