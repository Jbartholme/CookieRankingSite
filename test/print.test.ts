import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import { Browser } from "./helpers";

/** Rasterizes our rect-per-module SVG and decodes it with jsQR. */
function decodeSvg(svg: string): string | null {
  const size = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)![1]);
  const scale = 6;
  const px = size * scale;
  const data = new Uint8ClampedArray(px * px * 4).fill(255);
  for (const m of svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1"\/>/g)) {
    const x0 = Number(m[1]) * scale;
    const y0 = Number(m[2]) * scale;
    for (let y = y0; y < y0 + scale; y++)
      for (let x = x0; x < x0 + scale; x++) {
        const i = (y * px + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
  }
  return jsQR(data, px, px)?.data ?? null;
}

describe("/print QR code", () => {
  it("decodes to the configured address", async () => {
    const res = await new Browser().req("GET", "/api/qr.svg");
    expect(res.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(decodeSvg(await res.text())).toBe("https://cookies.kyngrove.com");
  });
});
