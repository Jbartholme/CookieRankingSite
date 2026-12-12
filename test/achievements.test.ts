import { describe, expect, it } from "vitest";
import { earnedBy } from "../client/src/achievements";
import type { Choice, ContestDto } from "../src/shared/types";

const NAMES = [
  ["Chocolate Orange", "newcomer"], ["Cornflake Clusters", "newcomer"], ["Cranberry Orange Shortbread", "newcomer"], ["Havreflarn", "newcomer"], ["London Fog", "newcomer"],
  ["Fudge", "classic"], ["Fudge Nut Cupcakes", "classic"], ["Gingerbread", "classic"], ["Grinch", "classic"], ["Hot Chocolate Pinwheels", "classic"],
  ["Krumkake", "classic"], ["Lemon Tea Squares", "classic"], ["Macaroons", "classic"], ["Pecan Balls", "classic"], ["Rock-a-byes (Krokta)", "classic"],
  ["Rosettes", "classic"], ["Sandbakkels", "classic"], ["Scotch Shortbread", "classic"], ["Sparkling Butter Toffee", "classic"], ["Spritz", "classic"],
  ["Sugar Cutouts", "classic"], ["Tassies", "classic"],
] as const;
const contest = { cookies: NAMES.map(([name, grp]) => ({ id: name, name, grp })) } as unknown as ContestDto;
const ballot = (picks: Record<string, Choice>) => ({ ballotId: "b", name: "Test", picks });
const ids = (picks: Record<string, Choice>) => earnedBy(contest, ballot(picks)).map((a) => a.id);

describe("achievements", () => {
  it("Top side: Dala Horse, Frankie Approved, Butter Believer from one Scandinavian, buttery Top", () => {
    expect(ids({ Krumkake: "top", Rosettes: "top", Spritz: "top", Sandbakkels: "top", "Scotch Shortbread": "top" })).toEqual(
      expect.arrayContaining(["dala", "frankie", "butter"]),
    );
  });
  it("counts a Kept newcomer as Top and a Trashed one as Bottom", () => {
    expect(ids({ "Chocolate Orange": "keep", "Cranberry Orange Shortbread": "keep", "London Fog": "keep" })).toEqual(["early", "citrus"]);
    expect(ids({ "London Fog": "keep", "Lemon Tea Squares": "top", "Scotch Shortbread": "top" })).toContain("sweater");
    expect(ids({ Havreflarn: "trash", Krumkake: "bottom" })).toContain("deported");
    expect(ids({ "Chocolate Orange": "trash", "Cornflake Clusters": "trash", "London Fog": "trash" })).toEqual(expect.arrayContaining(["fear", "heart"]));
  });
  it("Bottom side: Grinch cookie, chocolate and butter haters", () => {
    expect(ids({ Grinch: "bottom", Fudge: "bottom", "Hot Chocolate Pinwheels": "bottom", Sandbakkels: "bottom", "Sparkling Butter Toffee": "bottom" })).toEqual(
      ["stink", "chocvillain", "humbutter"],
    );
  });
  it("needs the counts: 2 chocolates on Top is not Cocoa Loco, 1 nut is not Nut Job", () => {
    expect(ids({ Fudge: "top", "Hot Chocolate Pinwheels": "top", "Pecan Balls": "top" })).toEqual([]);
    expect(ids({ Fudge: "top", "Hot Chocolate Pinwheels": "top", "Fudge Nut Cupcakes": "top" })).toEqual(["cocoa"]);
    expect(ids({ "Fudge Nut Cupcakes": "top", Tassies: "top" })).toEqual(["nut"]);
  });
});
