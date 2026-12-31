import { describe, expect, it } from "vitest";
import { dealThree, type DeckState } from "../client/src/fmk/deck";

const ids = Array.from({ length: 27 }, (_, i) => `c${i}`);

describe("fmk deck", () => {
  it("shows every cookie before any repeats and never repeats within a round", () => {
    let st: DeckState | null = null;
    const seen: string[] = [];
    for (let r = 0; r < 9; r++) {
      const d = dealThree(ids, st);
      expect(new Set(d.picks).size).toBe(3);
      seen.push(...d.picks);
      st = d.state;
    }
    expect(new Set(seen).size).toBe(27);
    for (let r = 0; r < 200; r++) {
      const d = dealThree(ids, st);
      expect(new Set(d.picks).size).toBe(3);
      expect(d.picks.filter((x) => st!.prev.includes(x))).toEqual([]);
      seen.push(...d.picks);
      st = d.state;
    }
    const counts = new Map<string, number>();
    for (const s of seen) counts.set(s, (counts.get(s) ?? 0) + 1);
    const vals = [...counts.values()];
    expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
  });
  it("handles a changed cookie list and a bad state", () => {
    const d = dealThree(ids, null);
    const next = ["c0", "c1", "c2", "new1", "new2"];
    const e = dealThree(next, d.state);
    expect(e.picks.every((x) => next.includes(x))).toBe(true);
    expect(new Set(e.picks).size).toBe(3);
    expect(dealThree(["a", "b", "c"], null).picks.sort()).toEqual(["a", "b", "c"]);
  });
});
