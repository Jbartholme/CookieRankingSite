import type { ContestDto, MyBallotDto, VoterPicksDto } from "../../src/shared/types";

// Secret achievements, earned per person from their own ballot. Jordan's list (messages verbatim;
// names and thresholds as Jordan approved 12/13). The cookie lists count classics on Top/Bottom,
// plus a Keep (as Top) or Trash (as Bottom) of a newcomer the list names, like Havreflarn or
// Chocolate Orange. A Keep or Trash of any other newcomer counts for nothing here.
// Shiny New Cookie Club / Fear of Change: every newcomer you rated (Keep or Trash, NA doesn't
// count) went the same way, and you rated at least 3.

export const FRANKIE_FAVORITES = ["Spritz", "Rock-a-byes (Krokta)", "Sugar Cutouts", "Scotch Shortbread", "Cornflake Clusters"];
const SCANDI = ["Havreflarn", "Krumkaka", "Rock-a-byes (Krokta)", "Rosettes", "Sandbakkels", "Spritz"];
const COCOA = ["Chocolate Orange", "Fudge", "Fudge Nut Cupcakes", "Hot Chocolate Pinwheels"];
const NUTS = ["Fudge Nut Cupcakes", "Pecan Balls", "Tassies"];
// Spritz left out on purpose, so one Spritz pick doesn't unlock three cards.
const BUTTER = ["Sandbakkels", "Scotch Shortbread", "Sparkling Butter Toffee"];
const SWEATER = ["London Fog", "Lemon Tea Squares", "Scotch Shortbread"];
const CITRUS = ["Chocolate Orange", "Cranberry Orange Shortbread", "Lemon Tea Squares"];

export type Side = "top" | "bottom" | "bonus";
export const sideLabel = (s: Side) => (s === "top" ? "Top" : s === "bottom" ? "Bottom" : "Bonus");
/** liked = Top classics + Kept newcomers; disliked = Bottom classics + Trashed newcomers. */
export interface Stats {
  liked: Set<string>;
  disliked: Set<string>;
  kept: number;
  trashed: number;
  /** Ballot sent or changed between 11 PM and 3 AM Pacific. */
  lateNight?: boolean;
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
  /** Fills {cookies} in the message: the cookies on this list the voter liked or disliked. */
  cookies?: { list: string[]; from: "liked" | "disliked" };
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
    message: "Uff da, {name}! You picked {cookies}. That’s real Scandinavian taste.",
    more: "Grab some lefse and pull up a chair. Somebody’s great-great-grandma is very proud of you right now.",
    sign: "Skål, the Vikings",
    cookies: { list: SCANDI, from: "liked" },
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
    message: "Welcome to the club, {name}! You gave every new cookie a chance and kept them all.",
    more: "Decades of tradition, and you went with the new kids. Bold move. We hope those shiny new recipes were worth it.",
    sign: "Excitedly, the New Cookies",
    test: (s) => s.kept >= MIN_RATED && s.trashed === 0,
  },
  {
    id: "cocoa",
    side: "top",
    title: "Cocoa Loco",
    icon: "🍫",
    message: "Chocolate alert, {name}! You picked {cookies}.",
    more: "Blood type: ganache. You saw a whole plate of options and said chocolate, chocolate, and also chocolate.",
    sign: "Melting with joy, the Chocolate Cookies",
    cookies: { list: COCOA, from: "liked" },
    test: (s) => count(s.liked, COCOA) >= 3,
  },
  {
    id: "nut",
    side: "top",
    title: "Nuts About Nuts",
    icon: "🐿️",
    message: "Hey, {name}! You picked {cookies}. It takes one to pick one.",
    more: "The squirrels have heard about you, and they’re feeling a little threatened. Keep an eye on your pockets.",
    sign: "Nervously, the Squirrels",
    cookies: { list: NUTS, from: "liked" },
    test: (s) => count(s.liked, NUTS) >= 2,
  },
  {
    id: "butter",
    side: "top",
    title: "Butter Believer",
    icon: "🧈",
    message: "Pass the butter, {name}! You picked {cookies}.",
    more: "Your cardiologist would like a word. You can talk after the holidays, or whenever you finish chewing.",
    sign: "Smoothly, the Butter Dish",
    cookies: { list: BUTTER, from: "liked" },
    test: (s) => count(s.liked, BUTTER) >= 3,
  },
  {
    id: "sweater",
    side: "top",
    title: "Sweater Weather",
    icon: "🧣",
    message: "Cozy up, {name}! You picked {cookies}.",
    more: "You own a cardigan and have opinions about tea. Your pinky went up just reading the cookie list.",
    sign: "Warmly, Your Favorite Cardigan",
    cookies: { list: SWEATER, from: "liked" },
    test: (s) => count(s.liked, SWEATER) === SWEATER.length,
  },
  {
    id: "citrus",
    side: "top",
    title: "Zest Fest",
    icon: "🍋",
    message: "Fresh pick, {name}! You chose {cookies}.",
    more: "Scurvy could never. You’re the only person treating the Christmas plate like a serving of fruit.",
    sign: "Zestfully, the Lemons",
    cookies: { list: CITRUS, from: "liked" },
    test: (s) => count(s.liked, CITRUS) >= 2,
  },
  // ---- Bottom 5 ----
  {
    id: "heart",
    side: "bottom",
    title: "Heart Two Sizes Too Small",
    icon: "coal",
    message: "Oh, {name}. You put {cookies} on the bottom.",
    more: "Those are Frankie’s favorites, the ones she makes with her grandma. She saw that. Sleep with one eye open.",
    sign: "Sadly, Frankie’s Sprinkles",
    cookies: { list: FRANKIE_FAVORITES, from: "disliked" },
    test: (s) => count(s.disliked, FRANKIE_FAVORITES) >= 2,
  },
  {
    id: "stink",
    side: "bottom",
    title: "Stink, Stank, Stunk",
    icon: "💚",
    message: "Really, {name}? You put the Grinch cookie on the bottom.",
    more: "He was just starting to like Christmas, and now look what you’ve done. His heart was growing and everything.",
    sign: "Grumpily, the Grinch",
    test: (s) => s.disliked.has("Grinch"),
  },
  {
    id: "deported",
    side: "bottom",
    title: "Kicked Off the Viking Ship",
    icon: "⛵",
    message: "Uff da, {name}. You put {cookies} on the bottom.",
    more: "Turn in your lefse on the way out. The Vikings have voted, and you’re not getting on the boat.",
    sign: "Sternly, the Vikings",
    cookies: { list: SCANDI, from: "disliked" },
    test: (s) => count(s.disliked, SCANDI) >= 3,
  },
  {
    id: "fear",
    side: "bottom",
    title: "Fear of Change",
    icon: "🙈",
    message: "{name}, you didn’t even give them a chance! You trashed every new cookie.",
    more: "They showed up nervous on their very first Christmas and you shoved them to the bottom. Maybe next year?",
    sign: "Sniffling, the New Cookies",
    test: (s) => s.trashed >= MIN_RATED && s.kept === 0,
  },
  {
    id: "chocvillain",
    side: "bottom",
    title: "Chocolate Villain",
    icon: "🦹",
    message: "Uh oh, {name}. You put {cookies} on the bottom.",
    more: "Who hurt you? Was it a chocolate bunny? We can talk about it.",
    sign: "Concerned, the Chocolate Cookies",
    cookies: { list: COCOA, from: "disliked" },
    test: (s) => count(s.disliked, COCOA) >= 2,
  },
  {
    id: "humbutter",
    side: "bottom",
    title: "Bah Humbutter",
    icon: "🚫",
    message: "Hmm, {name}. You put {cookies} on the bottom.",
    more: "Margarine people. We see you, and we’re checking your fridge next time we’re over.",
    sign: "Suspiciously, the Butter Dish",
    cookies: { list: BUTTER, from: "disliked" },
    test: (s) => count(s.disliked, BUTTER) >= 2,
  },
  // ---- Bonus ----
  {
    id: "snacker",
    side: "bonus",
    title: "Midnight Snacker",
    icon: "🌙",
    message: "{name}, you voted between 11 PM and 3 AM. Nobody judges a midnight cookie run. Okay, Santa does a little.",
    more: "The fridge light is the best light for cookie decisions.",
    sign: "Love, the cookie jar (which heard you open it)",
    test: (s) => s.lateNight === true,
  },
];

/** The achievements one ballot earned, in list order (Top ones first). */
export function earnedBy(contest: ContestDto, b: MyBallotDto): Achievement[] {
  const s = statsFor(contest, b);
  return ACHIEVEMENTS.filter((a) => a.test(s));
}

/** Achievements from a /api/votes row (cookie names, not ids), for the public achievements page. */
export function earnedByRow(row: VoterPicksDto): Achievement[] {
  const kept = row.newcomers.filter((n) => n.choice === "keep").map((n) => n.name);
  const trashed = row.newcomers.filter((n) => n.choice === "trash").map((n) => n.name);
  const s: Stats = {
    liked: new Set([...row.top.map((c) => c.name), ...kept]),
    disliked: new Set([...row.bottom.map((c) => c.name), ...trashed]),
    kept: kept.length,
    trashed: trashed.length,
    lateNight: row.lateNight,
  };
  return ACHIEVEMENTS.filter((a) => a.test(s));
}

function statsFor(contest: ContestDto, b: MyBallotDto): Stats {
  const byId = new Map(contest.cookies.map((k) => [k.id, k]));
  const s: Stats = { liked: new Set(), disliked: new Set(), kept: 0, trashed: 0, lateNight: b.lateNight };
  for (const [id, ch] of Object.entries(b.picks)) {
    const cookie = byId.get(id);
    if (!cookie) continue;
    if (ch === "top" || ch === "keep") s.liked.add(cookie.name);
    if (ch === "bottom" || ch === "trash") s.disliked.add(cookie.name);
    if (ch === "keep") s.kept++;
    if (ch === "trash") s.trashed++;
  }
  return s;
}

/** "A", "A and B", "A, B and C" */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The message lines for one voter's card, with {name} and {cookies} filled in. */
export function cardText(a: Achievement, contest: ContestDto, b: MyBallotDto): { message: string; more?: string; sign?: string } {
  let cookies = "";
  if (a.cookies) {
    const s = statsFor(contest, b);
    const from = s[a.cookies.from];
    cookies = andList(a.cookies.list.filter((n) => from.has(n)));
  }
  const fill = (t: string) => t.replaceAll("{name}", b.name).replaceAll("{cookies}", cookies);
  return { message: fill(a.message), more: a.more && fill(a.more), sign: a.sign };
}
