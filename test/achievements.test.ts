import { describe, expect, it } from "vitest";
import { cardText, earnedBy, earnedByRow } from "../client/src/achievements";
import type { Choice, ContestDto } from "../src/shared/types";

const NAMES = [
  ["Chocolate Orange", "newcomer"], ["Cornflake Clusters", "newcomer"], ["Cranberry Orange Shortbread", "newcomer"], ["Havreflarn", "newcomer"], ["London Fog", "newcomer"],
  ["Fudge", "classic"], ["Fudge Nut Cupcakes", "classic"], ["Gingerbread", "classic"], ["Grinch", "classic"], ["Hot Chocolate Pinwheels", "classic"],
  ["Krumkaka", "classic"], ["Lemon Tea Squares", "classic"], ["Macaroons", "classic"], ["Pecan Balls", "classic"], ["Rock-a-byes (Krokta)", "classic"],
  ["Rosettes", "classic"], ["Sandbakkels", "classic"], ["Scotch Shortbread", "classic"], ["Sparkling Butter Toffee", "classic"], ["Spritz", "classic"],
  ["Sugar Cutouts", "classic"], ["Tassies", "classic"], ["Pinwheels", "classic"], ["Tea Cakes", "classic"],
] as const;
const contest = {
  cookies: [...NAMES.map(([name, grp]) => ({ id: name, name, grp, limited: false })), { id: "Ladylocks", name: "Ladylocks", grp: "newcomer", limited: true }],
} as unknown as ContestDto;
const NEW = NAMES.filter(([, g]) => g === "newcomer").map(([n]) => n);
const ids = (picks: Record<string, Choice>) => earnedBy(contest, { ballotId: "b", name: "Test", picks }).map((a) => a.id);
// A full, ordinary ballot: newcomers split 3 keep / 2 trash.
const rate = (keep: string[]) => Object.fromEntries(NEW.map((n) => [n, keep.includes(n) ? "keep" : "trash"])) as Record<string, Choice>;

describe("achievements", () => {
  it("an ordinary ballot unlocks nothing just for rating the newcomers", () => {
    // Keeps Chocolate Orange / Havreflarn / Cranberry Orange; none of their lists reach the threshold.
    expect(ids({ Gingerbread: "top", Macaroons: "top", Pinwheels: "top", Fudge: "bottom", Tassies: "bottom", Grinch: "bottom", ...rate(["Chocolate Orange", "Havreflarn", "London Fog"]) })).toEqual(["stink"]);
  });
  it("Shiny New Cookie Club / Fear of Change: every newcomer you rated, at least 3", () => {
    expect(ids(rate(NEW))).toContain("early");
    expect(ids(rate(NEW.slice(0, 4)))).not.toContain("early");
    expect(ids(rate([]))).toContain("fear");
    expect(ids(rate(["London Fog"]))).not.toContain("fear");
    // NA (didn't get one) doesn't spoil it, and doesn't count toward the 3.
    expect(ids({ ...rate(NEW), "London Fog": "na", Havreflarn: "na" })).toContain("early");
    expect(ids({ ...rate([]), "London Fog": "na" })).toContain("fear");
    expect(ids({ "Chocolate Orange": "keep", "Cornflake Clusters": "keep", Havreflarn: "na", "London Fog": "na", "Cranberry Orange Shortbread": "na" })).not.toContain("early");
    // Ladylocks counts like any other newcomer once rated.
    expect(ids({ ...rate(NEW), Ladylocks: "trash" })).not.toContain("early");
    expect(ids({ ...rate(NEW), Ladylocks: "keep" })).toContain("early");
  });
  it("named newcomers count: Keep as Top, Trash as Bottom", () => {
    expect(ids({ Krumkaka: "top", Rosettes: "top", Havreflarn: "keep" })).toContain("dala");
    expect(ids({ "Cornflake Clusters": "keep" })).toContain("frankie");
    expect(ids({ Fudge: "top", "Fudge Nut Cupcakes": "top", "Chocolate Orange": "keep" })).toContain("cocoa");
    expect(ids({ Spritz: "bottom", "Cornflake Clusters": "trash" })).toContain("heart");
    expect(ids({ Krumkaka: "bottom", Rosettes: "bottom", Havreflarn: "trash" })).toContain("deported");
    expect(ids({ Fudge: "bottom", "Chocolate Orange": "trash" })).toContain("chocvillain");
    expect(ids({ "London Fog": "keep", "Lemon Tea Squares": "top", "Scotch Shortbread": "top" })).toContain("sweater");
    expect(ids({ "Chocolate Orange": "keep", "Lemon Tea Squares": "top" })).toContain("citrus");
  });
  it("thresholds", () => {
    expect(ids({ Spritz: "bottom" })).not.toContain("heart"); // needs 2 now
    expect(ids({ Krumkaka: "bottom", Rosettes: "bottom" })).not.toContain("deported"); // needs 3 now
    expect(ids({ Fudge: "top", "Hot Chocolate Pinwheels": "top", "Pecan Balls": "top" })).toEqual([]);
    expect(ids({ Fudge: "top", "Hot Chocolate Pinwheels": "top", "Fudge Nut Cupcakes": "top" })).toEqual(["cocoa"]);
    expect(ids({ "Fudge Nut Cupcakes": "top", Tassies: "top" })).toEqual(["nut"]);
    // Spritz is out of Butter Believer, so one Spritz pick unlocks at most Uff Da / Frankie.
    expect(ids({ Spritz: "top", "Scotch Shortbread": "top", Sandbakkels: "top" })).not.toContain("butter");
    expect(ids({ "Sparkling Butter Toffee": "top", "Scotch Shortbread": "top", Sandbakkels: "top" })).toContain("butter");
  });
  it("Bottom side: Grinch cookie, chocolate and butter haters", () => {
    expect(ids({ Grinch: "bottom", Fudge: "bottom", "Hot Chocolate Pinwheels": "bottom", Sandbakkels: "bottom", "Sparkling Butter Toffee": "bottom" })).toEqual(["stink", "chocvillain", "humbutter"]);
  });
});

describe("achievement card text", () => {
  it("fills in the name and the cookies the voter picked", () => {
    const b = { ballotId: "b", name: "Mia", picks: { Krumkaka: "top", Rosettes: "top", Havreflarn: "keep", Spritz: "bottom" } as Record<string, Choice> };
    const dala = earnedBy(contest, b).find((a) => a.id === "dala")!;
    expect(cardText(dala, contest, b).message).toBe("Uff da, Mia! You picked Havreflarn, Krumkaka and Rosettes. That’s real Scandinavian taste.");
    expect(cardText(dala, contest, b).sign).toBe("Skål, the Vikings");
  });
});

describe("achievements page", () => {
  it("works out the same achievements from a /api/votes row (names only)", () => {
    const c = (name: string) => ({ name, photoUrl: null });
    const row = {
      name: "Mia",
      top: [c("Krumkaka"), c("Rosettes"), c("Spritz")],
      bottom: [c("Grinch"), c("Fudge"), c("Hot Chocolate Pinwheels")],
      newcomers: [{ ...c("Havreflarn"), choice: "keep" as const }, { ...c("London Fog"), choice: "na" as const }],
    };
    const picks = { Krumkaka: "top", Rosettes: "top", Spritz: "top", Grinch: "bottom", Fudge: "bottom", "Hot Chocolate Pinwheels": "bottom", Havreflarn: "keep", "London Fog": "na" } as Record<string, Choice>;
    expect(earnedByRow(row).map((a) => a.id)).toEqual(ids(picks));
    expect(earnedByRow(row).map((a) => a.id)).toEqual(["dala", "frankie", "stink", "chocvillain"]);
  });
});
