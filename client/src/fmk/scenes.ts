// The three little 8-bit cartoons. Each one is a pure function of time: draw(ctx, t, sprite) paints
// one frame on a 160x100 canvas, so it can be replayed, skipped or frozen for reduced motion.
// Nothing here is explicit: "fuck" is a door that shuts and shakes while hearts and crumbs fly out.

import { SPRITE } from "./sprite";

export const W = 160;
export const H = 100;
export const SCENE_MS = 3800;

export type Verdict = "fuck" | "marry" | "kill";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v: number) => v * v * (3 - 2 * v);
/** Progress of t through [a, b], 0..1. */
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** Stable pseudo-random 0..1 for particle i. */
const rnd = (i: number, salt = 0) => {
  const x = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** Step a number to the pixel grid so everything looks chunky. */
const q = (v: number) => Math.round(v);

function rect(g: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  g.fillStyle = color;
  g.fillRect(q(x), q(y), q(w), q(h));
}

function bands(g: CanvasRenderingContext2D, colors: string[], from: number, to: number) {
  const h = (to - from) / colors.length;
  colors.forEach((c, i) => rect(g, c, 0, from + i * h, W, Math.ceil(h) + 1));
}

// 5x5-ish pixel heart
const HEART = ["01010", "11111", "11111", "01110", "00100"];
function heart(g: CanvasRenderingContext2D, x: number, y: number, color: string, s = 1) {
  g.fillStyle = color;
  HEART.forEach((row, j) => [...row].forEach((c, i) => c === "1" && g.fillRect(q(x + i * s), q(y + j * s), s, s)));
}

function crumb(g: CanvasRenderingContext2D, x: number, y: number, s = 2) {
  g.fillStyle = "#c98a3c";
  g.fillRect(q(x), q(y), s, s);
  g.fillStyle = "#5a3318";
  if (s > 1) g.fillRect(q(x), q(y), 1, 1);
}

function cookie(g: CanvasRenderingContext2D, sprite: HTMLCanvasElement, x: number, y: number, scaleX = 1, scaleY = 1, alpha = 1) {
  g.globalAlpha = alpha;
  const w = SPRITE * scaleX;
  const h = SPRITE * scaleY;
  g.drawImage(sprite, q(x - w / 2), q(y - h), q(w), q(h));
  g.globalAlpha = 1;
}

function shadow(g: CanvasRenderingContext2D, x: number, y: number, w: number) {
  g.globalAlpha = 0.3;
  rect(g, "#000", x - w / 2, y - 1, w, 3);
  g.globalAlpha = 1;
}

/** Pixel milk glass. */
function milk(g: CanvasRenderingContext2D, x: number, y: number) {
  rect(g, "#222", x - 7, y - 24, 14, 24);
  rect(g, "#f4f7ff", x - 6, y - 18, 12, 17);
  rect(g, "#cfd8f0", x - 6, y - 8, 12, 7);
  rect(g, "#222", x - 7, y - 24, 14, 2);
  rect(g, "#fff", x - 4, y - 16, 2, 8);
}

function stars(g: CanvasRenderingContext2D, t: number, color = "#fff") {
  for (let i = 0; i < 18; i++) if (((t / 300 + i * 1.7) | 0) % 3 !== 0) rect(g, color, rnd(i) * W, rnd(i, 1) * 50, 1, 1);
}

// ---------------------------------------------------------------- MARRY

function drawMarry(g: CanvasRenderingContext2D, t: number, s: HTMLCanvasElement) {
  bands(g, ["#3a2a6a", "#5a3a8a", "#8a4a9a", "#c46aa0", "#f0a0b0"], 0, 70);
  stars(g, t);
  // chapel
  rect(g, "#e8dcc8", 96, 34, 52, 40);
  rect(g, "#a0522d", 92, 28, 60, 8);
  rect(g, "#a0522d", 100, 20, 44, 8);
  rect(g, "#a0522d", 112, 12, 20, 8);
  rect(g, "#f0d060", 121, 2, 2, 10);
  rect(g, "#f0d060", 118, 5, 8, 2);
  rect(g, "#5a3318", 114, 50, 16, 24); // door
  rect(g, "#f0d060", 126, 62, 2, 2);
  rect(g, "#6ac0f0", 102, 44, 6, 8);
  rect(g, "#6ac0f0", 136, 44, 6, 8);
  // bells swing in the tower
  const sw = Math.sin(t / 110) * clamp(t / 500) * 3;
  rect(g, "#f0d060", 118 + sw, 24, 4, 5);
  rect(g, "#f0d060", 124 - sw, 24, 4, 5);
  // path + grass
  rect(g, "#3a8a4a", 0, 74, W, 26);
  rect(g, "#6a5a4a", 0, 82, W, 8);
  for (let i = 0; i < 24; i++) rect(g, "#4aa05a", rnd(i, 2) * W, 74 + rnd(i, 3) * 26, 2, 1);

  // cookie walks in, then bounces happily
  const walk = ease(span(t, 0, 1500));
  const x = -20 + walk * 74;
  const hop = t < 1500 ? Math.abs(Math.sin(t / 90)) * 5 : Math.abs(Math.sin(t / 160)) * 3 * span(t, 1500, 3800);
  shadow(g, x, 90, 26);
  cookie(g, s, x, 90 - hop);
  // veil
  if (t > 700) {
    rect(g, "#fff", x - 9, 90 - hop - 33, 18, 3);
    rect(g, "#e8e8ff", x - 11, 90 - hop - 30, 3, 14);
    rect(g, "#e8e8ff", x + 8, 90 - hop - 30, 3, 14);
  }
  // the glass of milk is waiting at the altar
  const mx = 90;
  milk(g, mx, 90 - (t > 1700 ? Math.abs(Math.sin(t / 150)) * 2 : 0));
  rect(g, "#222", mx - 2, 76, 1, 1);
  rect(g, "#222", mx + 1, 76, 1, 1);
  // ring drops in
  if (t > 1500) {
    const p = ease(span(t, 1500, 2000));
    const ry = -8 + p * 56;
    rect(g, "#f0d060", 70, ry, 6, 6);
    rect(g, "#3a2a6a", 71, ry + 1, 4, 4);
    rect(g, "#9ae8ff", 72, ry - 3, 2, 3);
  }
  // hearts float up, rice (confetti) rains
  if (t > 2000) {
    for (let i = 0; i < 12; i++) {
      const born = 2000 + i * 120;
      const a = (t - born) / 1400;
      if (a < 0 || a > 1) continue;
      heart(g, 62 + rnd(i) * 40 + Math.sin(a * 6 + i) * 4, 78 - a * 70, i % 2 ? "#ff4f7a" : "#ff9ab8", i % 3 ? 1 : 2);
    }
  }
  if (t > 1900) {
    for (let i = 0; i < 40; i++) {
      const a = (((t - 1900) / 1200 + rnd(i, 4)) % 1);
      rect(g, ["#fff", "#f0d060", "#ff9ab8", "#9ae8ff"][i % 4]!, 40 + rnd(i, 5) * 80, a * 80, 1, 2);
    }
  }
}

// ---------------------------------------------------------------- FUCK (door, shaking, hearts and crumbs; that's all we show)

function drawFuck(g: CanvasRenderingContext2D, t: number, s: HTMLCanvasElement) {
  bands(g, ["#3a1a3a", "#4a1a44", "#5a1a50", "#6a2058"], 0, 72);
  // wallpaper dots
  for (let i = 0; i < 40; i++) rect(g, "#7a2a68", (i % 10) * 16 + 4, ((i / 10) | 0) * 18 + 6, 2, 2);
  rect(g, "#2a1020", 0, 72, W, 28);
  rect(g, "#4a2030", 0, 72, W, 3);
  // room-number door in the middle
  const shake = t > 1500 ? (Math.floor(t / 55) % 2 ? 1 : -1) * 2 * clamp(1 - span(t, 3000, 3800) * 0.5) : 0;
  const open = t < 1100 ? ease(span(t, 700, 1100)) : t < 1450 ? 1 : 1 - ease(span(t, 1450, 1560));
  const dx = 64 + shake;
  rect(g, "#1a0a14", dx - 3, 12, 38, 64); // frame
  if (open > 0.05) rect(g, "#ffd870", dx, 15, 32, 61); // warm light inside
  // the door leaf narrows as it opens
  const leaf = 32 * (1 - open * 0.85);
  rect(g, "#a0522d", dx, 15, leaf, 61);
  rect(g, "#8a4222", dx + 3, 20, Math.max(0, leaf - 6), 22);
  rect(g, "#8a4222", dx + 3, 46, Math.max(0, leaf - 6), 26);
  rect(g, "#f0d060", dx + Math.max(2, leaf - 6), 46, 3, 3);
  rect(g, "#f0d060", dx + 12, 6, 8, 5); // number plate
  rect(g, "#1a0a14", dx + 14, 7, 4, 3);
  // cookie walks to the door and slips in
  if (t < 1100) {
    const walk = ease(span(t, 0, 950));
    const x = -16 + walk * 80;
    const hop = Math.abs(Math.sin(t / 90)) * 4;
    shadow(g, x, 92, 24);
    cookie(g, s, x, 92 - hop, 1, 1, 1 - span(t, 900, 1100));
  }
  // DO NOT DISTURB sign on the knob
  if (t > 1560) {
    const sway = Math.sin(t / 100) * 1.5 * clamp(1 - span(t, 3000, 3800));
    rect(g, "#e03a4a", dx + 22 + sway, 44, 10, 14);
    rect(g, "#fff", dx + 24 + sway, 47, 6, 2);
    rect(g, "#fff", dx + 24 + sway, 51, 6, 2);
  }
  // hearts and crumbs fly out from behind the door
  if (t > 1560) {
    for (let i = 0; i < 26; i++) {
      const born = 1650 + i * 75;
      const a = (t - born) / 1300;
      if (a < 0 || a > 1) continue;
      const side = i % 2 ? 1 : -1;
      const x0 = dx + 16;
      const x = x0 + side * (6 + a * (30 + rnd(i) * 40));
      const y = 50 - Math.sin(a * Math.PI) * (20 + rnd(i, 2) * 25) + a * a * 40;
      if (i % 3 === 0) crumb(g, x, y, 2);
      else heart(g, x, y, ["#ff4f7a", "#ff9ab8", "#fff"][i % 3]!, i % 4 === 0 ? 2 : 1);
    }
    // wobbling "zzz-ish" sparkles
    for (let i = 0; i < 6; i++) if (((t / 120 + i) | 0) % 2) rect(g, "#fff", dx - 8 + i * 9, 10 + (i % 2) * 4, 2, 2);
  }
}

// ---------------------------------------------------------------- KILL

function drawKill(g: CanvasRenderingContext2D, t: number, s: HTMLCanvasElement) {
  const hit = 1100;
  const shake = t > hit && t < hit + 320 ? (Math.floor(t / 40) % 2 ? 3 : -3) : 0;
  g.save();
  g.translate(shake, shake ? -1 : 0);
  bands(g, ["#2a0a10", "#3a0a14", "#4a0a18", "#5a0e1c"], 0, 66);
  // spooky moon
  rect(g, "#f4e8c0", 130, 10, 12, 12);
  rect(g, "#f4e8c0", 128, 12, 16, 8);
  rect(g, "#d8c898", 134, 14, 3, 3);
  rect(g, "#d8c898", 139, 18, 2, 2);
  stars(g, t, "#ffb0b0");
  rect(g, "#1a1a1a", 0, 66, W, 34);
  rect(g, "#2a2a2a", 0, 66, W, 3);
  // table / cutting board
  rect(g, "#a0522d", 40, 82, 80, 6);
  rect(g, "#6a3418", 44, 88, 6, 12);
  rect(g, "#6a3418", 110, 88, 6, 12);

  const x = 80;
  if (t < hit) {
    const wob = Math.sin(t / 70) * (t > 500 ? 1 : 0);
    cookie(g, s, x + wob, 82); // the cookie senses something
    // sweat drop
    if (t > 500) rect(g, "#6ac0f0", x + 14, 52 + ((t / 90) | 0) % 4 * 2, 2, 3);
  } else if (t < hit + 120) {
    cookie(g, s, x, 82, 1.25, 0.25); // squashed flat
  }
  // rolling pin falls from the top
  const fall = ease(span(t, 450, hit));
  const lift = t > hit + 700 ? ease(span(t, hit + 700, hit + 1200)) : 0;
  const py = -20 + fall * 50 - lift * 70;
  if (t < hit + 1250) {
    g.globalAlpha = 0.35 * fall * (1 - lift);
    rect(g, "#000", x - 22, 84, 44, 3); // shadow grows as it falls
    g.globalAlpha = 1;
    rect(g, "#e0b878", x - 24, py, 48, 10);
    rect(g, "#c89858", x - 24, py + 6, 48, 4);
    rect(g, "#8a5a28", x - 33, py + 3, 9, 4);
    rect(g, "#8a5a28", x + 24, py + 3, 9, 4);
  }
  // crumbs burst
  if (t > hit) {
    for (let i = 0; i < 26; i++) {
      const a = (t - hit) / 1100;
      if (a > 1) break;
      const ang = rnd(i) * Math.PI;
      const sp = 14 + rnd(i, 1) * 34;
      crumb(g, x + Math.cos(ang) * sp * a * 1.6, 80 - Math.sin(ang) * sp * a + a * a * 36, 1 + (i % 2));
    }
    // leftover pile
    if (t > hit + 300) for (let i = 0; i < 14; i++) crumb(g, x - 12 + rnd(i, 7) * 24, 80 + rnd(i, 8) * 2, 2);
  }
  // K.O. flash
  if (t > hit && t < hit + 90) {
    g.globalAlpha = 0.7;
    rect(g, "#fff", 0, 0, W, H);
    g.globalAlpha = 1;
  }
  // cookie's ghost with a halo drifts up
  if (t > hit + 450) {
    const a = span(t, hit + 450, SCENE_MS);
    const gy = 76 - a * 52;
    g.globalAlpha = 0.65;
    cookie(g, s, x + Math.sin(a * 9) * 4, gy, 0.6, 0.6);
    g.globalAlpha = 1;
    rect(g, "#f0d060", x - 5 + Math.sin(a * 9) * 4, gy - 28, 10, 2);
    rect(g, "#f0d060", x - 6 + Math.sin(a * 9) * 4, gy - 27, 1, 1);
    rect(g, "#f0d060", x + 5 + Math.sin(a * 9) * 4, gy - 27, 1, 1);
  }
  g.restore();
}

export const SCENES: Record<Verdict, (g: CanvasRenderingContext2D, t: number, s: HTMLCanvasElement) => void> = {
  fuck: drawFuck,
  marry: drawMarry,
  kill: drawKill,
};

/** The caption under each cartoon, by time. */
export function caption(v: Verdict, t: number, name: string): string {
  if (v === "marry") return t < 1500 ? `${name} walks down the aisle…` : t < 2000 ? "The ring!" : "I DO! Milk is thrilled.";
  if (v === "fuck") return t < 1100 ? `${name} knocks on a door…` : t < 1560 ? "…and slips inside." : t < 3000 ? "(the door is shaking)" : "Do Not Disturb. Everyone is smiling.";
  return t < 1100 ? `${name} senses something above…` : t < 1500 ? "K.O.!" : "Rest in crumbs.";
}
