import { useEffect, useRef } from "react";

// A little 8-bit game of hide and seek along the bottom of the green header.
// A cookie floats around; a reindeer sneaks after it and tries to eat it without being seen.
// "Seen" means your pointer comes near the reindeer, or you tap close to it: it freezes, shows "!",
// and dashes off the edge to hide, then creeps back in a few seconds later.
// Trees and a snowman stand along the snow line: a spotted reindeer ducks behind the nearest one.
// It lives inside the header band, so it never covers a cookie card or the ballot.
// Decorative only: aria-hidden, no focus stop. Reduced motion draws one still frame.

const PX = 3; // one sprite pixel = 3 CSS pixels
const H = 22; // strip height in sprite pixels (66 CSS px)

// Sprites as strings. Each character is one pixel; "." is transparent.
const PALETTE: Record<string, string> = {
  b: "#7a4a2a", // body brown
  d: "#4e2c16", // dark brown (legs, outline)
  t: "#d9b98c", // tan (belly, antlers)
  k: "#141414", // eye / hoof
  r: "#d6283e", // red nose
  w: "#ffffff", // highlight
  c: "#d99a4e", // cookie dough
  e: "#b06d2a", // cookie edge
  h: "#3b2010", // chocolate chip
  y: "#ffd34d", // "!" yellow
  g: "#2f7d3a", // pine green
  G: "#1d5a28", // pine shadow
  n: "#5a3a1e", // trunk
  s: "#f4f7f4", // snow
  S: "#c9d6cf", // snow shadow
  o: "#f08a24", // carrot
  f: "#c8102e", // scarf red
};

// Facing right. Two walk frames that differ in the legs.
const DEER_TOP = [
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
const DEER_LEGS_A = ["..d...d..d......", "..d...d..d......", ".kk...kk.kk....."];
const DEER_LEGS_B = ["...d.d....d.....", "..d...d..d......", ".kk..kk...kk...."];
const DEER_FRAMES = [[...DEER_TOP, ...DEER_LEGS_A], [...DEER_TOP, ...DEER_LEGS_B]];

const COOKIE = [
  "..eeee..",
  ".ecchce.",
  "echcccce",
  "eccchcce",
  "ecchccce",
  "ecccchce",
  ".ehccce.",
  "..eeee..",
];
const BANG = ["y", "y", "y", ".", "y"];

// Scenery the reindeer can duck behind. Drawn in front of it.
const TREE = [
  ".....s.....",
  "....sgs....",
  "....ggg....",
  "...gsggg...",
  "..ggggGgg..",
  "....ggg....",
  "...sgggg...",
  "..gggsggG..",
  ".gggggggGg.",
  "...ggggg...",
  "..gsgggggG.",
  ".gggggsgggG",
  "gggGgggggGG",
  ".....n.....",
  ".....n.....",
  "....nnn....",
];
const SMALL_TREE = [
  "....s....",
  "...sgs...",
  "...ggg...",
  "..gsggG..",
  ".gggggGg.",
  "...ggg...",
  "..gsgggG.",
  ".ggggsggG",
  "gggGggggG",
  "....n....",
  "...nnn...",
];
const SNOWMAN = [
  "...kkk....",
  "...kkk....",
  "..kkkkk...",
  "..sssss...",
  ".sskssks..",
  ".ssssoooo.",
  ".sssssss..",
  "..fffff...",
  ".sssfsss..",
  "sssskssss.",
  "sssssssSS.",
  "sssskssSS.",
  "ssssssSSS.",
  ".sssssSS..",
];
// Where each piece stands, as a fraction of the strip width (left edge of the sprite).
const SCENERY: { rows: string[]; at: number }[] = [
  { rows: TREE, at: 0.12 },
  { rows: SMALL_TREE, at: 0.2 },
  { rows: SNOWMAN, at: 0.46 },
  { rows: TREE, at: 0.74 },
  { rows: SMALL_TREE, at: 0.88 },
];

type Phase = "sneak" | "look" | "spotted" | "flee" | "hidden" | "chomp" | "cover";

function drawSprite(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, flip: boolean) {
  const w = rows[0]!.length;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let i = 0; i < w; i++) {
      const color = PALETTE[row[flip ? w - 1 - i : i]!];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + i) * PX, Math.round(y + r) * PX, PX, PX);
    }
  }
}

export function ReindeerChase() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0; // strip width in sprite pixels
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth;
      W = Math.floor(cssW / PX);
      canvas.width = cssW * dpr;
      canvas.height = H * PX * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    resize();

    const groundY = H - 2; // snow line
    const deerH = DEER_FRAMES[0]!.length;
    const deer = { x: -20, dir: 1, phase: "hidden" as Phase, timer: 1.5, step: 0, coverX: null as number | null };
    // Center x of each piece of scenery, in sprite pixels (recomputed as the strip resizes).
    // The snowman wanders: it shuffles toward a random spot, but only while the reindeer isn't
    // looking its way. The moment the reindeer faces it, it freezes. (Statues game rules.)
    const snow = { x: Math.round(0.46 * W), target: Math.round(0.46 * W), wait: 2, hop: 0 };
    // Easter egg: click the snowman 10 times and he melts into a puddle, then builds himself back.
    // melt: 0 = standing; 0..1 melting; 1..2 a puddle; 2..3 rebuilding.
    const melt = { t: 0, clicks: [] as number[] };
    const sceneX = (p: (typeof SCENERY)[number]) => (p.rows === SNOWMAN ? Math.round(snow.x) : Math.round(p.at * W));
    const facingRight = () => (deer.phase === "look" ? deer.dir === -1 : deer.dir === 1);
    const deerWatching = (x: number) => {
      if (deer.phase === "hidden" || deer.phase === "cover") return false;
      const mid = x + SNOWMAN[0]!.length / 2;
      return facingRight() ? mid > deerCenter() : mid < deerCenter();
    };
    const covers = () => SCENERY.map((p) => sceneX(p) + p.rows[0]!.length / 2);
    const cookie = { x: W * 0.6, baseY: 6, t: Math.random() * 10, vx: 6 };
    const crumbs: { x: number; y: number; vy: number; life: number }[] = [];
    const pointer = { x: -999, y: -999 }; // in sprite pixels, relative to the canvas

    const deerCenter = () => deer.x + 8;
    const cookieY = () => cookie.baseY + Math.sin(cookie.t * 1.6) * 3;

    const spot = () => {
      if (deer.phase === "sneak" || deer.phase === "look" || deer.phase === "chomp") {
        deer.phase = "spotted";
        deer.timer = 0.6;
      }
    };

    const update = (dt: number) => {
      // The cookie drifts back and forth and bobs, turning around near the edges.
      cookie.t += dt;
      cookie.x += cookie.vx * dt;
      if (cookie.x < 6 || cookie.x > W - 14) cookie.vx *= -1;
      cookie.x = Math.min(Math.max(cookie.x, 6), W - 14);

      // Seen by a nearby pointer?
      if (deer.phase !== "cover" && Math.abs(pointer.x - deerCenter()) < 22 && pointer.y > -10 && pointer.y < H + 10) spot();

      if (melt.t > 0) {
        melt.t += dt / (melt.t < 1 ? 2.2 : melt.t < 2 ? 3 : 1.6);
        if (melt.t >= 3) melt.t = 0;
      }
      // Snowman: creep while unwatched, freeze while watched (and stay put while melted).
      if (melt.t > 0 || deerWatching(snow.x)) {
        snow.hop = 0;
      } else if (Math.abs(snow.target - snow.x) < 0.5) {
        snow.wait -= dt;
        if (snow.wait <= 0) {
          snow.target = 4 + Math.random() * Math.max(1, W - 18);
          snow.wait = 1 + Math.random() * 3;
        }
      } else {
        snow.x += Math.sign(snow.target - snow.x) * Math.min(Math.abs(snow.target - snow.x), 7 * dt);
        snow.hop += dt * 8;
      }

      deer.timer -= dt;
      const target = cookie.x + 4 - 8;
      switch (deer.phase) {
        case "hidden":
          if (deer.timer <= 0) {
            // Come back in from whichever edge is farther from the cookie.
            deer.dir = cookie.x > W / 2 ? 1 : -1;
            deer.x = deer.dir === 1 ? -18 : W + 2;
            deer.phase = "sneak";
            deer.timer = 1 + Math.random() * 2;
          }
          break;
        case "sneak": {
          deer.dir = target > deer.x ? 1 : -1;
          deer.x += deer.dir * 9 * dt;
          deer.step += dt * 6;
          if (Math.abs(target - deer.x) < 2 && cookieY() > 2) {
            deer.phase = "chomp";
            deer.timer = 0.9;
          } else if (deer.timer <= 0) {
            deer.phase = "look"; // stop and glance around, very sneaky
            deer.timer = 0.7 + Math.random() * 0.8;
          }
          break;
        }
        case "look":
          if (deer.timer <= 0) {
            deer.phase = "sneak";
            deer.timer = 1.2 + Math.random() * 2;
          }
          break;
        case "chomp":
          if (deer.timer <= 0) {
            for (let i = 0; i < 6; i++) crumbs.push({ x: cookie.x + 4, y: cookieY() + 4, vy: -6 - Math.random() * 6, life: 1 });
            // Nom. A fresh cookie appears somewhere else.
            cookie.x = deer.x > W / 2 ? 8 + Math.random() * (W / 3) : W - 14 - Math.random() * (W / 3);
            deer.phase = "look";
            deer.timer = 1;
          }
          break;
        case "spotted":
          if (deer.timer <= 0) {
            // Dash behind the nearest tree or snowman if one is close, otherwise off the nearest edge.
            const cx = deerCenter();
            const near = covers()
              .map((c) => ({ c, d: Math.abs(c - cx) }))
              .filter((o) => o.d < 40 && Math.abs(o.c - pointer.x) > 10)
              .sort((a, b) => a.d - b.d)[0];
            deer.coverX = near ? near.c - 8 : null;
            deer.phase = "flee";
            deer.dir = near ? (near.c > cx ? 1 : -1) : cx < W / 2 ? -1 : 1;
          }
          break;
        case "flee":
          deer.x += deer.dir * 60 * dt;
          deer.step += dt * 14;
          if (deer.coverX !== null && (deer.dir === 1 ? deer.x >= deer.coverX : deer.x <= deer.coverX)) {
            deer.x = deer.coverX;
            deer.phase = "cover"; // tucked behind the scenery, just the antler tips showing
            deer.timer = 2.5 + Math.random() * 3;
          } else if (deer.x < -20 || deer.x > W + 4) {
            deer.phase = "hidden";
            deer.timer = 3 + Math.random() * 3;
          }
          break;
        case "cover":
          // Still being watched? Stay put a bit longer.
          if (Math.abs(pointer.x - deerCenter()) < 22 && pointer.y > -10 && pointer.y < H + 10) deer.timer = Math.max(deer.timer, 1);
          if (deer.timer <= 0) {
            deer.phase = "sneak";
            deer.timer = 1 + Math.random() * 2;
          }
          break;
      }
      for (const c of crumbs) {
        c.vy += 30 * dt;
        c.y += c.vy * dt;
        c.x += (Math.random() - 0.5) * 0.6;
        c.life -= dt;
      }
      while (crumbs.length && crumbs[0]!.life <= 0) crumbs.shift();
    };

    // Melting: he sinks into the snow line from the top down while a puddle spreads.
    // Rebuilding: the puddle shrinks and he rises back up.
    const drawMelt = (x: number) => {
      const t = melt.t;
      const left = t < 1 ? 1 - t : t < 2 ? 0 : t - 2; // how much of him is standing
      const puddle = t < 1 ? t : t < 2 ? 1 : 3 - t;
      if (puddle > 0) {
        const w = Math.round(6 + puddle * 10);
        ctx.fillStyle = "rgba(120, 190, 255, 0.9)";
        ctx.fillRect(Math.round(x + 5 - w / 2) * PX, groundY * PX, w * PX, PX);
        ctx.fillRect(Math.round(x + 7 - w / 2) * PX, (groundY - 1) * PX, Math.max(1, w - 4) * PX, PX);
        ctx.fillStyle = "rgba(220, 240, 255, 0.9)";
        ctx.fillRect(Math.round(x + 5 - w / 4) * PX, groundY * PX, Math.max(1, Math.round(w / 3)) * PX, PX);
        if (t >= 1 && t < 2) {
          // What's left: the hat and the carrot, floating in the puddle.
          drawSprite(ctx, SNOWMAN.slice(0, 3), x + 2, groundY - 2, false);
          ctx.fillStyle = "#f08a24";
          ctx.fillRect(Math.round(x - 3) * PX, groundY * PX, 3 * PX, PX);
        }
      }
      const rowsLeft = Math.round(SNOWMAN.length * left);
      if (rowsLeft > 0) {
        // Keep the hat on top; lose the body from the middle so he slumps.
        const body = SNOWMAN.slice(SNOWMAN.length - rowsLeft);
        const rows = rowsLeft > 3 ? [...SNOWMAN.slice(0, 3), ...body.slice(3)] : body;
        const wobble = t < 1 ? Math.round(Math.sin(t * 30) * 0.6) : 0;
        drawSprite(ctx, rows, x + wobble, groundY - rows.length + 1, false);
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, W * PX + PX, H * PX);
      // Snow bank along the bottom.
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillRect(0, groundY * PX, W * PX + PX, 2 * PX);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      for (let i = 0; i < W; i += 7) ctx.fillRect(i * PX, (groundY - 1) * PX, 3 * PX, PX);

      if (deer.phase !== "hidden") {
        const moving = deer.phase === "sneak" || deer.phase === "flee";
        const frame = DEER_FRAMES[moving ? Math.floor(deer.step) % 2 : 0]!;
        // Looking around = facing away from where it was going.
        const y = groundY - deerH + (deer.phase === "chomp" ? 1 : 0);
        drawSprite(ctx, frame, deer.x, y, !facingRight());
      }
      // Scenery in front of the reindeer, so it can hide behind it.
      for (const p of SCENERY) {
        if (p.rows === SNOWMAN && melt.t > 0) {
          drawMelt(sceneX(p));
          continue;
        }
        const hop = p.rows === SNOWMAN && Math.sin(snow.hop) > 0.6 ? 1 : 0; // little shuffle bounce
        drawSprite(ctx, p.rows, sceneX(p), groundY - p.rows.length + 1 - hop, false);
      }
      drawSprite(ctx, COOKIE, cookie.x, cookieY(), false);
      ctx.fillStyle = PALETTE.c!;
      for (const c of crumbs) ctx.fillRect(Math.round(c.x) * PX, Math.round(c.y) * PX, PX, PX);
      if (deer.phase === "spotted") drawSprite(ctx, BANG, deer.x + 8, groundY - deerH - 7, false);
    };

    if (reduced) {
      deer.phase = "look";
      deer.x = Math.max(4, cookie.x - 30);
      deer.dir = 1;
      draw();
      return;
    }

    let raf = 0;
    let last = performance.now();
    let visible = true;
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      update(dt);
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (raf || !visible || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    // Only animate while the strip is on screen and the tab is visible.
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);

    // Pointer and taps anywhere on the page count as "looking", measured against the strip.
    const toLocal = (clientX: number, clientY: number) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = (clientX - r.left) / PX;
      pointer.y = (clientY - r.top) / PX;
    };
    const onMove = (e: PointerEvent) => toLocal(e.clientX, e.clientY);
    const onLeave = () => {
      pointer.x = -999;
      pointer.y = -999;
    };
    const onDown = (e: PointerEvent) => {
      toLocal(e.clientX, e.clientY);
      // A click on the snowman counts toward melting him.
      const sx = Math.round(snow.x);
      if (melt.t === 0 && pointer.x >= sx - 1 && pointer.x <= sx + SNOWMAN[0]!.length + 1 && pointer.y >= groundY - SNOWMAN.length - 1 && pointer.y <= groundY + 2) {
        const now = Date.now();
        melt.clicks = [...melt.clicks.filter((c) => now - c < 6000), now];
        if (melt.clicks.length >= 10) {
          melt.clicks = [];
          melt.t = 0.001;
        } else {
          snow.hop = Math.PI / 2; // a little flinch
        }
      }
      // A tap is a quick look: forget it shortly after so the reindeer can come back.
      if (e.pointerType !== "mouse") setTimeout(onLeave, 400);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", resize);
    draw(); // one frame right away, so the scene is there even before it scrolls into view
    start();

    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="reindeer-chase no-print" aria-hidden="true" />;
}
