import type { RunBoardDto, VoterPicksDto } from "../../src/shared/types";
import { earnedByRow } from "./achievements";

// Fun stats for the results page, worked out from the same public data as /votes and the
// Reindeer Run board. Nothing here uses FMK or anyone's clicks. A "good" pick is a Top or Keep,
// a "bad" pick is a Bottom or Trash. Ties are always shown together; small numbers say so.

/** Fewest ballots before the voter-vs-group stats make sense. */
export const MIN_BALLOTS = 4;
/** Fewest ballots before the cookie stats make sense. */
export const MIN_COOKIE_BALLOTS = 3;

const goodOf = (r: VoterPicksDto) => [...r.top.map((c) => c.name), ...r.newcomers.filter((n) => n.choice === "keep").map((n) => n.name)];
const badOf = (r: VoterPicksDto) => [...r.bottom.map((c) => c.name), ...r.newcomers.filter((n) => n.choice === "trash").map((n) => n.name)];

export interface Divisive {
  names: string[];
  good: number;
  bad: number;
}

/** The cookie(s) with the most votes on BOTH sides: ranked by the smaller side, then by total. Needs 2+ on each side. */
export function mostDivisive(rows: VoterPicksDto[]): Divisive | null {
  const tally = new Map<string, { good: number; bad: number }>();
  const bump = (n: string, k: "good" | "bad") => {
    const t = tally.get(n) ?? { good: 0, bad: 0 };
    t[k]++;
    tally.set(n, t);
  };
  for (const r of rows) {
    goodOf(r).forEach((n) => bump(n, "good"));
    badOf(r).forEach((n) => bump(n, "bad"));
  }
  let best: Divisive | null = null;
  let key = [0, 0];
  for (const [name, t] of [...tally].sort(([a], [b]) => a.localeCompare(b))) {
    const lo = Math.min(t.good, t.bad);
    if (lo < 2) continue;
    // Among equal split sizes, the cookie with more total votes is the more divisive one.
    const k = [lo, t.good + t.bad];
    if (!best || k[0]! > key[0]! || (k[0] === key[0] && k[1]! > key[1]!)) {
      best = { names: [name], good: t.good, bad: t.bad };
      key = k;
    } else if (k[0] === key[0] && k[1] === key[1]) {
      best.names.push(name);
    }
  }
  return best;
}

export interface Agreement {
  agreeable: { names: string[]; score: number };
  rebel: { names: string[]; score: number };
}

/**
 * How closely each voter follows the group, from their own picks only. For each pick we look at
 * what everyone ELSE thought of that cookie (good votes minus bad votes, as a share of its votes),
 * count it for a good pick and against a bad pick, and average over the voter's picks. Range
 * -100 to 100: high = picks what the crowd likes, low = picks against the crowd.
 */
export function agreement(rows: VoterPicksDto[]): Agreement | null {
  if (rows.length < MIN_BALLOTS) return null;
  const net = new Map<string, { good: number; bad: number }>();
  const bump = (n: string, k: "good" | "bad") => {
    const t = net.get(n) ?? { good: 0, bad: 0 };
    t[k]++;
    net.set(n, t);
  };
  const lists = rows.map((r) => ({ good: goodOf(r), bad: badOf(r) }));
  for (const l of lists) {
    l.good.forEach((n) => bump(n, "good"));
    l.bad.forEach((n) => bump(n, "bad"));
  }
  const scored = rows.map((r, i) => {
    const l = lists[i]!;
    const others = (n: string, own: "good" | "bad") => {
      const t = net.get(n) ?? { good: 0, bad: 0 };
      const good = t.good - (own === "good" ? 1 : 0);
      const bad = t.bad - (own === "bad" ? 1 : 0);
      return good + bad === 0 ? 0 : (good - bad) / (good + bad);
    };
    const total = l.good.length + l.bad.length;
    const sum = l.good.reduce((a, n) => a + others(n, "good"), 0) - l.bad.reduce((a, n) => a + others(n, "bad"), 0);
    return { name: r.name, score: total === 0 ? null : Math.round((sum / total) * 100) };
  });
  const ok = scored.filter((s): s is { name: string; score: number } => s.score !== null);
  if (ok.length < MIN_BALLOTS) return null;
  const hi = Math.max(...ok.map((s) => s.score));
  const lo = Math.min(...ok.map((s) => s.score));
  if (hi === lo) return null; // everyone identical: nothing to crown
  const who = (v: number) => [...new Set(ok.filter((s) => s.score === v).map((s) => s.name))];
  return { agreeable: { names: who(hi), score: hi }, rebel: { names: who(lo), score: lo } };
}

export interface Pair {
  a: string;
  b: string;
  people: number;
  /** Of the people who loved `a`, how many also loved `b`. */
  ofA: number;
}

/** The cookie pairs most often both put on Top by the same voter. Pairs loved by fewer than 3 people are left out. */
export function lovedPairs(rows: VoterPicksDto[], limit = 3): Pair[] {
  const love = new Map<string, number>();
  const both = new Map<string, number>();
  for (const r of rows) {
    // Classic Top picks only: nearly everyone Keeps most newcomers, which would drown out real pairs.
    const g = [...new Set(r.top.map((c) => c.name))].sort((x, y) => x.localeCompare(y));
    g.forEach((n) => love.set(n, (love.get(n) ?? 0) + 1));
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) both.set(`${g[i]}\u0000${g[j]}`, (both.get(`${g[i]}\u0000${g[j]}`) ?? 0) + 1);
  }
  const pairs: Pair[] = [];
  for (const [k, people] of both) {
    if (people < 3) continue;
    const [x, y] = k.split("\u0000") as [string, string];
    // Phrase it from the less-popular cookie: "people who loved X also loved Y".
    const [a, b] = (love.get(x) ?? 0) <= (love.get(y) ?? 0) ? [x, y] : [y, x];
    pairs.push({ a, b, people, ofA: love.get(a) ?? 0 });
  }
  pairs.sort((p, q) => q.people - p.people || p.ofA - q.ofA || p.a.localeCompare(q.a) || p.b.localeCompare(q.b));
  return pairs.slice(0, limit);
}

export interface Rarest {
  title: string;
  icon: string;
  names: string[];
}

/** Voters with the most achievements (ties together) and the unlocked achievement the fewest people earned. */
export function achievementAwards(rows: VoterPicksDto[]): { most: { names: string[]; count: number } | null; rarest: Rarest | null } {
  const earned = rows.map((r) => ({ name: r.name, list: earnedByRow(r) }));
  const maxN = Math.max(0, ...earned.map((e) => e.list.length));
  const most = maxN > 0 ? { names: [...new Set(earned.filter((e) => e.list.length === maxN).map((e) => e.name))], count: maxN } : null;
  const byAch = new Map<string, { title: string; icon: string; names: string[] }>();
  for (const e of earned) for (const a of e.list) (byAch.get(a.id) ?? byAch.set(a.id, { title: a.title, icon: a.icon, names: [] }).get(a.id)!).names.push(e.name);
  // Rarest = fewest earners; with several tied, show the first in the achievements list order.
  let rarest: Rarest | null = null;
  for (const a of byAch.values()) if (!rarest || a.names.length < rarest.names.length) rarest = { ...a, names: [...new Set(a.names)] };
  // Only worth a mention when it is not simply "everyone got it".
  if (rarest && rows.length >= MIN_BALLOTS && rarest.names.length >= rows.length) rarest = null;
  return { most, rarest };
}

export interface Champ {
  mode: string;
  /** Names tied at the top of the cookies board. */
  names: string[];
  cookies: number;
}

/** Reindeer Run: who is first on the "cookies eaten" board in each mode that has scores. */
export function runChamps(board: RunBoardDto): Champ[] {
  const out: Champ[] = [];
  for (const mode of ["beginner", "normal", "insane"] as const) {
    const rows = board[mode]?.cookies ?? [];
    const top = rows[0];
    if (!top) continue;
    out.push({ mode, names: rows.filter((r) => r.value === top.value).map((r) => r.name), cookies: top.value });
  }
  return out;
}
