// QR code for the printed /print page, drawn as SVG squares in the Worker.
// Uses only the encoder core of the well-known `qrcode` package (no canvas, no network).
// @ts-expect-error: the core module has no type declarations of its own
import { create } from "qrcode/lib/core/qrcode.js";

interface QrModules {
  size: number;
  get(row: number, col: number): number | boolean;
}

export function qrMatrix(text: string): boolean[][] {
  const { modules } = create(text, { errorCorrectionLevel: "M" }) as { modules: QrModules };
  return Array.from({ length: modules.size }, (_, r) => Array.from({ length: modules.size }, (_, c) => !!modules.get(r, c)));
}

/** Black squares on white with the standard 4-module quiet zone. One <rect> per dark module. */
export function qrSvg(text: string): string {
  const m = qrMatrix(text);
  const quiet = 4;
  const size = m.length + quiet * 2;
  const rects: string[] = [];
  m.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`);
    }),
  );
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><g fill="#000">${rects.join("")}</g></svg>`
  );
}
