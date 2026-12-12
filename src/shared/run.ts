// Reindeer Run rules shared by the game (client) and the score check (Worker), so they can't drift apart.

/** Fastest the game ever scrolls: 21 units a second, and 2 units make 1 meter. */
export const RUN_MAX_METERS_PER_SEC = 11;
/** Cookies appear at most ~1.5 per meter, and a Sprinkle Star doubles each one. */
export const RUN_MAX_COOKIES_PER_METER = 3.2;
export const RUN_COOKIE_SLACK = 8;
/** No honest run goes this far. */
export const RUN_MAX_METERS = 20_000;
/** A run that has been open longer than this can't be finished. */
export const RUN_MAX_AGE_MS = 2 * 60 * 60 * 1000;
/** Quick plays like a "run" is under this many ms are rejected. */
export const RUN_MIN_MS = 1500;

/** Returns why a finished run can't be real, or null if it passes. Server-side only authority. */
export function runProblem(cookies: number, meters: number, elapsedMs: number): string | null {
  if (!Number.isInteger(cookies) || !Number.isInteger(meters) || cookies < 0 || meters < 0) return "Scores are whole numbers.";
  if (elapsedMs < RUN_MIN_MS) return "That run was too short to count.";
  if (elapsedMs > RUN_MAX_AGE_MS) return "That run took too long to count.";
  if (meters > RUN_MAX_METERS) return "That distance is out of range.";
  if (meters > (elapsedMs / 1000) * RUN_MAX_METERS_PER_SEC + 5) return "That run was faster than the game allows.";
  if (cookies > Math.ceil(meters * RUN_MAX_COOKIES_PER_METER) + RUN_COOKIE_SLACK) return "That is more cookies than the trail holds.";
  return null;
}
