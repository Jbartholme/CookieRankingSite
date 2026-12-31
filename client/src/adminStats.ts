import { normalizeName } from "../../src/shared/normalize";
import { TRACK_EVENTS, type AdminFmkDto, type AdminRowDto } from "../../src/shared/track";

// Extra numbers for Jordan's private /admin page. Not shown to the family.

const EGGS = Object.keys(TRACK_EVENTS).filter((k) => k.startsWith("egg_"));
export const EGG_TOTAL = EGGS.length;

/** Distinct Easter eggs this voter's device has found. */
export const eggsFound = (r: AdminRowDto) => r.activity.filter((a) => a.event.startsWith("egg_")).length;
/** Distinct pages and eggs this voter's device has touched, and the total number of visits and finds. */
export const curiosity = (r: AdminRowDto) => ({ distinct: r.activity.length, total: r.activity.reduce((n, a) => n + a.count, 0) });

export interface Top {
  names: string[];
  value: number;
}

/** Everyone with the highest score above 0, ties together. `key` can return a second number to break ties (then names stay tied only if both match). */
export function topBy(rows: AdminRowDto[], score: (r: AdminRowDto) => number, tie: (r: AdminRowDto) => number = () => 0): Top | null {
  let best: { s: number; t: number } | null = null;
  for (const r of rows) {
    const s = score(r);
    const t = tie(r);
    if (s > 0 && (!best || s > best.s || (s === best.s && t > best.t))) best = { s, t };
  }
  if (!best) return null;
  return { names: [...new Set(rows.filter((r) => score(r) === best!.s && tie(r) === best!.t).map((r) => r.name))], value: best.s };
}

/** The cookie most often tapped first, among ballots nobody edited (the only ones whose order can be trusted). */
export function firstTapped(rows: AdminRowDto[]): { cookies: Top | null; ballots: number } {
  const counts = new Map<string, number>();
  let ballots = 0;
  for (const r of rows) {
    const first = r.pickOrder?.[0];
    if (!first) continue;
    ballots++;
    counts.set(first.name, (counts.get(first.name) ?? 0) + 1);
  }
  const max = Math.max(0, ...counts.values());
  // One tap each is not a trend.
  if (max < 2) return { cookies: null, ballots };
  return { cookies: { names: [...counts].filter(([, n]) => n === max).map(([n]) => n).sort((a, b) => a.localeCompare(b)), value: max }, ballots };
}

export interface FmkSummary {
  rounds: number;
  named: number;
  married: Top | null;
  killed: Top | null;
  /** Players by typed name, most rounds first, with the voter it probably is (same name, no proof). */
  players: { name: string; rounds: number; voter: boolean }[];
}

const topCookies = (counts: Map<string, number>): Top | null => {
  const max = Math.max(0, ...counts.values());
  return max > 0 ? { names: [...counts].filter(([, n]) => n === max).map(([n]) => n).sort((a, b) => a.localeCompare(b)), value: max } : null;
};

export function fmkSummary(plays: AdminFmkDto[], voters: AdminRowDto[]): FmkSummary {
  const married = new Map<string, number>();
  const killed = new Map<string, number>();
  const byName = new Map<string, { name: string; rounds: number }>();
  for (const p of plays) {
    married.set(p.marry, (married.get(p.marry) ?? 0) + 1);
    killed.set(p.kill, (killed.get(p.kill) ?? 0) + 1);
    if (p.name) {
      const k = normalizeName(p.name);
      const e = byName.get(k) ?? { name: p.name, rounds: 0 };
      e.rounds++;
      byName.set(k, e);
    }
  }
  const voterNames = new Set(voters.map((v) => normalizeName(v.name)));
  const players = [...byName]
    .map(([k, e]) => ({ name: e.name, rounds: e.rounds, voter: voterNames.has(k) }))
    .sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name));
  return { rounds: plays.length, named: plays.filter((p) => p.name).length, married: topCookies(married), killed: topCookies(killed), players };
}

/** FMK rounds whose typed name matches this voter's name. A guess: nothing ties a round to a ballot. */
export function fmkRoundsFor(name: string, plays: AdminFmkDto[]): number {
  const k = normalizeName(name);
  return plays.filter((p) => p.name && normalizeName(p.name) === k).length;
}
