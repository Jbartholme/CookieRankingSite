import type { ContestDto, MyBallotDto } from "../../src/shared/types";

// Secret achievements, earned per person from their own ballot. Jordan's list (names and
// messages verbatim). The cookie-list rules count only the classics a person put on Top or
// Bottom. Newcomers only count for Early Adopter / Fear of Change, which need ALL of them Kept /
// Trashed. (Counting every Keep and Trash made everyone unlock a pile of them.) Exception:
// Sweater Weather and Citrus Snob name newcomers (London Fog, Chocolate Orange, Cranberry Orange)
// and couldn't be earned without them, so a Keep of those counts there.

export const FRANKIE_FAVORITES = ["Spritz", "Rock-a-byes (Krokta)", "Sugar Cutouts", "Scotch Shortbread", "Cornflake Clusters"];
const SCANDI = ["Havreflarn", "Krumkake", "Rock-a-byes (Krokta)", "Rosettes", "Sandbakkels", "Spritz"];
const COCOA = ["Chocolate Orange", "Fudge", "Fudge Nut Cupcakes", "Hot Chocolate Pinwheels"];
const NUTS = ["Fudge Nut Cupcakes", "Pecan Balls", "Tassies"];
const BUTTER = ["Sandbakkels", "Scotch Shortbread", "Spritz", "Sparkling Butter Toffee"];
const SWEATER = ["London Fog", "Lemon Tea Squares", "Scotch Shortbread"];
const CITRUS = ["Chocolate Orange", "Cranberry Orange Shortbread", "Lemon Tea Squares"];

export type Side = "top" | "bottom";
export interface Achievement {
  id: string;
  side: Side;
  title: string;
  message: string;
  icon: string; // emoji, or "dala" / "coal" for the pixel art badges
  more?: string; // an optional second paragraph
  sign?: string; // an optional sign-off line
  test: (s: { top: Set<string>; bottom: Set<string>; keptNames: Set<string>; kept: number; trashed: number; newcomers: number }) => boolean;
}

const count = (set: Set<string>, names: string[]) => names.filter((n) => set.has(n)).length;

export const ACHIEVEMENTS: Achievement[] = [
  // ---- Top 5 ----
  {
    id: "dala",
    side: "top",
    title: "Dala Horse",
    icon: "dala",
    message: "Uff da, you belong here. Grab some lefse and pull up a chair, because somebody's ancestors are very proud of you.",
    test: (s) => count(s.top, SCANDI) >= 3,
  },
  {
    id: "frankie",
    side: "top",
    title: "Frankie\u2019s Sprinkle Squad",
    icon: "🏆",
    // Frankie's original card, kept by request ({name} is filled in with the voter's name).
    message: "Congratulations, {name}! You picked one of Frankie\u2019s favorite cookies.",
    more: "Her favorites are the ones she gets to make with her grandma, with lots and lots of sprinkles on top. Thank you for picking them!",
    sign: "Love, Frankie",
    test: (s) => count(s.top, FRANKIE_FAVORITES) >= 1,
  },
  {
    id: "early",
    side: "top",
    title: "Early Adopter",
    icon: "✨",
    message: "Decades of tradition and you dumped it for the new kids. Hope that shiny new recipe was worth it.",
    test: (s) => s.newcomers > 0 && s.kept === s.newcomers,
  },
  {
    id: "cocoa",
    side: "top",
    title: "Cocoa Loco",
    icon: "🍫",
    message: "Blood type: ganache. You saw a whole plate of options and said chocolate, chocolate, and also chocolate.",
    test: (s) => count(s.top, COCOA) >= 3,
  },
  {
    id: "nut",
    side: "top",
    title: "Nut Job",
    icon: "🐿️",
    message: "It takes one to pick one. The squirrels have heard about you and they're feeling threatened.",
    test: (s) => count(s.top, NUTS) >= 2,
  },
  {
    id: "butter",
    side: "top",
    title: "Butter Believer",
    icon: "🧈",
    message: "Your cardiologist would like a word. You can talk after the holidays, or whenever you finish chewing.",
    test: (s) => count(s.top, BUTTER) >= 3,
  },
  {
    id: "sweater",
    side: "top",
    title: "Sweater Weather",
    icon: "🧣",
    message: "You own a cardigan and have opinions about tea. Your pinky went up just reading the cookie list.",
    test: (s) => count(new Set([...s.top, ...s.keptNames]), SWEATER) === SWEATER.length,
  },
  {
    id: "citrus",
    side: "top",
    title: "Citrus Snob",
    icon: "🍋",
    message: "Scurvy could never. You're the only person treating the Christmas plate like a serving of fruit.",
    test: (s) => count(new Set([...s.top, ...s.keptNames]), CITRUS) >= 2,
  },
  // ---- Bottom 5 ----
  {
    id: "heart",
    side: "bottom",
    title: "Heart Two Sizes Too Small",
    icon: "coal",
    message: "You looked a kid's favorite in the face and said nah. Sleep with one eye open.",
    test: (s) => count(s.bottom, FRANKIE_FAVORITES) >= 1,
  },
  {
    id: "stink",
    side: "bottom",
    title: "Stink, Stank, Stunk",
    icon: "💚",
    message: "The Grinch heard that. He was just starting to like Christmas, and now look what you've done.",
    test: (s) => s.bottom.has("Grinch"),
  },
  {
    id: "deported",
    side: "bottom",
    title: "Deported from Norway",
    icon: "⛵",
    message: "Turn in your lefse on the way out. The Vikings have voted and you're not getting on the boat.",
    test: (s) => count(s.bottom, SCANDI) >= 2,
  },
  {
    id: "fear",
    side: "bottom",
    title: "Fear of Change",
    icon: "🙈",
    message: "You didn't even give them a chance. They showed up nervous on their first Christmas and you shoved them to the bottom.",
    test: (s) => s.newcomers > 0 && s.trashed === s.newcomers,
  },
  {
    id: "chocvillain",
    side: "bottom",
    title: "Chocolate Villain",
    icon: "🦹",
    message: "Who hurt you? Was it a chocolate bunny? We can talk about it.",
    test: (s) => count(s.bottom, COCOA) >= 2,
  },
  {
    id: "humbutter",
    side: "bottom",
    title: "Bah Humbutter",
    icon: "🚫",
    message: "Margarine people. We see you, and we're checking your fridge next time we're over.",
    test: (s) => count(s.bottom, BUTTER) >= 2,
  },
];

/** The achievements one ballot earned, in list order (Top ones first). */
export function earnedBy(contest: ContestDto, b: MyBallotDto): Achievement[] {
  const byId = new Map(contest.cookies.map((k) => [k.id, k.name]));
  const optional = new Set(contest.cookies.filter((k) => k.grp === "newcomer" && k.limited).map((k) => k.id));
  const top = new Set<string>();
  const bottom = new Set<string>();
  const keptNames = new Set<string>();
  let kept = 0;
  let trashed = 0;
  for (const [id, ch] of Object.entries(b.picks)) {
    const name = byId.get(id);
    if (!name) continue;
    if (ch === "top") top.add(name);
    if (ch === "bottom") bottom.add(name);
    if (ch === "keep") keptNames.add(name);
    // Early Adopter / Fear of Change count only the newcomers everyone could taste.
    if (optional.has(id)) continue;
    if (ch === "keep") kept++;
    if (ch === "trash") trashed++;
  }
  const newcomers = contest.cookies.filter((k) => k.grp === "newcomer" && !k.limited).length;
  return ACHIEVEMENTS.filter((a) => a.test({ top, bottom, keptNames, kept, trashed, newcomers }));
}
