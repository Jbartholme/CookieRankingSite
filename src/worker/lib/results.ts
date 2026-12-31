import { byName } from "../../shared/normalize";
import type { ClassicRow, CookieDto, ListId, NewcomerRow, ResultsDto } from "../../shared/types";

export interface Tally {
  top: number;
  bottom: number;
  keep: number;
  trash: number;
}

export interface ComputeInput {
  cookies: CookieDto[];
  tallies: Map<string, Tally>;
  ballots: number;
  version: number;
  status: "open" | "closed";
  verdicts?: Partial<Record<ListId, string | null>>;
}

// A cookie lands on a Classics list as soon as it has any Top or Bottom and its net isn't zero.
// (It used to need 3 mentions, which left the lists nearly empty with a handful of family ballots.)
export const MIN_MENTIONS = 1;

/**
 * Wilson score lower bound (95%, z = 1.96) for `good` out of `total`, as a number from 0 to 100.
 * "Given how few votes there are, how low might this cookie's true approval really be?"
 * 1 of 1 scores 21 but 7 of 7 scores 65; no votes score 0.
 */
export function wilsonScore(good: number, total: number): number {
  if (total <= 0) return 0;
  const z = 1.96;
  const p = good / total;
  const z2 = z * z;
  const lower = (p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / (1 + z2 / total);
  return Math.round(Math.max(0, lower) * 1000) / 10;
}

const empty: Tally = { top: 0, bottom: 0, keep: 0, trash: 0 };

/**
 * Assigns shared competition ranks (1, 1, 3) to a list that is already sorted.
 * `sameKey` says whether two neighbours tie on every ranking criterion except name.
 */
function rank<T extends { rank: number | null; tie: boolean }>(rows: T[], sameKey: (a: T, b: T) => boolean): T[] {
  const out = rows.map((r) => ({ ...r, rank: null as number | null, tie: false }));
  out.forEach((row, i) => {
    const prev = out[i - 1];
    if (prev && sameKey(prev, row)) {
      row.rank = prev.rank;
      row.tie = true;
      prev.tie = true;
    } else {
      row.rank = i + 1;
    }
  });
  return out;
}

export function computeResults(input: ComputeInput): ResultsDto {
  const { cookies, tallies, ballots } = input;

  // Classics use net score. With ~30 voters each giving only 3 to 5 Top and Bottom
  // across 23 cookies, a "50% of voters" rule could almost never trigger.
  const classics: ClassicRow[] = cookies
    .filter((c) => c.grp === "classic")
    .map((c) => {
      const t = tallies.get(c.id) ?? empty;
      return {
        id: c.id,
        name: c.name,
        photoUrl: c.photoUrl,
        top: t.top,
        bottom: t.bottom,
        net: t.top - t.bottom,
        mentions: t.top + t.bottom,
        score: wilsonScore(t.top, t.top + t.bottom),
        rank: null,
        tie: false,
      };
    })
    .sort(byName);

  const qualifies = (r: ClassicRow) => r.mentions >= MIN_MENTIONS;
  const classicNice = rank(
    classics.filter((r) => qualifies(r) && r.net > 0).sort((a, b) => b.score - a.score || b.top - a.top || byName(a, b)),
    (a, b) => a.top === b.top && a.bottom === b.bottom,
  );
  const classicNaughty = rank(
    classics
      .filter((r) => qualifies(r) && r.net < 0)
      .map((r) => ({ ...r, score: wilsonScore(r.bottom, r.mentions) })) // Naughty: confidence that it's disliked
      .sort((a, b) => b.score - a.score || b.bottom - a.bottom || byName(a, b)),
    (a, b) => a.top === b.top && a.bottom === b.bottom,
  );
  const listed = new Set([...classicNice, ...classicNaughty].map((r) => r.id));
  // Split votes (net 0): a cookie people argued over (6 Tops, 6 Bottoms) beats one nobody mentioned,
  // so order by score (more votes, more confidence). Cookies with no votes score 0 and come last.
  const classicMiddle = classics.filter((r) => !listed.has(r.id)).sort((a, b) => b.score - a.score || b.top - a.top || byName(a, b));

  // Newcomers: every voter rates every newcomer, so a simple majority works.
  const newcomers: NewcomerRow[] = cookies
    .filter((c) => c.grp === "newcomer")
    .map((c) => {
      const t = tallies.get(c.id) ?? empty;
      return {
        id: c.id,
        name: c.name,
        photoUrl: c.photoUrl,
        keep: t.keep,
        trash: t.trash,
        // Out of the ballots that rated this cookie: a ballot sent before a newcomer joined the plate
        // never rated it, so dividing by every ballot would keep it off both lists.
        keepPct: t.keep + t.trash > 0 ? t.keep / (t.keep + t.trash) : 0,
        trashPct: t.keep + t.trash > 0 ? t.trash / (t.keep + t.trash) : 0,
        score: wilsonScore(t.keep, t.keep + t.trash),
        rank: null,
        tie: false,
      };
    })
    .sort(byName);

  // More Keeps than Trashes (out of the ballots that rated it) is Nice; more Trashes is Naughty.
  // Ranked by Wilson score, so 11 Keep / 3 Trash beats 11 Keep / 5 Trash.
  // An even split is on neither list, and no cookie can be on both.
  const newNice = rank(
    newcomers.filter((r) => r.keep > r.trash).sort((a, b) => b.score - a.score || b.keep - a.keep || byName(a, b)),
    (a, b) => a.keep === b.keep && a.trash === b.trash,
  );
  const newNaughty = rank(
    newcomers
      .filter((r) => r.trash > r.keep)
      .map((r) => ({ ...r, score: wilsonScore(r.trash, r.keep + r.trash) }))
      .sort((a, b) => b.score - a.score || b.trash - a.trash || byName(a, b)),
    (a, b) => a.keep === b.keep && a.trash === b.trash,
  );
  const newListed = new Set([...newNice, ...newNaughty].map((r) => r.id));
  const newSplit = newcomers.filter((r) => !newListed.has(r.id));

  return {
    version: input.version,
    ballots,
    status: input.status,
    final: false,
    classics: { nice: classicNice, naughty: classicNaughty, middle: classicMiddle, all: classics },
    newcomers: { nice: newNice, naughty: newNaughty, split: newSplit, all: newcomers },
    verdicts: {
      classics_nice: input.verdicts?.classics_nice ?? null,
      classics_naughty: input.verdicts?.classics_naughty ?? null,
      newcomers_nice: input.verdicts?.newcomers_nice ?? null,
      newcomers_naughty: input.verdicts?.newcomers_naughty ?? null,
    },
  };
}

/** The cookie names on each list, in rank order. The only thing Santa ever sees. */
/** How many cookies at the top of a list Santa's line is about (the podium). */
export const VERDICT_LEADERS = 3;

/** The podium of each list, best first: what Santa's line talks about. */
export function listLeaders(r: ResultsDto): Record<ListId, string[]> {
  const n = listNames(r);
  return {
    classics_nice: n.classics_nice.slice(0, VERDICT_LEADERS),
    classics_naughty: n.classics_naughty.slice(0, VERDICT_LEADERS),
    newcomers_nice: n.newcomers_nice.slice(0, VERDICT_LEADERS),
    newcomers_naughty: n.newcomers_naughty.slice(0, VERDICT_LEADERS),
  };
}

/** Which line-up a cached line was written for. A line is shown only while its podium is unchanged. */
export const leadersKey = (leaders: string[]) => `podium:${leaders.join("|")}`;

export function listNames(r: ResultsDto): Record<ListId, string[]> {
  return {
    classics_nice: r.classics.nice.map((c) => c.name),
    classics_naughty: r.classics.naughty.map((c) => c.name),
    newcomers_nice: r.newcomers.nice.map((c) => c.name),
    newcomers_naughty: r.newcomers.naughty.map((c) => c.name),
  };
}
