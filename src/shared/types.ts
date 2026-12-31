// Types shared by the Worker and the React client. Totals only: no voter or baker names.

export type Group = "classic" | "newcomer";
/** "na" = this newcomer never reached me (supply issues); it counts as answered but not as a vote. */
export type Choice = "top" | "bottom" | "keep" | "trash" | "na";
/** One row of the "who voted for what" page: a voter's name and what they picked (cookie names). */
export interface PickedCookieDto {
  name: string;
  photoUrl: string | null;
}
export interface VoterPicksDto {
  name: string;
  top: PickedCookieDto[];
  bottom: PickedCookieDto[];
  /** Every newcomer, always in the same (A to Z) order, with this voter's Keep or Trash. */
  newcomers: (PickedCookieDto & { choice: "keep" | "trash" | "na" | null })[];
  /** Sent or last changed between 11 PM and 3 AM Pacific (the Midnight Snacker achievement). */
  lateNight?: boolean;
}

export type ListId = "classics_nice" | "classics_naughty" | "newcomers_nice" | "newcomers_naughty";
export const LIST_IDS: ListId[] = ["classics_nice", "classics_naughty", "newcomers_nice", "newcomers_naughty"];

export const CLASSIC_MIN = 3; // Top and Bottom each take 3 to 5 classics
export const CLASSIC_PICKS = 5; // the most on Top (and on Bottom)
export const MAX_BALLOTS_PER_DEVICE = 10;
export const EARLY_RESULTS_UNDER = 10;

export interface CookieDto {
  id: string;
  grp: Group;
  name: string;
  description: string;
  photoUrl: string | null;
  /** Not shipped to everyone: the ballot shows a note, and a limited newcomer is optional to rate. */
  limited: boolean;
}

export interface ContestDto {
  title: string;
  slug: string;
  closesAt: string;
  status: "open" | "closed";
  cookies: CookieDto[];
  musicUrl: string | null;
  turnstileSiteKey: string;
  publicUrl: string;
}

export interface ClassicRow {
  id: string;
  name: string;
  photoUrl: string | null;
  top: number;
  bottom: number;
  net: number;
  mentions: number;
  /** 0 to 100: cautious share of good votes (Nice) or bad votes (Naughty). See wilsonScore. */
  score: number;
  rank: number | null;
  tie: boolean;
}

export interface NewcomerRow {
  id: string;
  name: string;
  photoUrl: string | null;
  keep: number;
  trash: number;
  keepPct: number;
  trashPct: number;
  /** 0 to 100: cautious share of Keeps (Nice) or Trashes (Naughty). See wilsonScore. */
  score: number;
  rank: number | null;
  tie: boolean;
}

export interface ResultsDto {
  version: number;
  ballots: number;
  status: "open" | "closed";
  final: boolean; // true when served from the frozen snapshot
  classics: { nice: ClassicRow[]; naughty: ClassicRow[]; middle: ClassicRow[]; all: ClassicRow[] };
  newcomers: { nice: NewcomerRow[]; naughty: NewcomerRow[]; split: NewcomerRow[]; all: NewcomerRow[] };
  verdicts: Record<ListId, string | null>;
}

export interface MyBallotDto {
  ballotId: string;
  name: string;
  picks: Record<string, Choice>;
  /** Sent or last changed between 11 PM and 3 AM Pacific (the Midnight Snacker achievement). */
  lateNight?: boolean;
}

// ---- Reindeer Run (mini game) ----
export type RunModeName = "beginner" | "normal" | "insane";
export interface RunBoardRow {
  name: string;
  value: number;
  /** True when this ballot is on the device asking. */
  mine: boolean;
}
/** One mode's two boards. */
export interface RunModeBoard {
  cookies: RunBoardRow[];
  meters: RunBoardRow[];
  players: number;
}
export type RunBoardDto = Record<RunModeName, RunModeBoard>;
export interface RunFinishDto {
  ok: true;
  mode: RunModeName;
  bestCookies: number;
  bestMeters: number;
  newCookiesBest: boolean;
  newMetersBest: boolean;
  /** 1 = first place on that board. */
  rankCookies: number;
  rankMeters: number;
  players: number;
}

// ---- The secret /FMK game ----

export interface FmkCookieTally {
  id: string;
  name: string;
  photoUrl: string | null;
  fuck: number;
  marry: number;
  kill: number;
}

export interface FmkPlayDto {
  /** null when the contestant left the name blank (or it was purged). */
  name: string | null;
  fuck: { name: string; photoUrl: string | null };
  marry: { name: string; photoUrl: string | null };
  kill: { name: string; photoUrl: string | null };
  at: string;
}

export interface FmkResultsDto {
  rounds: number;
  cookies: FmkCookieTally[];
  /** Newest first, at most 30. */
  recent: FmkPlayDto[];
}

// ---- Fun stats on the results page (public, names only) ----

/** Who sent the first and the most recent ballot. Times stay as the ISO instant; the page shows them in Pacific. */
export interface StatsTimesDto {
  first: { name: string; at: string } | null;
  last: { name: string; at: string } | null;
}
