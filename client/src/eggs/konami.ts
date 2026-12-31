// The Konami code: up up down down left right left right B A.
// On a phone: swipe up, up, down, down, left, right, left, right, then tap twice.

export const KONAMI = ["up", "up", "down", "down", "left", "right", "left", "right", "b", "a"] as const;
export type KonamiStep = (typeof KONAMI)[number] | string;

/** Feeds one step; returns the new progress and whether the code just completed. */
export function konamiStep(progress: number, step: KonamiStep): { progress: number; done: boolean } {
  if (step === KONAMI[progress]) {
    const next = progress + 1;
    return next === KONAMI.length ? { progress: 0, done: true } : { progress: next, done: false };
  }
  // A wrong step: start over, but an "up" can start a fresh attempt (up up up down... still works).
  if (step === "up") return { progress: progress >= 2 && KONAMI[progress] === "down" ? progress : 1, done: false };
  return { progress: 0, done: false };
}

const KEYS: Record<string, KonamiStep> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", b: "b", B: "b", a: "a", A: "a" };
export const keyToStep = (key: string): KonamiStep | null => KEYS[key] ?? null;

/** A swipe's direction, or null if it was too short to count. Phone taps count as B then A. */
export function swipeToStep(dx: number, dy: number, min = 30): KonamiStep | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}
