import { prefersReducedMotion } from "../storage";

// Little DOM effects for the Easter eggs: cookie rain, sprinkle trail, crumble, a speech bubble.
// Everything draws on fixed layers that ignore taps, and cleans itself up.

export const XMAS = ["#c8102e", "#1f7a3a", "#e0b25a", "#ffffff", "#2a9d8f"];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;

function layer(cls: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `egg-layer ${cls}`;
  el.setAttribute("aria-hidden", "true");
  document.body.appendChild(el);
  return el;
}

const SHAPES: Record<string, (c: string) => string> = {
  cookie: () =>
    `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="#d99a4e" stroke="#b06d2a" stroke-width="1.2"/><circle cx="7" cy="7" r="1.6" fill="#4e2c16"/><circle cx="13" cy="8" r="1.4" fill="#4e2c16"/><circle cx="9" cy="13" r="1.5" fill="#4e2c16"/><circle cx="14" cy="13" r="1.1" fill="#4e2c16"/></svg>`,
  star: () => `<svg viewBox="0 0 20 20"><path d="M10 1l2.6 5.6 6.1.7-4.5 4.2 1.2 6L10 14.6 4.6 17.5l1.2-6L1.3 7.3l6.1-.7z" fill="#e0b25a"/></svg>`,
  tree: () => `<svg viewBox="0 0 20 20"><path d="M10 1l5 6h-2.5l4 5h-3l4 5H2.5l4-5h-3l4-5H5z" fill="#1f7a3a"/><rect x="8.5" y="17" width="3" height="3" fill="#7a4a2a"/><circle cx="9" cy="9" r="1" fill="#c8102e"/><circle cx="12" cy="13" r="1" fill="#e0b25a"/></svg>`,
  cane: () =>
    `<svg viewBox="0 0 20 20"><path d="M7 19V7a4 4 0 0 1 8 0" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M7 19V7a4 4 0 0 1 8 0" fill="none" stroke="#c8102e" stroke-width="3.4" stroke-linecap="round" stroke-dasharray="2.2 2.2"/></svg>`,
  flake: (c) =>
    `<svg viewBox="0 0 20 20"><g stroke="${c}" stroke-width="1.6" stroke-linecap="round"><path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9"/></g></svg>`,
  sprinkle: (c) => `<svg viewBox="0 0 20 20"><rect x="8" y="2" width="4" height="16" rx="2" fill="${c}"/></svg>`,
};

/** Konami code: it rains cookies and Christmas sprinkles (stars, trees, candy canes, snowflakes). */
export function cookieRain(durationMs = 4500) {
  const reduced = prefersReducedMotion();
  const el = layer("egg-rain");
  const kinds = ["cookie", "cookie", "cookie", "star", "tree", "cane", "flake", "sprinkle", "sprinkle", "sprinkle"];
  const count = reduced ? 24 : Math.min(140, Math.round(window.innerWidth / 6));
  for (let i = 0; i < count; i++) {
    const kind = pick(kinds);
    const s = document.createElement("span");
    s.className = `egg-piece egg-${kind}`;
    s.innerHTML = SHAPES[kind]!(pick(XMAS.filter((c) => c !== "#ffffff" || kind !== "sprinkle") ));
    const size = kind === "sprinkle" ? rand(10, 16) : kind === "cookie" ? rand(22, 40) : rand(16, 28);
    s.style.setProperty("width", `${size}px`);
    s.style.setProperty("height", `${size}px`);
    s.style.setProperty("left", `${rand(-2, 100)}vw`);
    el.appendChild(s);
    if (reduced) {
      s.style.setProperty("top", `${rand(5, 90)}vh`);
      s.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2500, fill: "forwards" });
      continue;
    }
    const sway = rand(-60, 60);
    const spin = rand(-540, 540);
    s.animate(
      [
        { transform: `translate(0, -60px) rotate(0deg)` },
        { transform: `translate(${sway}px, 50vh) rotate(${spin / 2}deg)`, offset: 0.5 },
        { transform: `translate(${-sway / 2}px, calc(100vh + 60px)) rotate(${spin}deg)` },
      ],
      { duration: rand(2200, 3800), delay: rand(0, durationMs - 2000), easing: "cubic-bezier(.35,0,.65,1)", fill: "both" },
    );
  }
  window.setTimeout(() => el.remove(), durationMs + 2500);
}

let trailLayer: HTMLDivElement | null = null;
let lastTrail = 0;
/** Shift + mouse: a sprinkle drops off the cursor. */
export function sprinkleTrail(x: number, y: number) {
  if (prefersReducedMotion()) return;
  const now = performance.now();
  if (now - lastTrail < 18) return;
  lastTrail = now;
  if (!trailLayer || !trailLayer.isConnected) trailLayer = layer("egg-trail");
  const s = document.createElement("span");
  s.className = "sprinkle egg-trail-bit";
  s.style.setProperty("background", pick(["#e63946", "#2a9d8f", "#f4c430", "#ff7eb6", "#ffffff", "#8ac926", "#457b9d"]));
  s.style.setProperty("left", `${x + rand(-6, 6)}px`);
  s.style.setProperty("top", `${y + rand(4, 12)}px`);
  trailLayer.appendChild(s);
  const a = s.animate(
    [
      { transform: `translate(-50%,-50%) rotate(${rand(0, 180)}deg)`, opacity: 1 },
      { transform: `translate(calc(-50% + ${rand(-14, 14)}px), calc(-50% + ${rand(30, 60)}px)) rotate(${rand(180, 540)}deg)`, opacity: 0 },
    ],
    { duration: rand(600, 1000), easing: "cubic-bezier(.3,.6,.6,1)", fill: "forwards" },
  );
  a.onfinish = () => s.remove();
}

/** A speech bubble at a point, gone after a moment ("Hands off, that one's for Grandpa."). */
export function bubble(x: number, y: number, text: string, ms = 2200) {
  document.querySelectorAll(".egg-bubble").forEach((b) => b.remove());
  const b = document.createElement("div");
  b.className = "egg-bubble";
  b.setAttribute("role", "status");
  b.textContent = text;
  document.body.appendChild(b);
  const w = b.offsetWidth;
  b.style.setProperty("left", `${Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2))}px`);
  b.style.setProperty("top", `${Math.max(8, y - b.offsetHeight - 14)}px`);
  window.setTimeout(() => b.classList.add("egg-bubble-out"), ms - 300);
  window.setTimeout(() => b.remove(), ms);
}

let crumbled = false;
/**
 * Shake to crumble: every cookie photo on screen falls off the page and piles up at the bottom.
 * Tap anywhere (or wait) and they jump back where they were.
 */
export function crumble() {
  if (crumbled) return;
  const photos = [...document.querySelectorAll<HTMLElement>(".photo")].filter((p) => {
    const r = p.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  });
  if (photos.length === 0) return;
  crumbled = true;
  const reduced = prefersReducedMotion();
  const el = layer("egg-crumble");
  const piles: number[] = new Array(Math.ceil(window.innerWidth / 20) + 1).fill(0);
  const clones: { c: HTMLElement; from: DOMRect }[] = [];
  for (const p of photos.slice(0, 40)) {
    const from = p.getBoundingClientRect();
    const c = p.cloneNode(true) as HTMLElement;
    c.classList.add("egg-fallen");
    c.removeAttribute("aria-label");
    c.style.setProperty("left", `${from.left}px`);
    c.style.setProperty("top", `${from.top}px`);
    c.style.setProperty("width", `${from.width}px`);
    c.style.setProperty("height", `${from.height}px`);
    el.appendChild(c);
    p.classList.add("egg-gone");
    // Land on the pile under it: shrink a bit so they stack up nicely.
    const size = Math.min(from.width, 72);
    const scale = size / from.width;
    const col = Math.max(0, Math.min(piles.length - 1, Math.round((from.left + from.width / 2) / 20)));
    const height = piles[col]!;
    for (let k = col - 1; k <= col + 1; k++) if (piles[k] !== undefined) piles[k] = height + size * 0.55;
    const toY = window.innerHeight - height - size - from.top - (from.height - size) / 2;
    const dx = rand(-30, 30);
    const spin = rand(-200, 200);
    clones.push({ c, from });
    c.animate(
      reduced
        ? [{ transform: "none" }, { transform: `translate(${dx}px, ${toY}px) scale(${scale}) rotate(${spin / 4}deg)` }]
        : [
            { transform: "none" },
            { transform: `translate(${dx * 0.3}px, -14px) rotate(${spin * 0.1}deg)`, offset: 0.12 },
            { transform: `translate(${dx}px, ${toY}px) scale(${scale}) rotate(${spin}deg)`, offset: 0.82, easing: "ease-out" },
            { transform: `translate(${dx}px, ${toY - 10}px) scale(${scale}) rotate(${spin}deg)`, offset: 0.91, easing: "ease-in" },
            { transform: `translate(${dx}px, ${toY}px) scale(${scale}) rotate(${spin}deg)` },
          ],
      { duration: reduced ? 1 : rand(900, 1400), delay: reduced ? 0 : rand(0, 300), easing: "cubic-bezier(.55,0,1,.45)", fill: "forwards" },
    );
  }
  const note = document.createElement("button");
  note.type = "button";
  note.className = "egg-crumble-note";
  note.textContent = "Oops, crumbs. Tap to put the cookies back.";
  document.body.appendChild(note);
  const restore = () => {
    window.clearTimeout(timer);
    note.remove();
    document.removeEventListener("pointerdown", restore, true);
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).onfinish = () => {
      el.remove();
      photos.forEach((p) => p.classList.remove("egg-gone"));
      crumbled = false;
    };
  };
  const timer = window.setTimeout(restore, 12000);
  window.setTimeout(() => document.addEventListener("pointerdown", restore, true), 600);
}
