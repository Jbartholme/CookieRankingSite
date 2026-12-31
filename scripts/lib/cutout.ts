// Cuts a plain white or black background out of a cookie photo, so the cookie sits right on the card.
//
// It flood-fills from the photo's edges through pixels that are near-white or near-black, and makes
// only those transparent. Light parts of the cookie itself (icing, powdered sugar) survive as long
// as a darker outline separates them from the background, because the fill can't jump across it.
// The outline gets a soft 2-pixel fade so cookies don't look cut out with scissors.
//
// Pure function on raw RGBA pixels (no sharp), so it runs in the tests too.

export interface CutoutOptions {
  /** A pixel whose darkest channel is at least this counts as white background. 0–255. */
  white?: number;
  /** A pixel whose brightest channel is at most this counts as black background. 0–255. */
  black?: number;
}

export interface CutoutResult {
  /** Share of the photo that turned transparent, 0–1. */
  removed: number;
  /** False when there was no plain background to remove (or it was the whole photo); pixels are untouched then. */
  applied: boolean;
}

const SOFT = 36; // how far below/above the cutoff the edge fade reaches

/** Edits `rgba` in place (4 bytes per pixel). */
export function cutOutBackground(rgba: Uint8Array, width: number, height: number, opts: CutoutOptions = {}): CutoutResult {
  const white = opts.white ?? 232;
  const black = opts.black ?? 40;
  const n = width * height;
  const isBg = (p: number) => {
    const r = rgba[p * 4]!, g = rgba[p * 4 + 1]!, b = rgba[p * 4 + 2]!;
    const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
    return (lo >= white && hi - lo <= 28) || hi <= black;
  };

  // 0 = cookie, 1 = background (connected to an edge)
  const bg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  const seed = (p: number) => {
    if (!bg[p] && isBg(p)) {
      bg[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (head < tail) {
    const p = queue[head++]!;
    const x = p % width;
    if (x > 0) seed(p - 1);
    if (x < width - 1) seed(p + 1);
    if (p >= width) seed(p - width);
    if (p < n - width) seed(p + width);
  }

  const removed = tail / n;
  // Nothing plain to remove (a plate, a table), or the "background" is the whole photo: leave it be.
  if (removed < 0.03 || removed > 0.97) return { removed, applied: false };

  for (let p = 0; p < n; p++) if (bg[p]) rgba[p * 4 + 3] = 0;

  // Soft edge: cookie pixels within 2 px of the background fade by how close they are to it.
  const near = (p: number, x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
        if (bg[yy * width + xx]) return true;
      }
    return false;
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (bg[p] || !near(p, x, y)) continue;
      const r = rgba[p * 4]!, g = rgba[p * 4 + 1]!, b = rgba[p * 4 + 2]!;
      const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
      // 1 = looks exactly like background, 0 = clearly cookie
      const towardWhite = hi - lo <= 28 ? (lo - (white - SOFT)) / SOFT : 0;
      const towardBlack = (black + SOFT - hi) / SOFT;
      const likeBg = Math.min(1, Math.max(0, towardWhite, towardBlack));
      rgba[p * 4 + 3] = Math.round(255 * (1 - likeBg * 0.85));
    }
  return { removed, applied: true };
}
