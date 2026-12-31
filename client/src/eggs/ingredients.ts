// Fake ingredient lists for the cookie-name tooltips. Same cookie, same list, every time.

const SPECIAL: Record<string, string[]> = {
  Spritz: ["butter", "more butter", "a cookie press older than Grandpa"],
  Fudge: ["chocolate", "sugar", "a candy thermometer nobody trusts"],
  Gingerbread: ["molasses", "ginger", "one missing leg"],
  Sandbakkels: ["almonds", "butter", "tin molds nobody can find in July"],
  Krumkaka: ["butter", "cardamom", "an iron that's been in the family since 1952"],
  Rosettes: ["batter", "hot oil", "a burn you'll tell stories about"],
};

const POOL = [
  "butter",
  "more butter",
  "regret",
  "a pinch of chaos",
  "Grandma's secret (it's butter)",
  "holiday cheer",
  "flour on every surface",
  "one stolen taste of dough",
  "sprinkles from 2009",
  "patience (store bought)",
  "the good vanilla",
  "a dash of family drama",
  "love, probably",
  "whatever was left in the bag",
  "emotional sugar",
  "crumbs of last year's batch",
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** "butter, more butter, regret" for a cookie name. Always three. */
export function fakeIngredients(name: string): string {
  const special = SPECIAL[name];
  if (special) return special.join(", ");
  const h = hash(name);
  const picks: string[] = [];
  for (let i = 0; picks.length < 3 && i < 12; i++) {
    const x = POOL[(h + i * 7) % POOL.length]!;
    if (!picks.includes(x)) picks.push(x);
  }
  return picks.join(", ");
}
