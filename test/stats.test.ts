import { describe, expect, it } from "vitest";
import { achievementAwards, agreement, lovedPairs, mostDivisive, runChamps } from "../client/src/stats";
import type { RunBoardDto, VoterPicksDto } from "../src/shared/types";

const c = (name: string) => ({ name, photoUrl: null });
const row = (name: string, top: string[], bottom: string[], keep: string[] = [], trash: string[] = []): VoterPicksDto => ({
  name,
  top: top.map(c),
  bottom: bottom.map(c),
  newcomers: [...keep.map((n) => ({ ...c(n), choice: "keep" as const })), ...trash.map((n) => ({ ...c(n), choice: "trash" as const }))],
});

describe("fun stats", () => {
  it("most divisive needs 2+ on each side and shows ties", () => {
    expect(mostDivisive([row("A", ["Tassies"], []), row("B", [], ["Tassies"])])).toBeNull();
    const rows = [row("A", ["Tassies", "Fudge"], []), row("B", ["Tassies", "Fudge"], []), row("C", [], ["Tassies", "Fudge"]), row("D", [], ["Tassies", "Fudge"]), row("E", ["Spritz"], [])];
    expect(mostDivisive(rows)).toEqual({ names: ["Fudge", "Tassies"], good: 2, bad: 2 });
    // Newcomer Keep/Trash count too; more total votes breaks an equal split.
    const more = [...rows, row("F", ["Tassies"], []), row("G", [], ["Tassies"])];
    expect(mostDivisive(more)?.names).toEqual(["Tassies"]);
  });
  it("agreeable voter follows the crowd, rebel goes against it; too few ballots say nothing", () => {
    const crowd = ["Spritz", "Fudge"];
    const rows = [row("A", crowd, ["Tassies"]), row("B", crowd, ["Tassies"]), row("C", crowd, ["Tassies"]), row("Rex", ["Tassies"], crowd)];
    const a = agreement(rows)!;
    expect(a.agreeable.names).toEqual(["A", "B", "C"]);
    expect(a.rebel.names).toEqual(["Rex"]);
    expect(agreement(rows.slice(0, 3))).toBeNull();
    // identical ballots: nobody to crown
    expect(agreement([row("A", crowd, []), row("B", crowd, []), row("C", crowd, []), row("D", crowd, [])])).toBeNull();
  });
  it("loved pairs need 3 people and are phrased from the less popular cookie", () => {
    const rows = [row("A", ["Spritz", "Fudge"], []), row("B", ["Spritz", "Fudge"], []), row("C", ["Spritz", "Fudge"], []), row("D", ["Spritz"], []), row("E", ["Spritz"], [])];
    expect(lovedPairs(rows)).toEqual([{ a: "Fudge", b: "Spritz", people: 3, ofA: 3 }]);
    expect(lovedPairs(rows.slice(0, 2))).toEqual([]);
  });
  it("achievement awards: most and rarest", () => {
    const rows = [
      row("A", ["Spritz"], ["Grinch"]),
      row("B", ["Spritz"], []),
      row("C", [], []),
      row("D", [], []),
    ];
    const aw = achievementAwards(rows);
    expect(aw.most?.names).toEqual(["A"]);
    expect(aw.rarest?.names).toEqual(["A"]);
    expect(achievementAwards([row("X", [], [])]).most).toBeNull();
  });
  it("Reindeer Run champs per mode, ties together", () => {
    const m = (cookies: { name: string; value: number }[]) => ({ cookies: cookies.map((r) => ({ ...r, mine: false })), meters: [], players: cookies.length });
    const board = { beginner: m([]), normal: m([{ name: "Ann", value: 9 }, { name: "Bo", value: 9 }, { name: "Cy", value: 4 }]), insane: m([{ name: "Di", value: 2 }]) } as RunBoardDto;
    expect(runChamps(board)).toEqual([
      { mode: "normal", names: ["Ann", "Bo"], cookies: 9 },
      { mode: "insane", names: ["Di"], cookies: 2 },
    ]);
  });
});

describe("GET /api/stats/times", () => {
  it("names the first and latest voter and nothing else", async () => {
    const { Browser, picksFor, resetDb, seed } = await import("./helpers");
    await resetDb();
    await seed();
    const none = await new Browser().json<{ first: unknown; last: unknown }>("GET", "/api/stats/times");
    expect(none.body).toEqual({ first: null, last: null });
    const a = new Browser();
    const ct = await a.contest();
    await a.vote("Ann", picksFor(ct.cookies, { top: [0, 1, 2], bottom: [3, 4, 5] }));
    const b = new Browser(undefined, "203.0.113.9");
    await b.vote("Bo", picksFor(ct.cookies, { top: [6, 7, 8], bottom: [9, 10, 11] }));
    const res = await new Browser().json<{ first: { name: string; at: string }; last: { name: string; at: string } }>("GET", "/api/stats/times");
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.first).sort()).toEqual(["at", "name"]);
    expect(["Ann", "Bo"]).toContain(res.body.first.name); // the test clock is frozen, so both share one instant
    expect(["Ann", "Bo"]).toContain(res.body.last.name);
  });
});
