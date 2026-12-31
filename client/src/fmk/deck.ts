// A shuffled deck for /FMK: every cookie shows up once before any shows up again, so
// nobody sees the same cookie three times in eight rounds. The deck is remembered on
// the device so a reload does not restart it.

export interface DeckState {
  /** Cookie ids not dealt yet this pass. */
  remaining: string[];
  /** The last round's ids, kept out of the first cards after a reshuffle. */
  prev: string[];
  /** Every id the deck knew about, to spot cookies added later. */
  known: string[];
}

const KEY = "cookieVote.fmkDeck";

type Rand = () => number;

function secureRand(): number {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0]! / 4294967296;
}

function shuffle<T>(xs: T[], rand: Rand): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Deal three ids (needs at least 3 ids). Pure: returns the picks and the next state. */
export function dealThree(ids: string[], state: DeckState | null, rand: Rand = secureRand): { picks: string[]; state: DeckState } {
  const live = new Set(ids);
  let remaining = state ? state.remaining.filter((id) => live.has(id)) : [];
  const prev = state ? state.prev.filter((id) => live.has(id)) : [];
  if (state) {
    const known = new Set(state.known);
    const added = ids.filter((id) => !known.has(id));
    // Cookies added since last time go into the cards still to come.
    remaining = shuffle([...remaining, ...added], rand);
  } else {
    remaining = shuffle(ids, rand);
  }
  let picks: string[];
  if (remaining.length >= 3) {
    picks = remaining.slice(0, 3);
    remaining = remaining.slice(3);
  } else {
    // Use up the leftovers, then reshuffle. The last round's cookies go to the back so
    // they cannot be the first ones dealt again.
    const left = remaining;
    const others = ids.filter((id) => !left.includes(id));
    const recent = others.filter((id) => prev.includes(id));
    const rest = others.filter((id) => !prev.includes(id));
    const fresh = [...shuffle(rest, rand), ...shuffle(recent, rand)];
    const need = 3 - left.length;
    picks = [...left, ...fresh.slice(0, need)];
    remaining = fresh.slice(need);
  }
  return { picks, state: { remaining, prev: picks, known: [...ids] } };
}

export function loadDeck(): DeckState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<DeckState>;
    const ok = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === "string");
    if (ok(v.remaining) && ok(v.prev) && ok(v.known)) return { remaining: v.remaining, prev: v.prev, known: v.known };
  } catch {
    /* storage blocked or corrupt: start a fresh deck */
  }
  return null;
}

export function saveDeck(state: DeckState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage blocked: the deck still works for this visit */
  }
}
