import type { ContestDto, MyBallotDto } from "../../src/shared/types";

// Secret achievements, earned per person from their own ballot. Jordan's list (messages verbatim;
// names and thresholds as Jordan approved 12/13). The cookie lists count classics on Top/Bottom,
// plus a Keep (as Top) or Trash (as Bottom) of a newcomer the list names, like Havreflarn or
// Chocolate Orange. A Keep or Trash of any other newcomer counts for nothing here.
// Shiny New Cookie Club / Fear of Change: every newcomer you rated (Keep or Trash, NA doesn't
// count) went the same way, and you rated at least 3.

export const FRANKIE_FAVORITES = ["Spritz", "Rock-a-byes (Krokta)", "Sugar Cutouts", "Scotch Shortbread", "Cornflake Clusters"];
const SCANDI = ["Havreflarn", "Krumkaka", "Rock-a-byes (Krokta)", "Rosettes", "Sanbaskles", "Spritz"];
const COCOA = ["Chocolate Orange", "Fudge", "Fudge Nut Cupcakes", "Hot Chocolate Pinwheels"];
const NUTS = ["Fudge Nut Cupcakes", "Pecan Balls", "Tassies"];
// Spritz left out on purpose, so one Spritz pick doesn't unlock three cards.
const BUTTER = ["Sanbaskles", "Scotch Shortbread", "Sparkling Butter Toffee"];
const SWEATER = ["London Fog", "Lemon Tea Squares", "Scotch Shortbread"];
const CITRUS = ["Chocolate Orange", "Cranberry Orange Shortbread", "Lemon Tea Squares"];

export type Side = "top" | "bottom";
/** liked = Top classics + Kept newcomers; disliked = Bottom classics + Trashed newcomers. */
export interface Stats {
  liked: Set<string>;
  disliked: Set<string>;
  kept: number;
  trashed: number;
}
const MIN_RATED = 3;
export interface Achievement {
  id: string;
  side: Side;
  title: string;
  message: string;
  icon: string; // emoji, or "dala" / "coal" for the pixel art badges
  more?: string; // an optional second paragraph
  sign?: string; // an optional sign-off line
  test: (s: Stats) => boolean;
}

const count = (set: Set<string>, names: string[]) => names.filter((n) => set.has(n)).length;

export const ACHIEVEMENTS: Achievement[] = [
  // ---- Top 5 ----
  {
    id: "dala",
    side: "top",
    title: "Uff Da Approved",
    icon: "dala",
    message: "Uff da, you belong here. Grab some lefse and pull up a chair, because somebody's ancestors are very proud of you.",
    test: (s) => count(s.liked, SCANDI) >= 3,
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
    test: (s) => count(s.liked, FRANKIE_FAVORITES) >= 1,
  },
  {
    id: "early",
    side: "top",
    title: "Shiny New Cookie Club",
    icon: "✨",
    message: "Decades of tradition and you dumped it for the new kids. Hope that shiny new recipe was worth it.",
    test: (s) => s.kept >= MIN_RATED && s.trashed === 0,
  },
  {
    id: "cocoa",
    side: "top",
    title: "Cocoa Loco",
    icon: "🍫",
    message: "Blood type: ganache. You saw a whole plate of options and said chocolate, chocolate, and also chocolate.",
    test: (s) => count(s.liked, COCOA) >= 3,
  },
  {
    id: "nut",
    side: "top",
    title: "Nuts About Nuts",
    icon: "🐿️",
    message: "It takes one to pick one. The squirrels have heard about you and they're feeling threatened.",
    test: (s) => count(s.liked, NUTS) >= 2,
  },
  {
    id: "butter",
    side: "top",
    title: "Butter Believer",
    icon: "🧈",
    message: "Your cardiologist would like a word. You can talk after the holidays, or whenever you finish chewing.",
    test: (s) => count(s.liked, BUTTER) >= 3,
  },
  {
    id: "sweater",
    side: "top",
    title: "Sweater Weather",
    icon: "🧣",
    message: "You own a cardigan and have opinions about tea. Your pinky went up just reading the cookie list.",
    test: (s) => count(s.liked, SWEATER) === SWEATER.length,
  },
  {
    id: "citrus",
    side: "top",
    title: "Zest Fest",
    icon: "🍋",
    message: "Scurvy could never. You're the only person treating the Christmas plate like a serving of fruit.",
    test: (s) => count(s.liked, CITRUS) >= 2,
  },
  // ---- Bottom 5 ----
  {
    id: "heart",
    side: "bottom",
    title: "Heart Two Sizes Too Small",
    icon: "coal",
    message: "You looked a kid's favorite in the face and said nah. Sleep with one eye open.",
    test: (s) => count(s.disliked, FRANKIE_FAVORITES) >= 2,
  },
  {
    id: "stink",
    side: "bottom",
    title: "Stink, Stank, Stunk",
    icon: "💚",
    message: "The Grinch heard that. He was just starting to like Christmas, and now look what you've done.",
    test: (s) => s.disliked.has("Grinch"),
  },
  {
    id: "deported",
    side: "bottom",
    title: "Kicked Off the Viking Ship",
    icon: "⛵",
    message: "Turn in your lefse on the way out. The Vikings have voted and you're not getting on the boat.",
    test: (s) => count(s.disliked, SCANDI) >= 3,
  },
  {
    id: "fear",
    side: "bottom",
    title: "Fear of Change",
    icon: "🙈",
    message: "You didn't even give them a chance. They showed up nervous on their first Christmas and you shoved them to the bottom.",
    test: (s) => s.trashed >= MIN_RATED && s.kept === 0,
  },
  {
    id: "chocvillain",
    side: "bottom",
    title: "Chocolate Villain",
    icon: "🦹",
    message: "Who hurt you? Was it a chocolate bunny? We can talk about it.",
    test: (s) => count(s.disliked, COCOA) >= 2,
  },
  {
    id: "humbutter",
    side: "bottom",
    title: "Bah Humbutter",
    icon: "🚫",
    message: "Margarine people. We see you, and we're checking your fridge next time we're over.",
    test: (s) => count(s.disliked, BUTTER) >= 2,
  },
];

/** The achievements one ballot earned, in list order (Top ones first). */
export function earnedBy(contest: ContestDto, b: MyBallotDto): Achievement[] {
  const byId = new Map(contest.cookies.map((k) => [k.id, k]));
  const s: Stats = { liked: new Set(), disliked: new Set(), kept: 0, trashed: 0 };
  for (const [id, ch] of Object.entries(b.picks)) {
    const cookie = byId.get(id);
    if (!cookie) continue;
    if (ch === "top" || ch === "keep") s.liked.add(cookie.name);
    if (ch === "bottom" || ch === "trash") s.disliked.add(cookie.name);
    if (ch === "keep") s.kept++;
    if (ch === "trash") s.trashed++;
  }
  return ACHIEVEMENTS.filter((a) => a.test(s));
}
