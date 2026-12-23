import { useCallback, useEffect, useRef, useState } from "react";
import type { RunBoardDto, RunFinishDto } from "../../../src/shared/types";
import { isRunMode, RUN_SPEED, type RunMode } from "../../../src/shared/run";
import { api, ApiError } from "../api";
import { load, save as saveLocal } from "../storage";

// "Reindeer Run": a little 8-bit endless runner, a bit like Temple Run. You see the reindeer from behind
// as it gallops down a snowy trail toward the horizon. Swipe or use the arrow keys to change between three
// lanes, hop over snow drifts, dodge pine trees and eat every cookie. Three modes: Beginner (slow, five lives, lots of power-ups, for little kids), Normal (in between, four lives) and Insane (fast, three lives, keeps getting harder).
// Special cookies give kid-friendly power-ups: Milk Magnet, Peppermint Shield, Sprinkle Star, Gingerbread Heart.
// Scores go to a shared leaderboard (most cookies, farthest run) under the voter's name. The server
// opens each run and checks the finished score against its own clock (see src/shared/run.ts).

const W = 200; // logical canvas size; scaled up with crisp pixels
const H = 300;
const HY = 84; // horizon line
const BY = 252; // where the reindeer's feet are
const LANE_W = 46; // distance between lane centres at the reindeer's depth
const PXS = 2; // logical pixels per sprite pixel at full size

const PAL: Record<string, string> = {
  b: "#8a5430", d: "#4e2c16", t: "#e0c08f", k: "#141414", r: "#d6283e", w: "#ffffff",
  c: "#d99a4e", e: "#a8682a", h: "#3b2010", g: "#2f8a40", G: "#1d5a28", n: "#5a3a1e",
  s: "#f4f7f4", S: "#b9c9d6", y: "#ffd34d", p: "#ff5a76", B: "#8fd3ff", m: "#dfe9f2",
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
// Power-up cookies
const MILK = ["..SSSS..", ".SBBBBS.", ".SBBBBS.", ".SmmmmS.", ".SmmmmS.", ".SmmmmS.", "..SmmS..", "..SSSS.."];
const MINT = [
  "...rwrw...", ".rwrwrwrw.", ".wrwrwrwr.", "rwrwrwrwrw", "wrwrwrwrwr", "rwrwrwrwrw", ".wrwrwrwr.", ".rwrwrwrw.", "...wrwr...",
];
const STAR = ["....y....", "....y....", "...yyy...", "yyyyyyyyy", ".yyyyyyy.", "..yyyyy..", "..yyyyy..", ".yyy.yyy.", ".yy...yy."];
const GHEART = [".pp..pp.", "pwppppwp", "pppppppp", "pppppppp", ".pppppp.", "..pppp..", "...pp..."];

let SPR: Record<string, HTMLCanvasElement> | null = null;
const spr = () =>
  (SPR ??= {
    a: sprite(DEER_A), b: sprite(DEER_B), j: sprite(DEER_JUMP), cookie: sprite(COOKIE),
    tree: sprite(TREE), drift: sprite(DRIFT), heart: sprite(HEART),
    milk: sprite(MILK), mint: sprite(MINT), star: sprite(STAR), gheart: sprite(GHEART),
  });

type Power = "milk" | "mint" | "star" | "gheart";
type Kind = "cookie" | "tree" | "drift" | Power;
interface Ent {
  kind: Kind;
  lane: number; // -1, 0, 1 (cookies drift sideways under the magnet)
  dist: number; // units ahead of the reindeer
  high?: boolean; // floating cookie: only reachable while jumping
  gone?: boolean;
}
const POWER_INFO: Record<Power, { name: string; color: string }> = {
  milk: { name: "MILK MAGNET!", color: "#8fd3ff" },
  mint: { name: "PEPPERMINT SHIELD!", color: "#ff5a76" },
  star: { name: "SPRINKLE STAR!", color: "#ffd34d" },
  gheart: { name: "+1 HEART!", color: "#ff5a76" },
};

// Difficulty knobs that only the game needs (speeds live in the shared rules so the server can check them).
interface Cfg {
  lives: number;
  hitW: number; // how close in lane an obstacle must be to hit you
  cookieW: number; // how close a cookie must be to be eaten
  driftJy: number; // how high you must be to hop a drift
  invuln: number; // seconds of safety after a hit
  powerForce: number; // a power-up is guaranteed every this many patterns
  powerAfter: number; // ...and may come after this many, with this chance
  powerChance: number;
  milk: number;
  mint: number;
  star: number;
}
const CFG: Record<RunMode, Cfg> = {
  beginner: { lives: 5, hitW: 0.45, cookieW: 0.85, driftJy: 0.25, invuln: 2.4, powerForce: 4, powerAfter: 2, powerChance: 0.35, milk: 12, mint: 15, star: 10 },
  normal: { lives: 4, hitW: 0.55, cookieW: 0.72, driftJy: 0.35, invuln: 1.9, powerForce: 5, powerAfter: 2, powerChance: 0.25, milk: 10, mint: 12, star: 8 },
  insane: { lives: 3, hitW: 0.62, cookieW: 0.62, driftJy: 0.45, invuln: 1.4, powerForce: 7, powerAfter: 3, powerChance: 0.15, milk: 8, mint: 10, star: 6 },
};
const MODE_KEY = "cookieVote.runMode";
const MODE_NAME: Record<RunMode, string> = { beginner: "Beginner", normal: "Normal", insane: "Insane" };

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
    power: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, f * 1.02, 0.1, "square", 0.05), i * 60)),
    block: () => beep(900, 300, 0.18, "triangle", 0.07),
    smash: () => beep(300, 120, 0.12, "sawtooth", 0.05),
    over: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, f * 0.9, 0.22, "triangle", 0.07), i * 180)),
    close: () => ctx?.close().catch(() => undefined),
  };
}

export interface RunPlayer {
  id: string;
  name: string;
}
type Phase = "ready" | "play" | "over";
interface Outcome {
  cookies: number;
  meters: number;
  status: "guest" | "saving" | "saved" | "failed";
  saved?: RunFinishDto;
  message?: string;
}

interface GameCallbacks {
  onPhase: (p: Phase) => void;
  onStart: () => void;
  onOver: (cookies: number, meters: number) => void;
}

export function ReindeerRun({ players, onClose }: { players: RunPlayer[]; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<{ move: (d: -1 | 1) => void; jump: () => void; start: () => void }>({ move: () => undefined, jump: () => undefined, start: () => undefined });
  const [phase, setPhase] = useState<Phase>("ready");
  const [playerId, setPlayerId] = useState<string>(players[0]?.id ?? "");
  const [mode, setMode] = useState<RunMode>(() => {
    const m = load<string>(MODE_KEY, "beginner");
    return isRunMode(m) ? m : "beginner";
  });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [board, setBoard] = useState<RunBoardDto | null>(null);
  const [boardError, setBoardError] = useState(false);
  const [showBoard, setShowBoard] = useState(false);

  // The game loop lives in one effect and reads these through refs, so it never restarts mid-run.
  const playerRef = useRef(playerId);
  useEffect(() => {
    playerRef.current = playerId;
  }, [playerId]);
  const modeRef = useRef(mode);
  const recordRef = useRef({ cookies: 0, meters: 0 });
  const runIdRef = useRef<Promise<string | null>>(Promise.resolve(null));
  const lastRun = useRef<{ cookies: number; meters: number }>({ cookies: 0, meters: 0 });

  const applyBoard = useCallback((b: RunBoardDto) => {
    setBoard(b);
    setBoardError(false);
  }, []);
  useEffect(() => {
    modeRef.current = mode;
    const m = board?.[mode];
    recordRef.current = { cookies: m?.cookies[0]?.value ?? 0, meters: m?.meters[0]?.value ?? 0 };
  }, [mode, board]);
  const pickMode = (m: RunMode) => {
    setMode(m);
    saveLocal(MODE_KEY, m);
  };
  const loadBoard = useCallback(async () => {
    try {
      applyBoard(await api.runBoard());
    } catch {
      setBoardError(true);
    }
  }, [applyBoard]);
  useEffect(() => {
    let alive = true;
    api.runBoard().then((b) => alive && applyBoard(b), () => alive && setBoardError(true));
    return () => {
      alive = false;
    };
  }, [applyBoard]);

  const save = useCallback(
    async (cookies: number, meters: number) => {
      if (!playerRef.current) return setOutcome({ cookies, meters, status: "guest" });
      setOutcome({ cookies, meters, status: "saving" });
      const runId = await runIdRef.current;
      if (!runId) return setOutcome({ cookies, meters, status: "failed", message: "Couldn't start a saved run (offline?)." });
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const saved = await api.runFinish(runId, cookies, meters);
          setOutcome({ cookies, meters, status: "saved", saved });
          void loadBoard();
          return;
        } catch (e) {
          if (e instanceof ApiError && e.status !== 0 && e.status < 500) {
            return setOutcome({ cookies, meters, status: "failed", message: e.status === 409 ? "That run was already counted." : e.message });
          }
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
      setOutcome({ cookies, meters, status: "failed", message: "Couldn't reach the server. Your score wasn't saved." });
    },
    [loadBoard],
  );

  const cb = useRef<GameCallbacks>({ onPhase: () => undefined, onStart: () => undefined, onOver: () => undefined });
  useEffect(() => {
    cb.current = {
      onPhase: setPhase,
      onStart: () => {
        setOutcome(null);
        setShowBoard(false);
        const id = playerRef.current;
        runIdRef.current = id ? api.runStart(id, modeRef.current).then((r) => r.runId).catch(() => null) : Promise.resolve(null);
      },
      onOver: (cookies, meters) => {
        lastRun.current = { cookies, meters };
        void save(cookies, meters);
      },
    };
  }, [save]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const S = spr();
    const sfx = makeSfx();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const touch = window.matchMedia("(pointer: coarse)").matches;
    let mode: Phase = "ready";
    const setMode = (m: Phase) => {
      mode = m;
      cb.current.onPhase(m);
    };
    let laneT = 0; // target lane -1..1
    let laneX = 0; // eased lane position
    let jy = 0; // jump height 0..1
    let vy = 0;
    let jumpBuf = 0; // a hop pressed just before landing still counts
    let cfg = CFG[modeRef.current];
    let runMode: RunMode = modeRef.current;
    let lives = cfg.lives;
    let cookies = 0;
    let meters = 0;
    let speed = RUN_SPEED.normal.start;
    let invuln = 0;
    let shake = 0;
    let flash = 0;
    let t = 0;
    let travel = 0; // distance since last pattern
    let gap = 6;
    let overAt = 0;
    let sincePower = 0; // patterns since the last power-up cookie
    let magnet = 0; // seconds left
    let mint = 0;
    let star = 0;
    let magnetTotal = 1, mintTotal = 1, starTotal = 1;
    let banner: { txt: string; color: string; life: number } | null = null;
    let ents: Ent[] = [];
    let popups: { x: number; y: number; txt: string; life: number; color?: string }[] = [];
    let side: { dist: number; side: -1 | 1 }[] = Array.from({ length: 10 }, (_, i) => ({ dist: i * 3.2, side: i % 2 ? 1 : -1 }));

    const scaleAt = (dist: number) => 1 / (1 + Math.max(dist, -0.9) * 0.16);
    const yAt = (s: number) => HY + (BY - HY) * s;
    const xAt = (lane: number, s: number) => W / 2 + lane * LANE_W * s;

    const reset = () => {
      runMode = modeRef.current;
      cfg = CFG[runMode];
      laneT = 0; laneX = 0; jy = 0; vy = 0; jumpBuf = 0; lives = cfg.lives; cookies = 0; meters = 0; speed = RUN_SPEED[runMode].start;
      invuln = 0; shake = 0; flash = 0; travel = 0; gap = 6; sincePower = 3; magnet = 0; mint = 0; star = 0; banner = null;
      ents = []; popups = [];
      cb.current.onStart();
      setMode("play");
    };

    const spawn = () => {
      const d = 34;
      const rl = () => (Math.floor(Math.random() * 3) - 1) as -1 | 0 | 1;
      const other = (l: number) => [-1, 0, 1].filter((x) => x !== l)[Math.floor(Math.random() * 2)]!;
      const cookieRow = (l: number, n: number, step: number, at = 0, high = false) => {
        for (let i = 0; i < n; i++) ents.push({ kind: "cookie", lane: l, dist: d + at + i * step, high });
      };
      const lane = rl();
      let len = 0; // how far the pattern reaches past d
      let breath: number; // clear trail after it
      if (runMode === "beginner") {
        // Gentle: never more than one obstacle, always a free lane, lots of cookies.
        breath = 6;
        const pick = Math.random();
        if (pick < 0.45) {
          cookieRow(lane, 6, 1.5);
          len = 7.5;
        } else if (pick < 0.8) {
          ents.push({ kind: "tree", lane, dist: d });
          cookieRow(other(lane), 4, 1.5, -1.5);
          len = 4.5;
        } else {
          // one small snow drift in one lane, cookies floating over it (hopping is optional)
          ents.push({ kind: "drift", lane, dist: d });
          cookieRow(lane, 3, 1.1, -1.1, true);
          cookieRow(other(lane), 3, 1.5);
          len = 3;
        }
      } else {
        // Normal and Insane: harder the farther you go. Insane reaches full difficulty at 700 m;
        // Normal ramps half as fast and tops out at 60%.
        const lvl = runMode === "insane" ? Math.min(1, meters / 700) : Math.min(0.6, meters / 1400);
        breath = Math.max(3, 6 - 3 * lvl);
        const opts: [number, () => void][] = [
          [
            0.26 - 0.16 * lvl,
            () => {
              cookieRow(lane, 5, 1.4);
              len = 6;
            },
          ],
          [
            0.28,
            () => {
              const lanes = [-1, 0, 1].sort(() => Math.random() - 0.5);
              lanes.slice(0, Math.random() < 0.4 + 0.4 * lvl ? 2 : 1).forEach((l) => ents.push({ kind: "tree", lane: l, dist: d }));
              cookieRow(lanes[2]!, 3, 1.5, -1.5);
              len = 3;
            },
          ],
          [
            0.2,
            () => {
              [-1, 0, 1].forEach((l) => ents.push({ kind: "drift", lane: l, dist: d }));
              cookieRow(lane, 3, 1.1, -1.1, true);
              len = 2.2;
            },
          ],
          [
            0.1,
            () => {
              let l: number = lane;
              for (let i = 0; i < 6; i++) {
                ents.push({ kind: "cookie", lane: l, dist: d + i * 1.8 });
                if (i % 2) l = Math.max(-1, Math.min(1, l + (Math.random() < 0.5 ? -1 : 1)));
              }
              len = 10.8;
            },
          ],
        ];
        if (meters > 120) {
          // Slalom: a tree in a different lane every few units; weave between them.
          opts.push([
            0.12 + 0.12 * lvl,
            () => {
              let l: number = lane;
              for (let i = 0; i < 3; i++) {
                ents.push({ kind: "tree", lane: l, dist: d + i * 5 });
                const n = other(l);
                cookieRow(n, 2, 1.2, i * 5 - 1);
                l = n;
              }
              len = 10;
            },
          ]);
        }
        if (meters > 250) {
          // Hop the drift, then dodge trees straight after landing.
          opts.push([
            0.1 + 0.15 * lvl,
            () => {
              [-1, 0, 1].forEach((l) => ents.push({ kind: "drift", lane: l, dist: d }));
              const free = rl();
              [-1, 0, 1].filter((l) => l !== free).forEach((l) => ents.push({ kind: "tree", lane: l, dist: d + 6.5 }));
              cookieRow(free, 3, 1.4, 5.5);
              len = 8.5;
            },
          ]);
        }
        let r = Math.random() * opts.reduce((a, o) => a + o[0], 0);
        for (const [w, run] of opts) {
          if ((r -= w) <= 0) {
            run();
            break;
          }
        }
        if (len === 0) {
          cookieRow(lane, 5, 1.4);
          len = 6;
        }
      }
      gap = len + breath;
      // Now and then a special cookie rides in the gap after the pattern (never on top of an obstacle).
      sincePower++;
      if (sincePower >= cfg.powerForce || (sincePower >= cfg.powerAfter && Math.random() < cfg.powerChance)) {
        sincePower = 0;
        const roll = Math.random();
        let kind: Power = roll < 0.3 ? "milk" : roll < 0.65 ? "mint" : roll < 0.85 ? "star" : "gheart";
        if (kind === "gheart" && lives >= cfg.lives) kind = "star";
        ents.push({ kind, lane: rl(), dist: d + len + 2 });
      }
    };

    const popup = (x: number, y: number, txt: string, color?: string) => popups.push({ x, y, txt, life: 0.7, color });
    const announce = (txt: string, color: string) => (banner = { txt, color, life: 1.3 });

    const grantPower = (k: Power) => {
      sfx.power();
      announce(POWER_INFO[k].name, POWER_INFO[k].color);
      if (k === "milk") magnet = magnetTotal = cfg.milk;
      else if (k === "mint") mint = mintTotal = cfg.mint;
      else if (k === "star") star = starTotal = cfg.star;
      else lives = Math.min(cfg.lives, lives + 1);
    };

    const move = (dir: -1 | 1) => {
      if (mode !== "play") return;
      laneT = Math.max(-1, Math.min(1, laneT + dir));
    };
    const doJump = () => {
      vy = 6.63;
      sfx.jump();
    };
    const jump = () => {
      if (mode !== "play") return start();
      if (jy === 0 && vy === 0) doJump();
      else jumpBuf = 0.12;
    };
    const start = () => {
      // A short lockout after a crash so a frantic tap or key-mash doesn't skip the score screen.
      if (mode === "over" && t - overAt < 0.8) return;
      if (mode !== "play") reset();
    };
    inputRef.current = { move, jump, start };

    const hurt = (e: Ent) => {
      e.gone = true;
      if (star > 0) {
        sfx.smash();
        popup(xAt(e.lane, 1), BY - 36, "SMASH!", "#ffd34d");
        return;
      }
      if (invuln > 0) return;
      if (mint > 0) {
        mint = 0;
        invuln = 0.9;
        sfx.block();
        popup(xAt(laneX, 1), BY - 44, "BLOCKED!", "#ff5a76");
        return;
      }
      lives--;
      invuln = cfg.invuln;
      shake = 0.3;
      flash = 0.15;
      sfx.hit();
      if (lives <= 0) {
        setMode("over");
        overAt = t;
        const c = cookies;
        const m = Math.floor(meters);
        setTimeout(sfx.over, 250);
        cb.current.onOver(c, m);
      }
    };

    const step = (dt: number) => {
      t += dt;
      shake = Math.max(0, shake - dt);
      flash = Math.max(0, flash - dt);
      popups.forEach((p) => ((p.life -= dt), (p.y -= dt * 30)));
      popups = popups.filter((p) => p.life > 0);
      if (banner && (banner.life -= dt) <= 0) banner = null;
      if (mode !== "play") return;
      speed = Math.min(RUN_SPEED[runMode].max, speed + dt * RUN_SPEED[runMode].accel);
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
          if (jumpBuf > 0) doJump();
        }
      }
      jumpBuf = Math.max(0, jumpBuf - dt);
      invuln = Math.max(0, invuln - dt);
      magnet = Math.max(0, magnet - dt);
      mint = Math.max(0, mint - dt);
      star = Math.max(0, star - dt);
      for (const e of ents) {
        e.dist -= adv;
        if (e.gone) continue;
        if (magnet > 0 && e.kind === "cookie" && e.dist < 9) e.lane += (laneX - e.lane) * Math.min(1, dt * 6);
        if (Math.abs(e.dist) > 0.6) continue;
        if (Math.abs(e.lane - laneX) > (e.kind === "tree" || e.kind === "drift" ? cfg.hitW : cfg.cookieW)) continue;
        const grounded = jy <= 0.75;
        if (e.kind === "cookie") {
          if (!(magnet > 0) && (e.high ? jy < 0.3 : !grounded)) continue;
          e.gone = true;
          const n = star > 0 ? 2 : 1;
          cookies += n;
          sfx.chomp();
          popup(xAt(e.lane, 1), BY - 40, `+${n}`, n > 1 ? "#ffd34d" : undefined);
        } else if (e.kind === "tree" || e.kind === "drift") {
          if (e.kind === "drift" && jy > cfg.driftJy) continue; // hopped it
          hurt(e);
          if (mode !== "play") break;
        } else if (grounded) {
          e.gone = true;
          grantPower(e.kind);
        }
      }
      ents = ents.filter((e) => e.dist > -1 && !e.gone);
      side.forEach((s) => (s.dist -= adv));
      side = side.map((s) => (s.dist < -1 ? { dist: s.dist + 32, side: s.side } : s));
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
      if (mode !== "play") {
        // Between runs the mode picker can change, so keep the hearts and the intro in step with it.
        runMode = modeRef.current;
        cfg = CFG[runMode];
        if (mode === "ready") lives = cfg.lives;
      }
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
      ctx.fillRect(165, 40, 14, 14);
      ctx.fillStyle = "#33407a";
      ctx.fillRect(170, 40, 10, 8);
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
      // everything to draw, far to near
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
            else if (e.kind === "cookie") drawSpr(S.cookie!, x, y - (e.high ? 34 * s : 0), s, 1.6);
            else {
              // Special cookies glow and bob so kids spot them from far away.
              const bob = Math.sin(t * 6 + e.dist) * 3 * s;
              const info = POWER_INFO[e.kind];
              ctx.globalAlpha = 0.28 + 0.14 * Math.sin(t * 8);
              ctx.fillStyle = e.kind === "star" ? `hsl(${(t * 360) % 360} 95% 60%)` : info.color;
              ctx.beginPath();
              ctx.arc(x, y - 10 * s + bob, 13 * s, 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = 1;
              drawSpr(S[e.kind]!, x, y + bob, s, 2);
            }
          },
        });
      });
      items.push({
        dist: 0,
        draw: () => {
          const blink = invuln > 0 && Math.floor(t * 14) % 2 === 0;
          const frame = jy > 0 ? S.j! : Math.floor(t * 12) % 2 ? S.a! : S.b!;
          const x = xAt(laneX, 1);
          const footY = BY - jy * 40;
          ctx.fillStyle = "rgba(0,0,40,0.25)";
          ctx.fillRect(Math.round(x - 12 + jy * 2), BY - 2, 24 - Math.round(jy * 4), 3);
          if (star > 0 && (star > 1.5 || Math.floor(t * 8) % 2)) {
            ctx.globalAlpha = 0.45;
            ctx.fillStyle = `hsl(${(t * 540) % 360} 95% 60%)`;
            ctx.beginPath();
            ctx.arc(x, footY - 16, 21, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          if (!blink) drawSpr(frame, x, footY, 1);
          if (mint > 0 && (mint > 2 || Math.floor(t * 8) % 2)) {
            ctx.strokeStyle = "#ff5a76";
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 4]);
            ctx.lineDashOffset = -t * 20;
            ctx.beginPath();
            ctx.arc(x, footY - 16, 19, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = "#fff";
            ctx.lineDashOffset = -t * 20 + 4;
            ctx.beginPath();
            ctx.arc(x, footY - 16, 19, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          if (magnet > 0) {
            ctx.strokeStyle = "rgba(143,211,255,0.8)";
            ctx.lineWidth = 1;
            for (let i = 0; i < 3; i++) {
              const r = 10 + ((t * 30 + i * 12) % 36);
              ctx.beginPath();
              ctx.arc(x, footY - 16, r, Math.PI * 1.15, Math.PI * 1.85);
              ctx.stroke();
            }
          }
        },
      });
      items.sort((a, b) => b.dist - a.dist).forEach((i) => i.draw());
      popups.forEach((p) => text(p.txt, p.x, p.y, 10, p.color ?? "#ffd34d"));
      if (flash > 0) {
        ctx.fillStyle = "rgba(255,60,60,0.35)";
        ctx.fillRect(-8, -8, W + 16, H + 16);
      }
      ctx.restore();

      // HUD: hearts, then the two live counters (they turn gold once you pass the record), then power-up timers.
      for (let i = 0; i < cfg.lives; i++) {
        ctx.globalAlpha = i < lives ? 1 : 0.25;
        ctx.drawImage(S.heart!, 6 + i * 11, 6, 7, 6);
      }
      ctx.globalAlpha = 1;
      const rec = recordRef.current;
      const gold = "#ffd34d";
      ctx.drawImage(S.cookie!, W - 54, 4, 10, 10);
      text(String(cookies), W - 41, 14, 12, cookies > rec.cookies && cookies > 0 ? gold : "#fff", "left");
      text(`${Math.floor(meters)}m`, W / 2 + 4, 14, 12, Math.floor(meters) > rec.meters && meters >= 1 ? gold : "#fff");
      if (rec.cookies || rec.meters) text(`RECORD ${rec.cookies}c ${rec.meters}m`, W - 4, 27, 7, "#c9d6e6", "right");
      let row = 0;
      const timer = (img: HTMLCanvasElement, left: number, total: number, w: number, h: number) => {
        const y = 20 + row * 12;
        ctx.drawImage(img, 6, y, w, h);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(20, y + 3, 40, 4);
        ctx.fillStyle = "#fff";
        ctx.fillRect(20, y + 3, Math.round((40 * left) / total), 4);
        row++;
      };
      if (magnet > 0) timer(S.milk!, magnet, magnetTotal, 8, 8);
      if (mint > 0) timer(S.mint!, mint, mintTotal, 9, 8);
      if (star > 0) timer(S.star!, star, starTotal, 8, 8);
      if (banner) text(banner.txt, W / 2, 62, 11, banner.color);

      if (mode === "ready") {
        const easy = runMode === "beginner";
        const insane = runMode === "insane";
        ctx.fillStyle = "rgba(5,10,40,0.6)";
        ctx.fillRect(0, 66, W, 178);
        text("REINDEER RUN", W / 2, 94, 17, gold);
        text(easy ? "BEGINNER" : insane ? "INSANE" : "NORMAL", W / 2, 112, 11, easy ? "#7CFC9A" : insane ? "#ff5a5a" : "#ffb35a");
        text(easy ? "Slow and easy. Eat cookies!" : insane ? "Super fast, and it keeps getting harder!" : "A little faster. You've got this.", W / 2, 128, 8, "#fff");
        text(touch ? "Swipe \u25C0 \u25B6  change lane" : "\u2190 \u2192 keys  change lane", W / 2, 148, 9, "#c9d6e6");
        text(touch ? "Swipe \u25B2  hop the drifts" : "SPACE or \u2191  hop the drifts", W / 2, 161, 9, "#c9d6e6");
        text("Dodge the trees", W / 2, 174, 9, "#c9d6e6");
        text("Glowing cookies = power-ups!", W / 2, 192, 9, "#8fd3ff");
        if (Math.floor(t * 2) % 2) text(touch ? "TAP TO START" : "PRESS SPACE", W / 2, 228, 10, "#fff");
      } else if (mode === "over") {
        ctx.fillStyle = "rgba(5,10,40,0.7)";
        ctx.fillRect(0, 60, W, 110);
        text(runMode === "beginner" ? "GREAT JOB!" : "FULL OF COOKIES", W / 2, 88, 14, gold);
        text(`${cookies} cookies`, W / 2, 114, 12);
        text(`${Math.floor(meters)} m`, W / 2, 134, 12);
      }
    };

    // ---- input ----
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.ctrlKey || e.metaKey || e.altKey) return; // the wrapper handles Escape
      if ((e.target as HTMLElement | null)?.tagName === "SELECT" && mode !== "play") return;
      // Arrow keys and the space bar (by key or physical code, so every keyboard layout works).
      const k = e.code === "Space" ? " " : e.key.toLowerCase();
      if (k === "arrowleft" || k === "left" || k === "a") {
        if (!e.repeat) move(-1);
      } else if (k === "arrowright" || k === "right" || k === "d") {
        if (!e.repeat) move(1);
      } else if (k === "arrowup" || k === "up" || k === "w" || k === " " || k === "spacebar") {
        if (!e.repeat) jump();
      } else if (k === "enter") {
        if (mode !== "play" && (e.target as HTMLElement | null)?.tagName !== "BUTTON") start();
        else return;
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    // Nothing behind the game keeps focus, so Space can't also press the button that opened it.
    (document.activeElement as HTMLElement | null)?.blur?.();

    // Swipes work anywhere on the game screen (not just the canvas): finger right or left changes
    // lane, finger up hops. Each swipe re-arms from where the finger is, so one long drag can
    // change lanes twice. Taps on the buttons and the player picker are left alone.
    const surface = (canvas.closest(".run-overlay") as HTMLElement | null) ?? canvas;
    let sx = 0, sy = 0, tracking = false, swiped = false;
    const onControl = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.("button, select, a, .run-board, .run-result");
    const down = (e: PointerEvent) => {
      if (onControl(e)) return;
      tracking = true;
      swiped = false;
      sx = e.clientX;
      sy = e.clientY;
    };
    const moveP = (e: PointerEvent) => {
      if (!tracking || mode !== "play") return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
        move(dx > 0 ? 1 : -1);
      } else if (dy < -28 && Math.abs(dy) > Math.abs(dx)) {
        jump();
      } else return;
      swiped = true;
      sx = e.clientX;
      sy = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (tracking && !swiped && mode !== "play" && !onControl(e)) start();
      tracking = false;
    };
    surface.addEventListener("pointerdown", down);
    surface.addEventListener("pointermove", moveP);
    surface.addEventListener("pointerup", up);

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
      window.removeEventListener("keydown", onKey, true);
      surface.removeEventListener("pointerdown", down);
      surface.removeEventListener("pointermove", moveP);
      surface.removeEventListener("pointerup", up);
      document.body.style.overflow = prevOverflow;
      sfx.close();
    };
  }, []);

  // Escape: close the leaderboard first, then the game.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showBoard) setShowBoard(false);
      else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, showBoard]);

  const playing = phase === "play";
  const playerName = players.find((p) => p.id === playerId)?.name;

  return (
    <div className="run-overlay no-print" role="dialog" aria-modal="true" aria-label="Reindeer Run mini game">
      <div className="run-box">
        <div className="run-top">
          {players.length > 1 ? (
            <label className="run-who">
              Playing as{" "}
              <select value={playerId} disabled={playing} onChange={(e) => setPlayerId(e.target.value)}>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="run-who">{playerName ? `Playing as ${playerName}` : "Guest: scores aren't saved"}</span>
          )}
          <button type="button" className="run-board-btn" disabled={playing} onClick={() => (setShowBoard((v) => !v), void loadBoard())}>
            {showBoard ? "Back to game" : "Leaderboard"}
          </button>
        </div>
        <div className="run-modes" role="group" aria-label="Game mode">
          <button type="button" aria-pressed={mode === "beginner"} disabled={playing} onClick={() => pickMode("beginner")}>
            Beginner<small>slow, 5 lives, for little kids</small>
          </button>
          <button type="button" aria-pressed={mode === "normal"} disabled={playing} onClick={() => pickMode("normal")}>
            Normal<small>medium speed, 4 lives</small>
          </button>
          <button type="button" aria-pressed={mode === "insane"} disabled={playing} onClick={() => pickMode("insane")}>
            Insane<small>very fast, 3 lives, gets harder</small>
          </button>
        </div>
        <div className="run-stage">
          <canvas ref={canvasRef} width={W} height={H} className="run-canvas" aria-label="Reindeer Run game. Left and right arrow keys or swipe left and right to change lanes; space bar, up arrow or swipe up to hop." />
          {phase === "over" && outcome && !showBoard && <ResultPanel o={outcome} onAgain={() => inputRef.current.start()} onRetry={() => void save(lastRun.current.cookies, lastRun.current.meters)} onBoard={() => (setShowBoard(true), void loadBoard())} />}
          {showBoard && <Board board={board} error={boardError} initialMode={mode} />}
        </div>
        <div className="run-pad">
          <PadButton label="Move left" glyph="◀" onPress={() => inputRef.current.move(-1)} />
          <PadButton label="Hop" glyph="▲" onPress={() => inputRef.current.jump()} />
          <PadButton label="Move right" glyph="▶" onPress={() => inputRef.current.move(1)} />
        </div>
        <button type="button" className="run-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

/** Fires on press (snappy on touch); keyboard activation (click with detail 0) still works. */
function PadButton({ label, glyph, onPress }: { label: string; glyph: string; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      onClick={(e) => e.detail === 0 && onPress()}
    >
      {glyph}
    </button>
  );
}

function ResultPanel({ o, onAgain, onRetry, onBoard }: { o: Outcome; onAgain: () => void; onRetry: () => void; onBoard: () => void }) {
  const s = o.saved;
  return (
    <div className="run-result" role="status">
      {o.status === "saving" && <p>Saving your score…</p>}
      {o.status === "guest" && <p>Scores aren&rsquo;t saved without a ballot on this device.</p>}
      {o.status === "failed" && (
        <p>
          {o.message} <button type="button" className="run-link" onClick={onRetry}>Try again</button>
        </p>
      )}
      {s && (
        <>
          <p>
            <b>{ordinal(s.rankCookies)}</b> in {MODE_NAME[s.mode]} cookies{s.newCookiesBest ? " ★ new best!" : ` (best ${s.bestCookies})`}
          </p>
          <p>
            <b>{ordinal(s.rankMeters)}</b> in {MODE_NAME[s.mode]} distance{s.newMetersBest ? " ★ new best!" : ` (best ${s.bestMeters} m)`}
          </p>
        </>
      )}
      <div className="run-result-btns">
        <button type="button" onClick={onAgain}>Run again</button>
        <button type="button" onClick={onBoard}>Leaderboard</button>
      </div>
    </div>
  );
}

const ordinal = (n: number) => `#${n}`;

function Board({ board, error, initialMode }: { board: RunBoardDto | null; error: boolean; initialMode: RunMode }) {
  const [mode, setMode] = useState<RunMode>(initialMode);
  const [tab, setTab] = useState<"cookies" | "meters">("cookies");
  const m = board?.[mode];
  const rows = m?.[tab] ?? [];
  return (
    <div className="run-board" role="region" aria-label="Reindeer Run leaderboard">
      <h2>Leaderboards</h2>
      <div className="run-tabs run-tabs-mode" role="tablist" aria-label="Mode">
        <button type="button" role="tab" aria-selected={mode === "beginner"} onClick={() => setMode("beginner")}>Beginner</button>
        <button type="button" role="tab" aria-selected={mode === "normal"} onClick={() => setMode("normal")}>Normal</button>
        <button type="button" role="tab" aria-selected={mode === "insane"} onClick={() => setMode("insane")}>Insane</button>
      </div>
      <div className="run-tabs" role="tablist" aria-label="Board">
        <button type="button" role="tab" aria-selected={tab === "cookies"} onClick={() => setTab("cookies")}>Most cookies</button>
        <button type="button" role="tab" aria-selected={tab === "meters"} onClick={() => setTab("meters")}>Farthest run</button>
      </div>
      {error && !board && <p className="muted">Couldn&rsquo;t load the leaderboard. Check your connection.</p>}
      {!board && !error && <p className="muted">Loading…</p>}
      {board && rows.length === 0 && <p className="muted">Nobody has a score yet. Be the first!</p>}
      <ol>
        {rows.map((r, i) => (
          <li key={`${r.name}-${i}`} className={r.mine ? "mine" : undefined}>
            <span className="rank">{i === 0 ? "👑" : i + 1}</span>
            <span className="who">{r.name}</span>
            <span className="val">{tab === "cookies" ? `${r.value} 🍪` : `${r.value} m`}</span>
          </li>
        ))}
      </ol>
      {m && <p className="muted run-board-foot">{m.players} player{m.players === 1 ? "" : "s"} so far</p>}
    </div>
  );
}
