import { useEffect, useRef } from "react";

// Reindeer can fly. Every so often a cookie drifts across the page and a flying reindeer swoops
// in after it. It all happens on a fixed layer *behind* the page (z-index -1), so cards, the
// ballot and every button sit on top: the chase only shows in the gaps, and ducks behind cards.
// Point at the reindeer (or tap near it) and it spooks and flies off. Decorative only.
// Skipped entirely with reduced motion, and paused when the tab is hidden.

const PX = 4;
const PALETTE: Record<string, string> = {
  b: "#7a4a2a",
  d: "#4e2c16",
  t: "#d9b98c",
  k: "#141414",
  r: "#d6283e",
  c: "#d99a4e",
  e: "#b06d2a",
  h: "#3b2010",
  y: "#ffd34d",
  s: "#ffffff",
};

// Flying: legs stretched out front and back, two frames.
const FLY_TOP = [
  "..t...t.........",
  "..t.t.t.t.......",
  "...ttt.tt.......",
  "....tt.t........",
  ".....bbb........",
  "....bbkbb.......",
  "....bbbbbr......",
  "....bbbbrr......",
  ".bbbbbbb........",
  "bbbbbbbbb.......",
  "bbtttbbbb.......",
  ".bttttbb........",
];
const FLY_A = ["dd.....dd.......", "k.......dk......"];
const FLY_B = [".dd...dd........", ".k.....k........"];
const FRAMES = [[...FLY_TOP, ...FLY_A], [...FLY_TOP, ...FLY_B]];
const COOKIE = ["..eeee..", ".ecchce.", "echcccce", "eccchcce", "ecchccce", "ecccchce", ".ehccce.", "..eeee.."];
const BANG = ["y", "y", "y", ".", "y"];

function draw(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, flip: boolean) {
  const w = rows[0]!.length;
  for (let r = 0; r < rows.length; r++) {
    for (let i = 0; i < w; i++) {
      const color = PALETTE[rows[r]![flip ? w - 1 - i : i]!];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + i * PX), Math.round(y + r * PX), PX, PX);
    }
  }
}

type Phase = "waiting" | "chase" | "spooked" | "leave" | "chomp";

export function SkyChase() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let W = 0;
    let H = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    resize();

    const DW = 16 * PX; // reindeer size in CSS px
    const DH = 14 * PX;
    const cookie = { x: 0, y: 0, vx: 0, vy: 0, t: 0, on: false };
    const deer = { x: -DW, y: 0, vx: 0, vy: 0, phase: "waiting" as Phase, timer: 4 + Math.random() * 6, step: 0 };
    const crumbs: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
    const pointer = { x: -999, y: -999 };

    const launchCookie = () => {
      const fromLeft = Math.random() < 0.5;
      cookie.x = fromLeft ? -40 : W + 40;
      cookie.y = H * (0.25 + Math.random() * 0.5);
      cookie.vx = (fromLeft ? 1 : -1) * (28 + Math.random() * 18);
      cookie.vy = 0;
      cookie.on = true;
      cookie.t = Math.random() * 10;
    };
    const startChase = () => {
      launchCookie();
      const fromLeft = cookie.vx > 0; // swoop in behind the cookie
      deer.x = fromLeft ? -DW - 80 : W + 80;
      deer.y = cookie.y - 40 - Math.random() * 80;
      deer.phase = "chase";
    };

    const update = (dt: number) => {
      deer.step += dt * 8;
      if (cookie.on) {
        cookie.t += dt;
        cookie.x += cookie.vx * dt;
        cookie.y += Math.sin(cookie.t * 1.3) * 18 * dt;
        if (cookie.x < -80 || cookie.x > W + 80) cookie.on = false;
      }
      deer.timer -= dt;
      const cx = deer.x + DW / 2;
      const cy = deer.y + DH / 2;
      const near = Math.hypot(pointer.x - cx, pointer.y - cy) < 90;
      switch (deer.phase) {
        case "waiting":
          if (deer.timer <= 0) startChase();
          break;
        case "chase": {
          if (near) {
            deer.phase = "spooked";
            deer.timer = 0.5;
            break;
          }
          if (!cookie.on) {
            deer.phase = "leave";
            break;
          }
          // Steer toward the cookie with a little lag, bobbing like a gallop.
          const tx = cookie.x + 16 - DW / 2 - Math.sign(cookie.vx) * 6;
          const ty = cookie.y + 16 - DH / 2;
          deer.vx += (tx - deer.x) * 1.2 * dt;
          deer.vy += (ty - deer.y) * 1.2 * dt;
          const sp = Math.hypot(deer.vx, deer.vy);
          const max = 95;
          if (sp > max) {
            deer.vx *= max / sp;
            deer.vy *= max / sp;
          }
          deer.x += deer.vx * dt;
          deer.y += (deer.vy + Math.sin(deer.step) * 12) * dt;
          if (Math.hypot(tx - deer.x, ty - deer.y) < 10) {
            deer.phase = "chomp";
            deer.timer = 0.6;
          }
          break;
        }
        case "chomp":
          if (deer.timer <= 0) {
            for (let i = 0; i < 8; i++)
              crumbs.push({ x: cookie.x + 16, y: cookie.y + 16, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 40, life: 1.2 });
            cookie.on = false;
            deer.phase = "leave";
          }
          break;
        case "spooked":
          if (deer.timer <= 0) {
            deer.phase = "leave";
            const away = cx < pointer.x ? -1 : 1;
            deer.vx = away * 260;
            deer.vy = -120;
          }
          break;
        case "leave":
          if (Math.abs(deer.vx) < 120) deer.vx = (deer.vx >= 0 ? 1 : -1) * 160;
          deer.vy = Math.max(deer.vy - 40 * dt, -160);
          deer.x += deer.vx * dt;
          deer.y += deer.vy * dt;
          if (deer.x < -DW - 60 || deer.x > W + 60 || deer.y < -DH - 60) {
            deer.phase = "waiting";
            deer.vx = deer.vy = 0;
            deer.timer = 12 + Math.random() * 18;
          }
          break;
      }
      for (const c of crumbs) {
        c.vy += 120 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.life -= dt;
      }
      while (crumbs.length && crumbs[0]!.life <= 0) crumbs.shift();
    };

    const render = () => {
      ctx.clearRect(0, 0, W, H);
      if (cookie.on) draw(ctx, COOKIE, cookie.x, cookie.y, false);
      ctx.fillStyle = PALETTE.c!;
      for (const c of crumbs) ctx.fillRect(Math.round(c.x), Math.round(c.y), PX, PX);
      if (deer.phase !== "waiting") {
        const facingRight = deer.phase === "spooked" ? pointer.x > deer.x : deer.vx >= 0;
        draw(ctx, FRAMES[Math.floor(deer.step) % 2]!, deer.x, deer.y, !facingRight);
        if (deer.phase === "spooked") draw(ctx, BANG, deer.x + 8 * PX, deer.y - 7 * PX, false);
      }
    };

    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      update(dt);
      render();
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (raf || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVis = () => (document.hidden ? stop() : start());
    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };
    const onDown = (e: PointerEvent) => {
      onMove(e);
      if (e.pointerType !== "mouse")
        setTimeout(() => {
          pointer.x = pointer.y = -999;
        }, 400);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    start();
    return () => {
      stop();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return <canvas ref={ref} className="sky-chase no-print" aria-hidden="true" />;
}
