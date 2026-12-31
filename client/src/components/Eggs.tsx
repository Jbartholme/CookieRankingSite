import { useEffect, useRef, useState } from "react";
import { music } from "../audio";
import { prefersReducedMotion } from "../storage";
import { eggNow, pacificYmd, seasonalLine, soupCountdown } from "../eggs/dates";
import { bubble, cookieRain, crumble, sprinkleTrail } from "../eggs/fx";
import { fakeIngredients } from "../eggs/ingredients";
import { keyToStep, konamiStep, swipeToStep } from "../eggs/konami";
import { disableMotion, enableMotion, initMotion, motionOn, motionSupported, onMotionChange, watchShake, watchTilt } from "../eggs/motion";
import { SANTA_EVENT } from "../eggs/santa";
import { track } from "../track";
import { CookieCatch } from "./CookieCatch";

// The Easter eggs. Every one is listed on the hidden /secrets page (Secrets.tsx).

/** Pixel sprites: one character per pixel, "." is see-through. */
export function Pixels({ rows, colors, px = 1, className }: { rows: string[]; colors: Record<string, string>; px?: number; className?: string }) {
  const w = Math.max(...rows.map((r) => r.length));
  return (
    <svg className={className} viewBox={`0 0 ${w} ${rows.length}`} width={w * px} height={rows.length * px} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {rows.flatMap((row, y) => [...row].map((c, x) => (colors[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={colors[c]} /> : null)))}
    </svg>
  );
}

const GINGER = [
  "...bbbb...",
  "..bbbbbb..",
  "..bkbbkb..",
  "..bbwwbb..",
  "...bbbb...",
  "bbbbrrbbbb",
  "bbbbbbbbbb",
  "...bwwb...",
  "...bbbb...",
  "...brrb...",
  "..bbbbbb..",
  "..bb..bb..",
  ".bbb..bbb.",
];
const GINGER_COLORS = { b: "#b5651d", k: "#2b1406", w: "#fff8ec", r: "#c8102e" };

const SLEIGH = [
  "..........................RRR...",
  ".t.t.......t.t...........RRRRW..",
  "..tt........tt...........SSSS...",
  "..bbb.......bbb.....WWWWWRRRR...",
  ".bkbb......bkbb.....RRRRRRRRRR..",
  "bbbbbbbbbbbbbbbbbbb.RRRRRRRRRRR.",
  "..bbbbbbbb..bbbbbbbbGRRRRRRRRRRR",
  "..b.b..b.b..b.b..b..GGGGGGGGGGGG",
  "..b.b..b.b..b.b..b...GGGGGGGGGG.",
  "....................YYYYYYYYYYYYY",
];
const SLEIGH_COLORS = { t: "#d9b98c", b: "#7a4a2a", k: "#141414", R: "#c8102e", W: "#ffffff", S: "#f2c29b", G: "#1f7a3a", Y: "#e0b25a" };
const SILHOUETTE = Object.fromEntries(Object.keys(SLEIGH_COLORS).map((k) => [k, "currentColor"]));

const CONSOLE_COOKIE = String.raw`
        _.-"""""-._
      .'  o    *   '.
     /   *   o   .   \
    |  .   ()    o  * |
    |   o    *  .     |
     \  *  .   o   * /
      '.   o   *   .'
        '-._____.-'
`;

let greeted = false;
function greetSnoopers() {
  if (greeted) return;
  greeted = true;
  console.log("%cSanta sees you snooping. 🎅", "font: bold 20px Georgia, serif; color: #c8102e;");
  console.log(`%c${CONSOLE_COOKIE}`, "font-family: monospace; color: #b5651d;");
  console.log("%cWhile you're here: try the Konami code. Or visit /secrets if you give up.", "color: #1f7a3a;");
}

/** Global Easter eggs: console note, Konami rain, Shift sprinkles, right-click, tooltips, shake, tilt, Santa flyover. */
export function Eggs() {
  const [ginger, setGinger] = useState<{ x: number; y: number } | null>(null);
  const [flying, setFlying] = useState(0);
  const [motion, setMotion] = useState(() => {
    initMotion();
    return motionOn();
  });

  useEffect(() => {
    greetSnoopers();
    const offMotion = onMotionChange(() => setMotion(motionOn()));

    // Konami code: keys on a computer; swipes and two taps on a phone.
    let progress = 0;
    const feed = (step: string | null) => {
      if (!step) return;
      const r = konamiStep(progress, step);
      progress = r.progress;
      if (r.done) {
        track("egg_konami");
        cookieRain();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      feed(keyToStep(e.key));
      if (e.key === "Shift") setGinger(null);
    };
    let start: { x: number; y: number; t: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const swipe = swipeToStep(dx, dy);
      // After the 8 swipes, two quick taps count as B then A.
      feed(swipe ?? (Date.now() - start.t < 400 ? (progress === 8 ? "b" : progress === 9 ? "a" : "tap") : null));
      start = null;
    };

    // Shift + mouse: gingerbread cursor and a sprinkle trail.
    const onMove = (e: MouseEvent) => {
      if (e.shiftKey && !prefersReducedMotion()) {
        setGinger({ x: e.clientX, y: e.clientY });
        track("egg_sprinkles");
        sprinkleTrail(e.clientX, e.clientY);
      } else setGinger((g) => (g ? null : g));
    };
    const onKeyUp = (e: KeyboardEvent) => e.key === "Shift" && setGinger(null);

    let lastTouch = false;
    // Right-click a cookie: no menu, just Grandpa's claim.
    const onContext = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest?.(".photo, [data-ingredients], .podium-card, .cookie")) return;
      e.preventDefault();
      // On a phone a long press opens this menu too: that press is a bite, not a grab.
      if (lastTouch) return;
      track("egg_grandpa");
      bubble(e.clientX, e.clientY, "Hands off, that one's for Grandpa.");
    };

    // Hover a cookie name: its (fake) ingredients.
    let tip: HTMLDivElement | null = null;
    const onOver = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.("[data-ingredients]") as HTMLElement | null;
      if (!el) return;
      track("egg_ingredients");
      tip?.remove();
      tip = document.createElement("div");
      tip.className = "egg-tip";
      tip.setAttribute("role", "tooltip");
      tip.textContent = `Ingredients: ${el.dataset.ingredients}`;
      document.body.appendChild(tip);
      const r = el.getBoundingClientRect();
      const w = tip.offsetWidth;
      tip.style.setProperty("left", `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`);
      tip.style.setProperty("top", `${r.top - tip.offsetHeight - 8 < 8 ? r.bottom + 8 : r.top - tip.offsetHeight - 8}px`);
      const leave = () => {
        tip?.remove();
        tip = null;
        el.removeEventListener("mouseleave", leave);
      };
      el.addEventListener("mouseleave", leave);
    };
    const onScroll = () => {
      tip?.remove();
      tip = null;
    };

    // Long-press a cookie photo: a bite. Three bites, then just crumbs. (Comes back on reload.)
    let hold: { el: HTMLElement; x: number; y: number; timer: number } | null = null;
    let ate = false;
    const onDown = (e: PointerEvent) => {
      lastTouch = e.pointerType !== "mouse";
      const el = (e.target as HTMLElement | null)?.closest?.(".photo") as HTMLElement | null;
      if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;
      const timer = window.setTimeout(() => {
        const n = Math.min(4, Number(el.dataset.bites ?? 0) + 1);
        el.dataset.bites = String(n);
        track("egg_bite");
        el.classList.remove("bitten-1", "bitten-2", "bitten-3", "bitten-4");
        el.classList.add(`bitten-${n}`);
        if (n === 4) bubble(e.clientX, e.clientY, "Only crumbs left. Who did this?");
        navigator.vibrate?.(30);
        ate = true;
        hold = null;
      }, 550);
      hold = { el, x: e.clientX, y: e.clientY, timer };
    };
    const cancelHold = () => {
      if (hold) window.clearTimeout(hold.timer);
      hold = null;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) cancelHold();
    };
    // A bite isn't a tap: don't open the big photo afterwards.
    const onClick = (e: MouseEvent) => {
      if (!ate) return;
      ate = false;
      e.preventDefault();
      e.stopPropagation();
    };

    const onSanta = () => {
      track("egg_santa");
      setFlying((n) => n + 1);
      music.hoHoHoOnce();
    };

    const hover = window.matchMedia("(hover: hover)").matches;
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("contextmenu", onContext);
    if (hover) document.addEventListener("mouseover", onOver);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener(SANTA_EVENT, onSanta);
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerup", cancelHold, { passive: true });
    document.addEventListener("pointercancel", cancelHold, { passive: true });
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", cancelHold);
      document.removeEventListener("pointercancel", cancelHold);
      document.removeEventListener("click", onClick, true);
      void offMotion();
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("mouseover", onOver);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener(SANTA_EVENT, onSanta);
    };
  }, []);

  useEffect(() => {
    if (!motion) return;
    return watchShake(() => {
      track("egg_shake");
      crumble();
    });
  }, [motion]);

  useEffect(() => {
    document.documentElement.classList.toggle("egg-ginger", !!ginger);
  }, [ginger]);

  return (
    <>
      <MidnightSky />
      {ginger && (
        <div className="egg-ginger-cursor" style={{ transform: `translate(${ginger.x - 4}px, ${ginger.y - 2}px)` }}>
          <Pixels rows={GINGER} colors={GINGER_COLORS} px={3} />
        </div>
      )}
      {flying > 0 && (
        <div key={flying} className="egg-flyover" aria-hidden="true" onAnimationEnd={() => setFlying(0)}>
          <Pixels rows={SLEIGH} colors={SLEIGH_COLORS} px={5} />
          <span className="egg-flyover-ho">Ho, ho, ho!</span>
        </div>
      )}
      {motion && !prefersReducedMotion() && <TiltLayer />}
    </>
  );
}

/** Dark mode is "Midnight Santa": stars come out and a tiny sleigh crosses the sky now and then. */
function MidnightSky() {
  return (
    <>
      <div className="midnight-sky" aria-hidden="true">
        <div className="midnight-stars" />
      </div>
      <div className="midnight-sleigh" aria-hidden="true">
        <Pixels rows={SLEIGH} colors={SILHOUETTE} px={2} />
      </div>
    </>
  );
}

/** Tilt the phone: sprinkles and snow slide to the low side, and the milk sloshes. */
function TiltLayer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const milk = useRef<SVGGElement>(null);
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      c.width = window.innerWidth * dpr;
      c.height = window.innerHeight * dpr;
    };
    resize();
    window.addEventListener("resize", resize);
    const colors = ["#e63946", "#2a9d8f", "#f4c430", "#ff7eb6", "#8ac926", "#ffffff"];
    const bits = Array.from({ length: 46 }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight * 0.4,
      vx: 0,
      vy: 0,
      snow: i % 3 === 0,
      color: colors[i % colors.length]!,
      rot: Math.random() * Math.PI,
    }));
    let g = { x: 0, y: 0.6 };
    let angle = 0;
    let spin = 0;
    const off = watchTilt((gx, gy) => (g = { x: gx, y: gy }));
    let raf = 0;
    const step = () => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (const b of bits) {
        const k = b.snow ? 0.12 : 0.3;
        b.vx = (b.vx + g.x * k) * 0.95;
        b.vy = (b.vy + g.y * k) * 0.95;
        b.x += b.vx;
        b.y += b.vy;
        if (b.x < 3 || b.x > W - 3) {
          b.x = Math.max(3, Math.min(W - 3, b.x));
          b.vx = 0;
        }
        if (b.y < 3 || b.y > H - 3) {
          b.y = Math.max(3, Math.min(H - 3, b.y));
          b.vy = 0;
        }
        b.rot += b.vx * 0.05;
        ctx.save();
        ctx.translate(b.x, b.y);
        if (b.snow) {
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.rotate(b.rot);
          ctx.fillStyle = b.color;
          ctx.fillRect(-4, -1.2, 8, 2.4);
        }
        ctx.restore();
      }
      // Milk stays level: a little spring toward the opposite of the tilt, so it sloshes.
      const target = Math.max(-35, Math.min(35, (-Math.atan2(g.x, Math.max(0.2, g.y)) * 180) / Math.PI));
      spin = (spin + (target - angle) * 0.08) * 0.88;
      angle += spin;
      milk.current?.setAttribute("transform", `rotate(${angle.toFixed(1)} 20 30)`);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      off();
      window.removeEventListener("resize", resize);
    };
  }, []);
  return (
    <>
      <canvas ref={canvas} className="egg-tilt" aria-hidden="true" />
      <svg className="egg-milk" viewBox="0 0 40 50" width="40" height="50" aria-hidden="true">
        <defs>
          <clipPath id="milk-glass">
            <path d="M6 4h28l-3 42H9z" />
          </clipPath>
        </defs>
        <g clipPath="url(#milk-glass)">
          <g ref={milk}>
            <rect x="-20" y="22" width="80" height="60" fill="#fdfcf7" />
            <ellipse cx="20" cy="22" rx="30" ry="2" fill="#ffffff" />
          </g>
        </g>
        <path d="M6 4h28l-3 42H9z" fill="none" stroke="rgba(180,200,220,0.9)" strokeWidth="2" />
      </svg>
    </>
  );
}

/**
 * Christmas Eve, Christmas and after-Christmas lines across the top (Pacific time).
 * Anyone on the site when the clock strikes midnight on Christmas gets Jingle Bells, a big
 * "Merry Christmas!" and a cookie shower. Preview it with ?christmas=now.
 */
export function SeasonBanner() {
  const [line, setLine] = useState(() => seasonalLine(eggNow()));
  const [party, setParty] = useState(false);
  useEffect(() => {
    let prev = pacificYmd(eggNow());
    const celebrate = () => {
      setParty(true);
      music.jingleBells();
      cookieRain(6000);
      window.setTimeout(() => setParty(false), 9000);
    };
    const t = window.setInterval(() => {
      const now = eggNow();
      const cur = pacificYmd(now);
      if (cur.m === 12 && cur.d === 25 && !(prev.m === 12 && prev.d === 25)) celebrate();
      prev = cur;
      setLine(seasonalLine(now));
    }, 5000);
    const preview = new URLSearchParams(location.search).get("christmas") === "now" ? window.setTimeout(celebrate, 1500) : 0;
    return () => {
      window.clearInterval(t);
      window.clearTimeout(preview);
    };
  }, []);
  return (
    <>
      {line && (
        <p className="season-banner" role="note">
          {line}
        </p>
      )}
      {party && (
        <div className="christmas-party" role="status" onClick={() => setParty(false)}>
          <p>Merry Christmas!</p>
          <span>from the Reed Christmas Cookie Thing</span>
        </div>
      )}
    </>
  );
}

/** Data attribute for a cookie name, so hovering it shows a fake ingredient list. */
export const ingredients = (name: string) => ({ "data-ingredients": fakeIngredients(name) });

/** The footer's hidden things: a tiny cookie (game), the soup clock, shake and tilt, and a link to /secrets. */
export const OPEN_CATCH = "cookie:catch";

export function FooterEggs() {
  const [game, setGame] = useState(false);
  const [clock, setClock] = useState(false);
  useEffect(() => {
    // The site menu and /secrets open the same game.
    const open = () => setGame(true);
    window.addEventListener(OPEN_CATCH, open);
    return () => window.removeEventListener(OPEN_CATCH, open);
  }, []);
  const [, tick] = useState(0);
  const [motion, setMotion] = useState(motionOn());
  const supported = motionSupported();
  useEffect(() => {
    const off = onMotionChange(() => setMotion(motionOn()));
    return () => void off();
  }, []);
  useEffect(() => {
    if (!clock) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [clock]);
  const cd = soupCountdown(eggNow());
  return (
    <>
      <span className="foot-eggs">
        <button type="button" className="egg-btn egg-cookie-btn" aria-label="Secret cookie game" title="?" onClick={() => {
            track("egg_catch");
            setGame(true);
          }}>
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <circle cx="10" cy="10" r="9" fill="#d99a4e" />
            <circle cx="7" cy="7" r="1.6" fill="#4e2c16" />
            <circle cx="13" cy="9" r="1.4" fill="#4e2c16" />
            <circle cx="9" cy="13" r="1.5" fill="#4e2c16" />
          </svg>
        </button>
        <button type="button" className="egg-btn egg-clock-btn" aria-expanded={clock} aria-label="Soup countdown" title="?" onClick={() => setClock(!clock)}>
          🥣
        </button>
        {supported && (
          <button
            type="button"
            className={`egg-btn egg-motion-btn${motion ? " on" : ""}`}
            aria-pressed={motion}
            onClick={() => (motion ? disableMotion() : void enableMotion())}
          >
            📳 Shake &amp; tilt {motion ? "on" : "off"}
          </button>
        )}
        <a className="egg-secrets-link" href="/secrets" aria-label="Secrets">
          ✦
        </a>
      </span>
      {clock && (
        <p className="soup-clock" role="status">
          {cd.kind === "soup"
            ? "🥣 French onion soup is on!"
            : `🥣 French onion soup in ${cd.days}d ${String(cd.hours).padStart(2, "0")}h ${String(cd.minutes).padStart(2, "0")}m ${String(cd.seconds).padStart(2, "0")}s`}
        </p>
      )}
      <p className="print-joke">Why are you printing this? Just eat the cookies.</p>
      {game && <CookieCatch onClose={() => setGame(false)} />}
    </>
  );
}
