// Reindeer Run rules shared by the game (client) and the score check (Worker), so they can't drift apart.

/**
 * Beginner is slow and forgiving (for little kids). Normal is in between. Insane starts fast and
 * keeps getting harder (it was "Normal" until 12/19; those scores moved to Insane in migration 0006).
 */
export type RunMode = "beginner" | "normal" | "insane";
export const RUN_MODES: RunMode[] = ["beginner", "normal", "insane"];
export const isRunMode = (m: unknown): m is RunMode => m === "beginner" || m === "normal" || m === "insane";

/** Top scroll speed in units a second (2 units make 1 meter), start speed and speed-up per second. */
export const RUN_SPEED: Record<RunMode, { start: number; max: number; accel: number }> = {
  beginner: { start: 5.5, max: 8, accel: 0.04 },
  normal: { start: 7.5, max: 16, accel: 0.12 },
  insane: { start: 11, max: 28, accel: 0.45 },
};
/** The fastest an honest run can cover ground, in meters a second, with a little slack. */
export const RUN_MAX_METERS_PER_SEC: Record<RunMode, number> = { beginner: 4.5, normal: 8.5, insane: 14.5 };
/** Cookies appear at most ~2 per meter, and a Sprinkle Star doubles each one. */
export const RUN_MAX_COOKIES_PER_METER = 4;
export const RUN_COOKIE_SLACK = 8;
/** No honest run goes this far. */
export const RUN_MAX_METERS = 20_000;
/** A run that has been open longer than this can't be finished. */
export const RUN_MAX_AGE_MS = 2 * 60 * 60 * 1000;
/** Quick plays like a "run" is under this many ms are rejected. */
export const RUN_MIN_MS = 1500;

/** Returns why a finished run can't be real, or null if it passes. Server-side only authority. */
export function runProblem(mode: RunMode, cookies: number, meters: number, elapsedMs: number): string | null {
  if (!Number.isInteger(cookies) || !Number.isInteger(meters) || cookies < 0 || meters < 0) return "Scores are whole numbers.";
  if (elapsedMs < RUN_MIN_MS) return "That run was too short to count.";
  if (elapsedMs > RUN_MAX_AGE_MS) return "That run took too long to count.";
  if (meters > RUN_MAX_METERS) return "That distance is out of range.";
  if (meters > (elapsedMs / 1000) * RUN_MAX_METERS_PER_SEC[mode] + 5) return "That run was faster than the game allows.";
  if (cookies > Math.ceil(meters * RUN_MAX_COOKIES_PER_METER) + RUN_COOKIE_SLACK) return "That is more cookies than the trail holds.";
  return null;
}
