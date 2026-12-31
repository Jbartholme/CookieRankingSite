import { describe, expect, it } from "vitest";
import { curiosity, firstTapped, fmkRoundsFor, fmkSummary, topBy } from "../client/src/adminStats";
import type { AdminFmkDto, AdminRowDto } from "../src/shared/track";


const arow = (name: string, over: Partial<AdminRowDto> = {}): AdminRowDto => ({
  id: name, name, createdAt: "", updatedAt: "", top: [], bottom: [], newcomers: [], pickOrder: null, lateNight: false, sharedDevice: false, activity: [], run: [], ...over,
});
const act = (event: string, count = 1) => ({ event, count, firstAt: "", lastAt: "" });

describe("admin stats", () => {
  it("most curious: distinct pages and eggs, then total visits; nobody with zero", () => {
    const rows = [arow("A", { activity: [act("page_home"), act("egg_konami", 5)] }), arow("B", { activity: [act("page_home"), act("egg_bite")] }), arow("C")];
    expect(topBy(rows, (r) => curiosity(r).distinct, (r) => curiosity(r).total)).toEqual({ names: ["A"], value: 2 });
    expect(topBy([arow("C")], (r) => curiosity(r).distinct)).toBeNull();
  });
  it("first tapped only uses unedited ballots and needs a repeat", () => {
    const o = (name: string) => ({ pickOrder: [{ name, choice: "top" as const }] });
    expect(firstTapped([arow("A", o("Spritz")), arow("B", o("Spritz")), arow("C", o("Fudge")), arow("D")])).toEqual({ cookies: { names: ["Spritz"], value: 2 }, ballots: 3 });
    expect(firstTapped([arow("A", o("Spritz")), arow("B", o("Fudge"))]).cookies).toBeNull();
  });
  it("FMK summary: most married and killed, names matched loosely and flagged as guesses", () => {
    const play = (name: string | null, marry: string, kill: string): AdminFmkDto => ({ name, fuck: "x", marry, kill, at: "" });
    const plays = [play("ann ", "Spritz", "Tassies"), play("Ann", "Spritz", "Fudge"), play(null, "Fudge", "Tassies"), play("Zed", "Fudge", "Tassies")];
    const s = fmkSummary(plays, [arow("Ann")]);
    expect(s.rounds).toBe(4);
    expect(s.named).toBe(3);
    expect(s.married).toEqual({ names: ["Fudge", "Spritz"], value: 2 });
    expect(s.killed).toEqual({ names: ["Tassies"], value: 3 });
    expect(s.players[0]).toMatchObject({ rounds: 2, voter: true });
    expect(s.players[1]).toMatchObject({ name: "Zed", voter: false });
    expect(fmkRoundsFor("Ann", plays)).toBe(2);
  });
});
