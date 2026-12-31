import { describe, expect, it } from "vitest";
import { cookieMatches } from "../client/src/twins";
import type { Choice, ContestDto, VoterPicksDto } from "../src/shared/types";

const NAMES = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
const contest = { cookies: NAMES.map((n) => ({ id: n.toLowerCase(), name: n, grp: "classic", limited: false })) } as unknown as ContestDto;
const ballot = (name: string, top: string[], bottom: string[]) => ({
  ballotId: "me",
  name,
  picks: Object.fromEntries([...top.map((n) => [n.toLowerCase(), "top"]), ...bottom.map((n) => [n.toLowerCase(), "bottom"])]) as Record<string, Choice>,
});
const row = (name: string, top: string[], bottom: string[]): VoterPicksDto => ({
  name,
  top: top.map((n) => ({ name: n, photoUrl: null })),
  bottom: bottom.map((n) => ({ name: n, photoUrl: null })),
  newcomers: [],
});
const me = ballot("Jordan", ["A", "B", "C", "D", "E"], ["H", "I", "J", "K", "L"]);
const mine = row("Jordan", ["A", "B", "C", "D", "E"], ["H", "I", "J", "K", "L"]);

describe("cookie twin and grinch", () => {
  it("needs at least 3 shared picks on that list", () => {
    const r = cookieMatches(contest, me, [mine, row("Ann", ["A", "B", "F"], ["H", "I", "G"])]);
    expect(r.twin).toBeNull();
    expect(r.grinch).toBeNull();
  });
  it("picks the closest match, not just anyone over 3", () => {
    const r = cookieMatches(contest, me, [mine, row("Ann", ["A", "B", "C"], ["F"]), row("Bo", ["A", "B", "C", "D"], ["H", "I", "J"])]);
    expect(r.twin).toEqual({ names: ["Bo"], shared: ["A", "B", "C", "D"] });
    expect(r.grinch).toEqual({ names: ["Bo"], shared: ["H", "I", "J"] });
  });
  it("breaks a tie by agreement on the other list, then shows everyone still tied", () => {
    const r = cookieMatches(contest, me, [
      mine,
      row("Ann", ["A", "B", "C"], ["F", "G"]),
      row("Bo", ["A", "B", "D"], ["H", "G"]),
      row("Cy", ["C", "D", "E"], ["I", "F"]),
    ]);
    expect(r.twin?.names).toEqual(["Bo", "Cy"]);
  });
  it("never matches you with your own ballot, but does match someone else with your name", () => {
    expect(cookieMatches(contest, me, [mine]).twin).toBeNull();
    const r = cookieMatches(contest, me, [mine, row("Jordan", ["A", "B", "C"], ["F", "G"])]);
    expect(r.twin?.names).toEqual(["Jordan"]);
  });
});
