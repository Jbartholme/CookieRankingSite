import { describe, expect, it } from "vitest";
import { cutOutBackground } from "../scripts/lib/cutout";

/** A w×h photo: background color, a brown cookie disc with a darker rim, and white icing in the middle. */
function photo(bg: [number, number, number], w = 60, h = 60) {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - w / 2, y - h / 2);
      const c: [number, number, number] = d < 8 ? [250, 250, 248] : d < 20 ? [176, 120, 64] : d < 22 ? [120, 78, 40] : bg;
      px.set([...c, 255], (y * w + x) * 4);
    }
  return px;
}
const alpha = (px: Uint8Array, w: number, x: number, y: number) => px[(y * w + x) * 4 + 3];

describe("photo background cut-out", () => {
  it.each([
    ["white", [255, 255, 255]],
    ["off-white", [240, 238, 236]],
    ["black", [8, 8, 8]],
  ] as const)("removes a %s background and keeps the cookie, icing included", (_label, bg) => {
    const px = photo([...bg]);
    const r = cutOutBackground(px, 60, 60);
    expect(r.applied).toBe(true);
    expect(alpha(px, 60, 1, 1)).toBe(0); // corner
    expect(alpha(px, 60, 30, 30)).toBe(255); // white icing, walled in by the cookie
    expect(alpha(px, 60, 30, 45)).toBe(255); // cookie body
  });

  it("leaves a photo alone when there's no plain background", () => {
    const px = photo([90, 140, 200]);
    const before = px.slice();
    expect(cutOutBackground(px, 60, 60).applied).toBe(false);
    expect(px).toEqual(before);
  });
});
