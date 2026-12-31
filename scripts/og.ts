// npm run og
// Builds client/public/og.png (1200x630), the share preview image, from an SVG drawn here.
// Palette from the design tokens; title in Young Serif; a pixel Santa from the same sprite as the loading screen.
// Re-run next year after changing TITLE.
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

const TITLE = "The Reed Christmas Cookie Thing 2026";
const LINE = "Pick your favorites. Santa is checking the list twice.";
const root = path.resolve(import.meta.dirname, "..");

// Same sprite as client/src/components/Santa.tsx.
const SPRITE = fs
  .readFileSync(path.join(root, "client/src/components/Santa.tsx"), "utf8")
  .match(/const SPRITE = \[([\s\S]*?)\];/)![1]!
  .match(/"([^"]+)"/g)!
  .map((s) => s.slice(1, -1));
const PALETTE: Record<string, string> = {
  R: "#c8102e", W: "#f4f4f0", S: "#f2c29b", K: "#1b1b1b", N: "#e2777a",
  P: "#f3e3b5", l: "#9c8a5a", G: "#e0b25a", B: "#6b3f1d", T: "#e0b25a",
};

const px = 16;
const sx = 1200 - 80 - SPRITE[0]!.length * px;
const sy = (630 - SPRITE.length * px) / 2;
const santa = SPRITE.flatMap((row, y) =>
  [...row].map((ch, x) => (ch === "." ? "" : `<rect x="${sx + x * px}" y="${sy + y * px}" width="${px}" height="${px}" fill="${PALETTE[ch]}"/>`)),
).join("");

// A few pixel snowflakes.
let seed = 7;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const snow = Array.from({ length: 70 }, () => `<rect x="${Math.round(rnd() * 1200)}" y="${Math.round(rnd() * 630)}" width="6" height="6" fill="#e7efe9" opacity="${(0.25 + rnd() * 0.5).toFixed(2)}"/>`).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#1d4a39"/>
  ${snow}
  <rect x="0" y="590" width="1200" height="40" fill="#a3283a"/>
  <text x="80" y="150" font-family="DM Mono" font-size="26" letter-spacing="5" fill="#e0b25a">THE REED FAMILY</text>
  <text x="80" y="260" font-family="Young Serif" font-size="84" fill="#f2f7f3">Christmas</text>
  <text x="80" y="355" font-family="Young Serif" font-size="84" fill="#f2f7f3">Cookie Thing</text>
  <text x="80" y="440" font-family="Young Serif" font-size="56" fill="#e0b25a">2026</text>
  <text x="80" y="505" font-family="DM Mono" font-size="24" fill="#c9d6ce">${LINE.split(". ")[0]}.</text>
  <text x="80" y="540" font-family="DM Mono" font-size="24" fill="#c9d6ce">${LINE.split(". ")[1]}</text>
  ${santa}
</svg>`;

const png = new Resvg(svg, {
  font: {
    fontFiles: [path.join(root, "scripts/assets/YoungSerif-Regular.ttf"), path.join(root, "scripts/assets/DMMono-Medium.ttf")],
    loadSystemFonts: false,
    defaultFontFamily: "Young Serif",
  },
}).render().asPng();
const out = path.join(root, "client/public/og.png");
fs.writeFileSync(out, png);
console.log(`Wrote ${out} (${Math.round(png.length / 1024)} KB) for "${TITLE}"`);
