import { describe, expect, it } from "vitest";
import { earnedBy } from "../client/src/achievements";
import type { Choice, ContestDto } from "../src/shared/types";

const NAMES = [
  ["Chocolate Orange", "newcomer"], ["Cornflake Clusters", "newcomer"], ["Cranberry Orange Shortbread", "newcomer"], ["Havreflarn", "newcomer"], ["London Fog", "newcomer"],
  ["Fudge", "classic"], ["Fudge Nut Cupcakes", "classic"], ["Gingerbread", "classic"], ["Grinch", "classic"], ["Hot Chocolate Pinwheels", "classic"],
  ["Krumkaka", "classic"], ["Lemon Tea Squares", "classic"], ["Macaroons", "classic"], ["Pecan Balls", "classic"], ["Rock-a-byes (Krokta)", "classic"],
  ["Rosettes", "classic"], ["Sanbaskles", "classic"], ["Scotch Shortbread", "classic"], ["Sparkling Butter Toffee", "classic"], ["Spritz", "classic"],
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
    expect(ids({ Gingerbread: "top", Macaroons: "top", Pinwheels: "top", Fudge: "bottom", Tassies: "bottom", Grinch: "bottom", ...rate(["Chocolate Orange", "Cornflake Clusters", "Havreflarn"]) })).toEqual(["stink"]);
  });
  it("Early Adopter / Fear of Change need every newcomer Kept / Trashed", () => {
    expect(ids(rate(NEW))).toContain("early");
    expect(ids(rate(NEW.slice(0, 4)))).not.toContain("early");
    expect(ids(rate([]))).toContain("fear");
    expect(ids(rate(["London Fog"]))).not.toContain("fear");
    // Ladylocks wasn't shipped to everyone: skipping or rating it never changes these two.
    expect(ids({ ...rate(NEW), Ladylocks: "keep" })).toContain("early");
    expect(ids({ ...rate(NEW), Ladylocks: "trash" })).toContain("early");
    expect(ids({ ...rate([]), Ladylocks: "keep" })).toContain("fear");
    // NA (didn't get one) is neither a Keep nor a Trash.
    expect(ids({ ...rate(NEW), "London Fog": "na" })).not.toContain("early");
    expect(ids({ ...rate([]), "London Fog": "na" })).not.toContain("fear");
  });
  it("cookie lists count classics on Top/Bottom only", () => {
    expect(ids({ Krumkaka: "top", Rosettes: "top", Spritz: "top", Sanbaskles: "top", "Scotch Shortbread": "top" })).toEqual(expect.arrayContaining(["dala", "frankie", "butter"]));
    expect(ids({ Krumkaka: "top", Rosettes: "top", Havreflarn: "keep" })).not.toContain("dala");
    expect(ids({ "Cornflake Clusters": "keep" })).not.toContain("frankie");
    expect(ids({ "Cornflake Clusters": "trash" })).not.toContain("heart");
    expect(ids({ Spritz: "bottom" })).toContain("heart");
    expect(ids({ Krumkaka: "bottom", Rosettes: "bottom" })).toContain("deported");
  });
  it("Sweater Weather and Citrus Snob count a Keep of the newcomers they name", () => {
    expect(ids({ "London Fog": "keep", "Lemon Tea Squares": "top", "Scotch Shortbread": "top" })).toContain("sweater");
    expect(ids({ "Chocolate Orange": "keep", "Lemon Tea Squares": "top" })).toContain("citrus");
  });
  it("Bottom side: Grinch cookie, chocolate and butter haters", () => {
    expect(ids({ Grinch: "bottom", Fudge: "bottom", "Hot Chocolate Pinwheels": "bottom", Sanbaskles: "bottom", "Sparkling Butter Toffee": "bottom" })).toEqual(["stink", "chocvillain", "humbutter"]);
  });
  it("needs the counts", () => {
    expect(ids({ Fudge: "top", "Hot Chocolate Pinwheels": "top", "Pecan Balls": "top" })).toEqual([]);
    expect(ids({ Fudge: "top", "Hot Chocolate Pinwheels": "top", "Fudge Nut Cupcakes": "top" })).toEqual(["cocoa"]);
    expect(ids({ "Fudge Nut Cupcakes": "top", Tassies: "top" })).toEqual(["nut"]);
  });
});
