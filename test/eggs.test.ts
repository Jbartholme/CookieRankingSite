import { isLateNight, lateNightBallot } from "../src/shared/late-night";
import { earnedByRow } from "../client/src/achievements";
import { describe, expect, it } from "vitest";
import { eggNow, seasonalLine, soupCountdown } from "../client/src/eggs/dates";
import { fakeIngredients } from "../client/src/eggs/ingredients";
import { KONAMI, konamiStep, swipeToStep } from "../client/src/eggs/konami";

describe("seasonal lines (Pacific time)", () => {
  it("Christmas Eve starts at midnight Pacific, not UTC", () => {
    expect(seasonalLine(new Date("2026-12-24T07:59:00Z"))).toBeNull(); // 11:59 PM Dec 23 Pacific
    expect(seasonalLine(new Date("2026-12-24T08:00:00Z"))).toBe("French onion soup is on.");
    expect(seasonalLine(new Date("2026-12-25T07:59:00Z"))).toBe("French onion soup is on.");
  });
  it("after Christmas: cookie hangover, until Epiphany", () => {
    expect(seasonalLine(new Date("2026-12-26T20:00:00Z"))).toBe("Cookie hangover? Same.");
    expect(seasonalLine(new Date("2027-01-06T20:00:00Z"))).toBe("Cookie hangover? Same.");
    expect(seasonalLine(new Date("2027-01-07T20:00:00Z"))).toBeNull();
    expect(seasonalLine(new Date("2026-12-19T20:00:00Z"))).toBeNull();
  });
  it("counts down to Christmas Eve, then soup, then next year", () => {
    expect(soupCountdown(new Date("2026-12-23T08:00:00Z"))).toEqual({ kind: "counting", days: 1, hours: 0, minutes: 0, seconds: 0 });
    expect(soupCountdown(new Date("2026-12-24T07:59:30Z"))).toEqual({ kind: "counting", days: 0, hours: 0, minutes: 0, seconds: 30 });
    expect(soupCountdown(new Date("2026-12-24T20:00:00Z"))).toEqual({ kind: "soup" });
    const after = soupCountdown(new Date("2026-12-26T08:00:00Z"));
    expect(after.kind === "counting" && after.days).toBe(363);
  });
  it("?today= previews a day", () => {
    expect(seasonalLine(eggNow("?today=2026-12-24"))).toBe("French onion soup is on.");
    expect(eggNow("?today=nope").getTime()).toBeGreaterThan(0);
  });
});

describe("fake ingredients", () => {
  it("are stable, three items, and funny for the classics", () => {
    expect(fakeIngredients("Spritz")).toBe("butter, more butter, a cookie press older than Grandpa");
    const a = fakeIngredients("London Fog");
    expect(a).toBe(fakeIngredients("London Fog"));
    expect(a.split(", ")).toHaveLength(3);
  });
});

describe("Konami code", () => {
  const run = (steps: string[]) => {
    let p = 0;
    let done = false;
    for (const s of steps) ({ progress: p, done } = konamiStep(p, s));
    return done;
  };
  it("completes on the exact sequence, and survives an extra up at the start", () => {
    expect(run([...KONAMI])).toBe(true);
    expect(run(["up", ...KONAMI])).toBe(true);
    expect(run(["up", "up", "down", "left"])).toBe(false);
    expect(run([...KONAMI.slice(0, 9), "b"])).toBe(false);
  });
  it("reads swipes", () => {
    expect(swipeToStep(0, -80)).toBe("up");
    expect(swipeToStep(90, 10)).toBe("right");
    expect(swipeToStep(5, 5)).toBeNull();
  });
});


describe("Midnight Snacker (11 PM to 3 AM Pacific)", () => {
  it("uses Pacific hours", () => {
    expect(isLateNight("2026-12-20T06:59:00Z")).toBe(false); // 10:59 PM PST
    expect(isLateNight("2026-12-20T07:00:00Z")).toBe(true); // 11:00 PM
    expect(isLateNight("2026-12-20T10:59:00Z")).toBe(true); // 2:59 AM
    expect(isLateNight("2026-12-20T11:00:00Z")).toBe(false); // 3:00 AM
    expect(isLateNight(null)).toBe(false);
  });
  it("counts the first send or the latest change", () => {
    expect(lateNightBallot("2026-12-20T20:00:00Z", "2026-12-21T08:30:00Z")).toBe(true);
    expect(lateNightBallot("2026-12-20T20:00:00Z", "2026-12-20T21:00:00Z")).toBe(false);
  });
  it("unlocks the bonus achievement", () => {
    const row = { name: "Owl", top: [], bottom: [], newcomers: [] };
    expect(earnedByRow({ ...row, lateNight: true }).map((a) => a.id)).toContain("snacker");
    expect(earnedByRow(row).map((a) => a.id)).not.toContain("snacker");
  });
});
