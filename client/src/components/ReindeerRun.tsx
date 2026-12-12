import { useEffect, useRef } from "react";
import { load, save } from "../storage";

// "Reindeer Run": a little 8-bit endless runner, a bit like Temple Run. You see the reindeer from behind
// as it gallops down a snowy trail toward the horizon. Swipe or use the arrow keys to change between three
// lanes, hop over snow drifts, dodge pine trees and eat every cookie. Three lives. Best score is kept on
// this device only. Opens full screen from the results page; Escape or Close leaves.

const W = 200; // logical canvas size; scaled up with crisp pixels
const H = 300;
const HY = 84; // horizon line
const BY = 252; // where the reindeer's feet are
const LANE_W = 46; // distance between lane centres at the reindeer's depth
const PXS = 2; // logical pixels per sprite pixel at full size
const BEST_KEY = "cookieVote.runBest";

const PAL: Record<string, string> = {
  b: "#8a5430", d: "#4e2c16", t: "#e0c08f", k: "#141414", r: "#d6283e", w: "#ffffff",
  c: "#d99a4e", e: "#a8682a", h: "#3b2010", g: "#2f8a40", G: "#1d5a28", n: "#5a3a1e",
  s: "#f4f7f4", S: "#b9c9d6", y: "#ffd34d", p: "#ff5a76",
};

function sprite(rows: string[]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = rows[0]!.length;
  c.height = rows.length;
  const x = c.getContext("2d")!;
  rows.forEach((row, y) => [...row].forEach((ch, i) => {
    const col = PAL[ch];
    if (col) {
      x.fillStyle = col;
      x.fillRect(i, y, 1, 1);
    }
  }));
  return c;
}

const DEER_TOP = [
  "t..t......t..t",
  ".tt.t....t.tt.",
  "..tt.bbbb.tt..",
  "....bbbbbb....",
  "...bbbbbbbb...",
  "..bbbbbbbbbb..",
  "..bbbbbbbbbb..",
  "..bbbbwwbbbb..",
  "..bbbbwwbbbb..",
  "...bbbbbbbb...",
];
const DEER_A = [...DEER_TOP, "..d..d..d..d..", "..k..k..k..k.."];
const DEER_B = [...DEER_TOP, "...d..d..d..d.", "...k..k..k..k."];
const DEER_JUMP = [...DEER_TOP, ".d..d....d..d.", ".k..k....k..k."];
const COOKIE = ["..eeee..", ".ecchce.", "echcccce", "eccchcce", "ecchccce", "ecccchce", ".ecccce.", "..eeee.."];
const TREE = [
  "......y.......", ".....ggg......", "....ggggg.....", "...ggGgggg....", "....ggggg.....", "...gggGgggg...",
  "..ggggggGggg..", ".gGgggggggggg.", "....ggggg.....", "...ggggGggg...", "..ggggggggggg.",
  ".gggGgggggggGg", "......nn......", "......nn......",
];
const DRIFT = ["....ssss........", "..ssssssss..ss..", ".ssssssssssssss.", "sssssSSssssssSss", "SSSSSSSSSSSSSSSS"];
const HEART = [".pp.pp.", "ppppppp", "ppppppp", ".ppppp.", "..ppp..", "...p..."];

let SPR: Record<string, HTMLCanvasElement> | null = null;
const spr = () =>
  (SPR ??= {
    a: sprite(DEER_A), b: sprite(DEER_B), j: sprite(DEER_JUMP), cookie: sprite(COOKIE),
    tree: sprite(TREE), drift: sprite(DRIFT), heart: sprite(HEART),
  });

type Kind = "cookie" | "tree" | "drift";
interface Ent {
  kind: Kind;
  lane: number; // -1, 0, 1
  dist: number; // units ahead of the reindeer
  high?: boolean; // floating cookie: only reachable while jumping
  gone?: boolean;
}

// Tiny beeps from our own audio context (made on the first tap). Quiet, and never throws.
function makeSfx() {
  let ctx: AudioContext | null = null;
  const beep = (f0: number, f1: number, dur: number, type: OscillatorType = "square", vol = 0.05) => {
    try {
      ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      void ctx.resume();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      const t = ctx.currentTime;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur);
    } catch {
      // no sound is fine
    }
  };
  return {
    chomp: () => (beep(520, 880, 0.08), setTimeout(() => beep(660, 990, 0.08), 70)),
    jump: () => beep(260, 620, 0.16),
    hit: () => beep(200, 40, 0.35, "sawtooth", 0.07),
    over: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, f * 0.9, 0.22, "triangle", 0.07), i * 180)),
    close: () => ctx?.close().catch(() => undefined),
  };
}

export function ReindeerRun({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<{ move: (d: -1 | 1) => void; jump: () => void; start: () => void }>({ move: () => undefined, jump: () => undefined, start: () => undefined });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const S = spr();
    const sfx = makeSfx();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    type Mode = "ready" | "play" | "over";
    let mode: Mode = "ready";
    let best = load<number>(BEST_KEY, 0);
    let laneT = 0; // target lane -1..1
    let laneX = 0; // eased lane position
    let jy = 0; // jump height 0..1
    let vy = 0;
    let lives = 3;
    let cookies = 0;
    let meters = 0;
    let speed = 9;
    let invuln = 0;
    let shake = 0;
    let flash = 0;
    let t = 0;
    let travel = 0; // distance since last pattern
    let gap = 6;
    let ents: Ent[] = [];
    let popups: { x: number; y: number; txt: string; life: number }[] = [];
    let newBest = false;
    // scenery trees along both sides, scrolling past
    let side: { dist: number; side: -1 | 1 }[] = Array.from({ length: 10 }, (_, i) => ({ dist: i * 3.2, side: i % 2 ? 1 : -1 }));

    const scaleAt = (dist: number) => 1 / (1 + Math.max(dist, -0.9) * 0.16);
    const yAt = (s: number) => HY + (BY - HY) * s;
    const xAt = (lane: number, s: number) => W / 2 + lane * LANE_W * s;

    const reset = () => {
      laneT = 0; laneX = 0; jy = 0; vy = 0; lives = 3; cookies = 0; meters = 0; speed = 9;
      invuln = 0; shake = 0; flash = 0; travel = 0; gap = 6; ents = []; popups = []; newBest = false;
      mode = "play";
    };

    const spawn = () => {
      const d = 34;
      const pick = Math.random();
      const lane = (Math.floor(Math.random() * 3) - 1) as -1 | 0 | 1;
      if (pick < 0.3) {
        for (let i = 0; i < 5; i++) ents.push({ kind: "cookie", lane, dist: d + i * 1.4 });
        gap = 7;
      } else if (pick < 0.62) {
        // one or two trees; the free lane gets cookies
        const lanes = [-1, 0, 1].sort(() => Math.random() - 0.5);
        const trees = Math.random() < 0.5 ? 1 : 2;
        lanes.slice(0, trees).forEach((l) => ents.push({ kind: "tree", lane: l, dist: d }));
        const free = lanes[2]!;
        for (let i = 0; i < 3; i++) ents.push({ kind: "cookie", lane: free, dist: d + i * 1.5 - 1.5 });
        gap = 6;
      } else if (pick < 0.85) {
        // a drift across the whole trail: hop it, grab the cookies floating over it
        [-1, 0, 1].forEach((l) => ents.push({ kind: "drift", lane: l, dist: d }));
        for (let i = -1; i <= 1; i++) ents.push({ kind: "cookie", lane, dist: d + i * 1.1, high: true });
        gap = 8;
      } else {
        // zigzag trail of cookies
        let l: number = lane;
        for (let i = 0; i < 6; i++) {
          ents.push({ kind: "cookie", lane: l, dist: d + i * 1.8 });
          if (i % 2) l = Math.max(-1, Math.min(1, l + (Math.random() < 0.5 ? -1 : 1)));
        }
        gap = 8;
      }
    };

    const move = (dir: -1 | 1) => {
      if (mode !== "play") return;
      laneT = Math.max(-1, Math.min(1, laneT + dir));
    };
    const jump = () => {
      if (mode === "ready" || mode === "over") return start();
      if (jy === 0) {
        vy = 6.63;
        sfx.jump();
      }
    };
    const start = () => {
      if (mode !== "play") reset();
    };
    inputRef.current = { move, jump, start };

    const popup = (x: number, y: number, txt: string) => popups.push({ x, y, txt, life: 0.7 });

    const step = (dt: number) => {
      t += dt;
      shake = Math.max(0, shake - dt);
      flash = Math.max(0, flash - dt);
      if (mode !== "play") return;
      speed = Math.min(21, speed + dt * 0.28);
      const adv = speed * dt;
      meters += adv * 0.5;
      travel += adv;
      if (travel >= gap) {
        travel = 0;
        spawn();
      }
      laneX += (laneT - laneX) * Math.min(1, dt * 14);
      if (jy > 0 || vy > 0) {
        vy -= 22 * dt;
        jy += vy * dt;
        if (jy <= 0) {
          jy = 0;
          vy = 0;
        }
      }
      invuln = Math.max(0, invuln - dt);
      for (const e of ents) {
        e.dist -= adv;
        if (e.gone || Math.abs(e.dist) > 0.6) continue;
        if (Math.abs(e.lane - laneX) > 0.62) continue;
        if (e.kind === "cookie") {
          if (e.high && jy < 0.3) continue;
          if (!e.high && jy > 0.75) continue;
          e.gone = true;
          cookies++;
          sfx.chomp();
          popup(xAt(e.lane, 1), BY - 40, "+10");
        } else if (invuln === 0 && !(e.kind === "drift" && jy > 0.45)) {
          e.gone = true;
          lives--;
          invuln = 1.4;
          shake = 0.3;
          flash = 0.15;
          sfx.hit();
          if (lives <= 0) {
            mode = "over";
            const score = cookies * 10 + Math.floor(meters);
            if (score > best) {
              best = score;
              newBest = true;
              save(BEST_KEY, best);
            }
            setTimeout(sfx.over, 250);
          }
        }
      }
      ents = ents.filter((e) => e.dist > -1 && !e.gone);
      side.forEach((s) => (s.dist -= adv));
      side = side.map((s) => (s.dist < -1 ? { dist: s.dist + 32, side: s.side } : s));
      popups.forEach((p) => ((p.life -= dt), (p.y -= dt * 30)));
      popups = popups.filter((p) => p.life > 0);
    };

    const drawSpr = (img: HTMLCanvasElement, cx: number, footY: number, s: number, mul = PXS) => {
      const w = img.width * mul * s;
      const h = img.height * mul * s;
      ctx.drawImage(img, Math.round(cx - w / 2), Math.round(footY - h), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    };
    const text = (txt: string, x: number, y: number, size: number, color = "#fff", align: CanvasTextAlign = "center") => {
      ctx.font = `bold ${size}px "Courier New", monospace`;
      ctx.textAlign = align;
      ctx.fillStyle = "#000";
      ctx.fillText(txt, x + 1, y + 1);
      ctx.fillStyle = color;
      ctx.fillText(txt, x, y);
    };

    const draw = () => {
      ctx.save();
      if (shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * 6), Math.round((Math.random() - 0.5) * 6));
      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, HY);
      sky.addColorStop(0, "#0b1030");
      sky.addColorStop(1, "#33407a");
      ctx.fillStyle = sky;
      ctx.fillRect(-8, -8, W + 16, HY + 8);
      ctx.fillStyle = "#fff";
      for (let i = 0; i < 24; i++) if ((i + Math.floor(t * 2 + i * 3)) % 5) ctx.fillRect((i * 53) % W, (i * 29) % (HY - 14), 1, 1);
      // moon
      ctx.fillStyle = "#fff6c8";
      ctx.fillRect(20, 30, 14, 14);
      ctx.fillStyle = "#33407a";
      ctx.fillRect(25, 30, 10, 8);
      // far hills
      ctx.fillStyle = "#c9d6e6";
      for (let x = 0; x < W; x += 4) ctx.fillRect(x, HY - 8 - Math.round(Math.abs(Math.sin(x / 23)) * 10), 4, 20);
      // ground (snow) and the trail
      ctx.fillStyle = "#e8eff6";
      ctx.fillRect(-8, HY, W + 16, H - HY + 8);
      for (let y = HY; y <= H; y += 2) {
        const s = (y - HY) / (BY - HY);
        const half = LANE_W * 1.5 * s + 6 * s;
        ctx.fillStyle = "#b9c9d6";
        ctx.fillRect(Math.round(W / 2 - half), y, Math.round(half * 2), 2);
      }
      // lane lines moving toward you
      ctx.fillStyle = "#8fa4b8";
      const off = (t * speed * 0.9) % 4;
      for (let k = 0; k < 24; k++) {
        const dist = k * 4 - off;
        if (dist < 0) continue;
        const s = scaleAt(dist);
        const s2 = scaleAt(dist + 1.6);
        for (const l of [-0.5, 0.5]) ctx.fillRect(Math.round(xAt(l, s)), Math.round(yAt(s2)), 1, Math.max(1, Math.round(yAt(s) - yAt(s2))));
      }
      // collect everything to draw, far to near
      type Item = { dist: number; draw: () => void };
      const items: Item[] = [];
      side.forEach((o) => {
        if (o.dist < -0.9) return;
        items.push({ dist: o.dist, draw: () => { const s = scaleAt(o.dist); drawSpr(S.tree!, xAt(o.side * 2.1, s), yAt(s), s, 2.4); } });
      });
      ents.forEach((e) => {
        items.push({
          dist: e.dist,
          draw: () => {
            const s = scaleAt(e.dist);
            const x = xAt(e.lane, s);
            const y = yAt(s);
            if (e.kind === "tree") drawSpr(S.tree!, x, y, s);
            else if (e.kind === "drift") drawSpr(S.drift!, x, y, s, 3);
            else drawSpr(S.cookie!, x, y - (e.high ? 34 * s : 0), s, 1.6);
          },
        });
      });
      items.push({
        dist: 0,
        draw: () => {
          const blink = invuln > 0 && Math.floor(t * 14) % 2 === 0;
          const frame = jy > 0 ? S.j! : Math.floor(t * 12) % 2 ? S.a! : S.b!;
          const x = xAt(laneX, 1);
          ctx.fillStyle = "rgba(0,0,40,0.25)";
          ctx.fillRect(Math.round(x - 12 + jy * 2), BY - 2, 24 - Math.round(jy * 4), 3);
          if (!blink) drawSpr(frame, x, BY - jy * 40, 1);
        },
      });
      items.sort((a, b) => b.dist - a.dist).forEach((i) => i.draw());
      popups.forEach((p) => text(p.txt, p.x, p.y, 10, "#ffd34d"));
      if (flash > 0) {
        ctx.fillStyle = "rgba(255,60,60,0.35)";
        ctx.fillRect(-8, -8, W + 16, H + 16);
      }
      ctx.restore();

      // HUD
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = i < lives ? 1 : 0.25;
        ctx.drawImage(S.heart!, 6 + i * 11, 6, 7, 6);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(S.cookie!, W - 56, 5, 8, 8);
      text(String(cookies), W - 44, 13, 10, "#fff", "left");
      text(`${Math.floor(meters)}m`, W / 2, 13, 10);

      if (mode === "ready") {
        ctx.fillStyle = "rgba(5,10,40,0.6)";
        ctx.fillRect(0, 70, W, 160);
        text("REINDEER RUN", W / 2, 110, 17, "#ffd34d");
        text("Eat the cookies!", W / 2, 134, 10);
        text("◀ ▶  change lane", W / 2, 158, 9, "#c9d6e6");
        text("▲  hop the drifts", W / 2, 172, 9, "#c9d6e6");
        text("Dodge the trees", W / 2, 186, 9, "#c9d6e6");
        if (Math.floor(t * 2) % 2) text("TAP OR PRESS SPACE", W / 2, 214, 10, "#fff");
      } else if (mode === "over") {
        ctx.fillStyle = "rgba(5,10,40,0.7)";
        ctx.fillRect(0, 70, W, 170);
        text("FULL OF COOKIES", W / 2, 100, 14, "#ffd34d");
        text(`${cookies} cookies`, W / 2, 126, 11);
        text(`${Math.floor(meters)} m`, W / 2, 142, 11);
        text(`Score ${cookies * 10 + Math.floor(meters)}`, W / 2, 166, 12, "#fff");
        text(newBest ? "NEW BEST!" : `Best ${best}`, W / 2, 186, 10, newBest ? "#ff5a76" : "#c9d6e6");
        if (Math.floor(t * 2) % 2) text("TAP FOR ANOTHER RUN", W / 2, 218, 10, "#fff");
      }
    };

    // ---- input ----
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return; // the wrapper handles it
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") move(-1);
      else if (k === "arrowright" || k === "d") move(1);
      else if (k === "arrowup" || k === "w" || k === " ") jump();
      else if (k === "enter") start();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);

    let sx = 0, sy = 0, swiped = false;
    const down = (e: PointerEvent) => {
      sx = e.clientX;
      sy = e.clientY;
      swiped = false;
      canvas.setPointerCapture(e.pointerId);
    };
    const moveP = (e: PointerEvent) => {
      if (swiped || mode !== "play") return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
        swiped = true;
        move(dx > 0 ? 1 : -1);
      } else if (dy < -28) {
        swiped = true;
        jump();
      }
    };
    const up = () => {
      if (!swiped && mode !== "play") start();
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", moveP);
    canvas.addEventListener("pointerup", up);

    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", moveP);
      canvas.removeEventListener("pointerup", up);
      document.body.style.overflow = prevOverflow;
      sfx.close();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="run-overlay no-print" role="dialog" aria-modal="true" aria-label="Reindeer Run mini game">
      <div className="run-box">
        <canvas ref={canvasRef} width={W} height={H} className="run-canvas" aria-label="Reindeer Run game. Arrow keys or swipe to change lanes, space or swipe up to hop." />
        <div className="run-pad">
          <button type="button" aria-label="Move left" onClick={() => inputRef.current.move(-1)}>◀</button>
          <button type="button" aria-label="Hop" onClick={() => inputRef.current.jump()}>▲</button>
          <button type="button" aria-label="Move right" onClick={() => inputRef.current.move(1)}>▶</button>
        </div>
        <button type="button" className="run-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
