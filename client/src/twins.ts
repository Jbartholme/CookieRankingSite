import type { ContestDto, MyBallotDto, VoterPicksDto } from "../../src/shared/types";

// Cookie Twin: the person who shares the most of your classic Top picks (at least 3).
// Cookie Grinch: the person who shares the most of your classic Bottom picks (at least 3).
// Ties go to whoever also agrees most on the other list; anyone still tied is shown together.

export const TWIN_MIN = 3;

export interface CookieMatch {
  /** Everyone tied for the closest match. */
  names: string[];
  /** The cookies you share (with the first name, when several tie). */
  shared: string[];
}

interface Side {
  top: string[];
  bottom: string[];
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const overlap = (a: string[], b: string[]) => a.filter((x) => b.includes(x));

/** Your classic Top and Bottom picks as cookie names. */
export function myLists(contest: ContestDto, b: MyBallotDto): Side {
  const byId = new Map(contest.cookies.map((k) => [k.id, k.name]));
  const top: string[] = [];
  const bottom: string[] = [];
  for (const [id, ch] of Object.entries(b.picks)) {
    const name = byId.get(id);
    if (!name) continue;
    if (ch === "top") top.push(name);
    if (ch === "bottom") bottom.push(name);
  }
  return { top, bottom };
}

function best(me: Side, others: (Side & { name: string })[], side: "top" | "bottom"): CookieMatch | null {
  const other = side === "top" ? "bottom" : "top";
  let top: { names: string[]; shared: string[]; score: number; tie: number } | null = null;
  for (const o of others) {
    const shared = overlap(me[side], o[side]);
    if (shared.length < TWIN_MIN) continue;
    const tie = overlap(me[other], o[other]).length;
    if (!top || shared.length > top.score || (shared.length === top.score && tie > top.tie)) {
      top = { names: [o.name], shared, score: shared.length, tie };
    } else if (shared.length === top.score && tie === top.tie && !top.names.includes(o.name)) {
      top.names.push(o.name);
    }
  }
  return top && { names: top.names, shared: top.shared };
}

/**
 * Your twin and grinch among everyone's public ballots (/api/votes). Your own row is the one
 * with your name and exactly your picks, and is left out.
 */
export function cookieMatches(contest: ContestDto, b: MyBallotDto, rows: VoterPicksDto[]): { twin: CookieMatch | null; grinch: CookieMatch | null } {
  const me = myLists(contest, b);
  let skippedSelf = false;
  const others = rows
    .map((r) => ({ name: r.name, top: r.top.map((c) => c.name), bottom: r.bottom.map((c) => c.name) }))
    .filter((o) => {
      if (!skippedSelf && o.name === b.name && sameSet(o.top, me.top) && sameSet(o.bottom, me.bottom)) {
        skippedSelf = true;
        return false;
      }
      return true;
    });
  return { twin: best(me, others, "top"), grinch: best(me, others, "bottom") };
}

/** Twin and grinch for one /api/votes-style row among all the other rows (used by the private admin table). */
export function matchesForRow(row: VoterPicksDto, rows: VoterPicksDto[]): { twin: CookieMatch | null; grinch: CookieMatch | null } {
  const side = (r: VoterPicksDto) => ({ top: r.top.map((c) => c.name), bottom: r.bottom.map((c) => c.name) });
  const others = rows.filter((r) => r !== row).map((r) => ({ name: r.name, ...side(r) }));
  const me = side(row);
  return { twin: best(me, others, "top"), grinch: best(me, others, "bottom") };
}
