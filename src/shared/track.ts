// What the "clicked around" column in the private /admin table can show. The client sends one of these
// ids (never anything free-form), and the Worker rejects any id that is not listed here.

export const TRACK_EVENTS = {
  page_home: "Home / ballot page",
  page_results: "Results page",
  page_votes: "Who voted for what",
  page_achievements: "Who unlocked what",
  page_secrets: "Secrets guide",
  egg_konami: "Konami cookie rain",
  egg_grandpa: "Right-click for Grandpa",
  egg_sprinkles: "Shift sprinkle trail",
  egg_bite: "Bit a cookie photo",
  egg_shake: "Shook the phone",
  egg_santa: "Santa flyover",
  egg_ingredients: "Ingredients tooltip",
  egg_credits: "Secret credits",
  egg_catch: "Cookie catch game",
} as const;

export type TrackEvent = keyof typeof TRACK_EVENTS;
export const TRACK_IDS = Object.keys(TRACK_EVENTS) as [TrackEvent, ...TrackEvent[]];

export interface ActivityDto {
  event: string;
  count: number;
  firstAt: string;
  lastAt: string;
}

/** One voter in the private admin table. */
export interface AdminRowDto {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  top: string[];
  bottom: string[];
  newcomers: { name: string; choice: "keep" | "trash" | "na" | null }[];
  /**
   * The picks in the order they were sent (the order they were tapped, as far as the ballot form
   * keeps it). null when the ballot was edited after it was first sent: an edit reloads the picks
   * and sends them again, so their order no longer says what was tapped first.
   */
  pickOrder: { name: string; choice: "top" | "bottom" | "keep" | "trash" | "na" }[] | null;
  lateNight: boolean;
  /** More than one ballot was made on this device, so "clicked around" is shared between them. */
  sharedDevice: boolean;
  /** Visits and egg finds recorded for this voter's device. Empty when nothing was recorded. */
  activity: ActivityDto[];
  run: { mode: string; bestCookies: number; bestMeters: number; plays: number }[];
}

/** One FMK round for the private admin page. The name is whatever the player typed (or null). */
export interface AdminFmkDto {
  name: string | null;
  fuck: string;
  marry: string;
  kill: string;
  at: string;
}
