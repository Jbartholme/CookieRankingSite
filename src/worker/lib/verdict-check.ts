import type { ListId } from "../../shared/types";

// Guards Santa's one-liners: a line may only name cookies that are on *that* list.
// It is rejected if it names a cookie from the contest that sits on another list (or nowhere),
// or uses a well-known cookie name that isn't in this contest at all (the model inventing one).
// A rejected or cut-off line falls back to a plain, always-true template.

// Common cookie words a model might reach for. Matched as whole words, case-insensitive.
const KNOWN_COOKIE_WORDS = [
  "snickerdoodle", "snickerdoodles", "sugar cookie", "sugar cookies", "gingerbread", "shortbread", "macaron", "macarons",
  "macaroon", "macaroons", "biscotti", "chocolate chip", "oatmeal raisin", "peanut butter", "thumbprint", "thumbprints",
  "spritz", "pizzelle", "pizzelles", "rugelach", "linzer", "snowball", "snowballs", "crinkle", "crinkles", "fudge",
  "brownie", "brownies", "blossom", "blossoms", "kiss cookie", "pfeffernusse", "springerle", "lebkuchen", "krumkake",
  "rosette", "rosettes", "sandbakkels", "pecan", "toffee", "meringue", "meringues", "wedding cookie", "wedding cookies",
  "tassie", "tassies", "pinwheel", "pinwheels", "cutout", "cutouts", "havreflarn", "cornflake", "london fog",
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const hasPhrase = (text: string, phrase: string) => phrase.length > 0 && ` ${text} `.includes(` ${phrase} `);

export function verdictIsValid(text: string, onList: string[], allCookies: string[]): boolean {
  const t = norm(text);
  const mine = onList.map(norm);
  // Any contest cookie named in the line must be on this list.
  for (const name of allCookies.map(norm)) {
    if (hasPhrase(t, name) && !mine.includes(name)) return false;
  }
  // Any well-known cookie word must be part of a cookie name on this list.
  for (const w of KNOWN_COOKIE_WORDS) {
    if (hasPhrase(t, w) && !mine.some((m) => hasPhrase(m, w))) return false;
  }
  // A line must name at least one of its cookies, so it is clearly about this list.
  return mine.some((m) => hasPhrase(t, m));
}

/** Always-true fallback line built from the real list. */
export function templateVerdict(listId: ListId, onList: string[]): string {
  const [first, second] = onList;
  const nice = listId.endsWith("_nice");
  if (!first) return "Santa found nobody to put here yet.";
  if (nice) return second ? `Ho ho ho! ${first} leads the Nice List, with ${second} close behind.` : `Ho ho ho! ${first} leads the Nice List.`;
  return second ? `${first} tops the Naughty List, with ${second} not far off. The coal goes to ${first}!` : `${first} tops the Naughty List. Coal it is!`;
}

/** The cached line if it passes the check, otherwise the template. */
export function safeVerdict(listId: ListId, text: string | null, onList: string[], allCookies: string[]): string | null {
  if (onList.length === 0) return null;
  if (text && verdictIsValid(text, onList, allCookies)) return text;
  return templateVerdict(listId, onList);
}
