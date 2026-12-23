import { useEffect, useRef } from "react";

// Reindeer can fly. Once the header (and its little reindeer game) scrolls out of view, a cookie
// pops up somewhere on the page and a flying reindeer swoops after it. Each time it catches one,
// the cookie vanishes in crumbs and a new one pops up somewhere else.
// It flies in front of the cards on a fixed layer that ignores taps (pointer-events: none),
// so every button underneath still works.
// Point at the reindeer (or tap near it) and it spooks and flies off. Touch the cookie with the
// mouse and it bounces off the way it was hit (swipe down, it goes down), with a little squash.
// Decorative only.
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
    const CS = 8 * PX; // cookie size
    const cookie = { x: 0, y: 0, vx: 0, vy: 0, drift: 0, t: 0, on: false, respawn: 0.5, pop: 0, squash: 0, cool: 0 };
    const deer = { x: -DW, y: 0, vx: 0, vy: 0, phase: "waiting" as Phase, timer: 1.5, step: 0 };
    const crumbs: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
    const pointer = { x: -999, y: -999, vx: 0, vy: 0, t: 0 };

    // A new cookie pops up somewhere on screen (with a little sparkle) and drifts lazily.
    const popCookie = () => {
      cookie.x = W * (0.08 + Math.random() * 0.84) - CS / 2;
      cookie.y = H * (0.18 + Math.random() * 0.68) - CS / 2;
      cookie.vx = cookie.drift = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 10);
      cookie.vy = 0;
      cookie.t = Math.random() * 10;
      cookie.on = true;
      cookie.pop = 0.45;
    };
    const enter = () => {
      // Swoop in from the side farther from the pointer.
      const fromLeft = pointer.x > W / 2 || (pointer.x < 0 && Math.random() < 0.5);
      deer.x = fromLeft ? -DW - 40 : W + 40;
      deer.y = H * (0.15 + Math.random() * 0.5);
      deer.vx = fromLeft ? 60 : -60;
      deer.vy = 0;
      deer.phase = "chase";
    };

    const update = (dt: number) => {
      deer.step += dt * 8;
      if (cookie.on) {
        cookie.t += dt;
        cookie.pop = Math.max(0, cookie.pop - dt);
        cookie.squash = Math.max(0, cookie.squash - dt);
        cookie.cool = Math.max(0, cookie.cool - dt);
        // Boing: the pointer touched the cookie, so it hops up and away from it.
        const hx = cookie.x + CS / 2 - pointer.x;
        const hy = cookie.y + CS / 2 - pointer.y;
        if (cookie.cool === 0 && Math.abs(hx) < CS / 2 + 6 && Math.abs(hy) < CS / 2 + 6) {
          // It flies off the way it was hit: along the mouse's swipe when it's moving, otherwise
          // straight away from the pointer. A downward swipe sends it down, an upward one up.
          const pv = Math.hypot(pointer.vx, pointer.vy);
          let dx = pv > 60 ? pointer.vx / pv : hx;
          let dy = pv > 60 ? pointer.vy / pv : hy;
          const len = Math.hypot(dx, dy) || 1;
          dx /= len;
          dy /= len;
          const speed = 240 + Math.min(pv, 900) * 0.25;
          cookie.vx = dx * speed;
          cookie.vy = dy * speed;
          cookie.squash = 0.3;
          cookie.cool = 0.35;
        }
        cookie.vy *= 1 - Math.min(1, 2.2 * dt); // slows to a float again
        cookie.vx += (cookie.drift - cookie.vx) * Math.min(1, 1.5 * dt); // eases back to a lazy drift
        cookie.x += cookie.vx * dt;
        cookie.y += cookie.vy * dt + Math.sin(cookie.t * 1.3) * 14 * dt;
        // Bounce off the top and bottom of the screen instead of leaving it.
        if (cookie.y < 0) {
          cookie.y = 0;
          cookie.vy = Math.abs(cookie.vy) * 0.6;
        } else if (cookie.y > H - CS) {
          cookie.y = H - CS;
          cookie.vy = -Math.abs(cookie.vy) * 0.6;
        }
        if (cookie.x < -CS || cookie.x > W) popCookie();
      } else {
        cookie.respawn -= dt;
        if (cookie.respawn <= 0) popCookie();
      }
      deer.timer -= dt;
      const cx = deer.x + DW / 2;
      const cy = deer.y + DH / 2;
      const near = Math.hypot(pointer.x - cx, pointer.y - cy) < 90;
      switch (deer.phase) {
        case "waiting":
          if (deer.timer <= 0) enter();
          break;
        case "chase": {
          if (near) {
            deer.phase = "spooked";
            deer.timer = 0.5;
            break;
          }
          // Steer toward the cookie (or just glide while the next one is about to pop).
          if (cookie.on) {
            const tx = cookie.x + CS / 2 - DW / 2;
            const ty = cookie.y + CS / 2 - DH / 2;
            deer.vx += (tx - deer.x) * 1.4 * dt;
            deer.vy += (ty - deer.y) * 1.4 * dt;
            if (Math.hypot(tx - deer.x, ty - deer.y) < 12) {
              for (let i = 0; i < 10; i++)
                crumbs.push({ x: cookie.x + CS / 2, y: cookie.y + CS / 2, vx: (Math.random() - 0.5) * 80, vy: -40 - Math.random() * 50, life: 1.2 });
              cookie.on = false; // nom: gone, and a new one pops up somewhere else shortly
              cookie.respawn = 1 + Math.random();
              deer.phase = "chomp";
              deer.timer = 0.5;
            }
          } else {
            deer.vx *= 1 - 0.8 * dt;
            deer.vy *= 1 - 0.8 * dt;
          }
          const sp = Math.hypot(deer.vx, deer.vy);
          const max = 110;
          if (sp > max) {
            deer.vx *= max / sp;
            deer.vy *= max / sp;
          }
          deer.x += deer.vx * dt;
          deer.y += (deer.vy + Math.sin(deer.step) * 12) * dt;
          deer.x = Math.min(Math.max(deer.x, -DW), W);
          deer.y = Math.min(Math.max(deer.y, 0), H - DH);
          break;
        }
        case "chomp":
          deer.vx *= 1 - 2 * dt;
          deer.vy *= 1 - 2 * dt;
          deer.x += deer.vx * dt;
          deer.y += deer.vy * dt;
          if (deer.timer <= 0) deer.phase = "chase";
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
            deer.timer = 5 + Math.random() * 5;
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
      if (cookie.on) {
        if (cookie.squash > 0) {
          // Squash and stretch for the bounce: wide and flat first, then tall as it springs up.
          const k = cookie.squash / 0.3;
          const sx = k > 0.6 ? 1.25 : 0.85;
          const sy = k > 0.6 ? 0.75 : 1.2;
          ctx.save();
          ctx.translate(cookie.x + CS / 2, cookie.y + CS);
          ctx.scale(sx, sy);
          draw(ctx, COOKIE, -CS / 2, -CS, false);
          ctx.restore();
        } else draw(ctx, COOKIE, cookie.x, cookie.y, false);
        if (cookie.pop > 0) {
          // Pop! A ring of sparkles that spreads out as the cookie appears.
          ctx.fillStyle = PALETTE.y!;
          const r = (0.45 - cookie.pop) * 90 + 10;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            ctx.fillRect(Math.round(cookie.x + CS / 2 + Math.cos(a) * r), Math.round(cookie.y + CS / 2 + Math.sin(a) * r), PX, PX);
          }
        }
      }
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
    // Only once the header (with its own reindeer game) has scrolled out of view.
    let below = false;
    const start = () => {
      if (raf || document.hidden || !below) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const band = document.querySelector(".band");
    const io = new IntersectionObserver(([e]) => {
      below = !e?.isIntersecting;
      canvas.classList.toggle("on", below);
      if (below) {
        if (deer.phase === "waiting") deer.timer = Math.min(deer.timer, 1.2);
        start();
      } else {
        stop();
        ctx.clearRect(0, 0, W, H);
      }
    });
    if (band) io.observe(band);
    else {
      below = true;
      canvas.classList.add("on");
    }
    const onVis = () => (document.hidden ? stop() : start());
    const onMove = (e: PointerEvent) => {
      // Track the swipe's velocity (smoothed) so a hit can send the cookie the same way.
      const now = performance.now();
      const dts = Math.max(0.008, (now - pointer.t) / 1000);
      if (pointer.x > -999 && now - pointer.t < 120) {
        pointer.vx = pointer.vx * 0.5 + ((e.clientX - pointer.x) / dts) * 0.5;
        pointer.vy = pointer.vy * 0.5 + ((e.clientY - pointer.y) / dts) * 0.5;
      } else pointer.vx = pointer.vy = 0;
      pointer.t = now;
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
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return <canvas ref={ref} className="sky-chase no-print" aria-hidden="true" />;
}
