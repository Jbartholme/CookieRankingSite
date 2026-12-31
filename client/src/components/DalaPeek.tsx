import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
// Little hidden Dala horses (the painted Swedish wooden horse) that peek out from behind
// pieces of the page now and then. Pure decoration: hidden from screen readers, no clicks needed.
//
// A clip box sits against an edge of its parent (which must be position: relative); the horse
// inside slides out past that edge and ducks back. CSS does the motion (see .dala in styles.css).

const ART = [
  "............RR....",
  "...........RRRR...",
  "..........RRWRRR..",
  ".........RRRRRRRR.",
  "........RRRR..RRR.",
  "..R....RRRR.......",
  ".RRRRRRRRRR.......",
  "RRRYYYYYYRR.......",
  "RRYGBYBGYRR.......",
  ".RRYYYYYYRR.......",
  "..RRRRRRRRR.......",
  "..RRR...RRR.......",
  "..RR.....RR.......",
  "..RR.....RR.......",
];
const COLORS: Record<string, string> = { R: "#c8102e", Y: "#f4c430", G: "#2e8b3d", B: "#2456b5", W: "#ffffff" };

const RECTS = ART.flatMap((row, y) =>
  [...row].flatMap((c, x) => (COLORS[c] ? [{ x, y, fill: COLORS[c]! }] : [])),
);

export function DalaHorse() {
  return (
    <svg viewBox="0 0 18 14" width="48" height="37" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {RECTS.map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width="1.02" height="1.02" fill={r.fill} />
      ))}
    </svg>
  );
}

/**
 * from: which edge of the parent the horse peeks past.
 * delay: one of three timings, so horses on the same page don't move together.
 * spot: a modifier class that places the box along that edge.
 */
export function DalaPeek({ from, delay = 1, spot }: { from: "top" | "left" | "right"; delay?: 1 | 2 | 3; spot?: string }) {
  return (
    <span className={`dala dala-${from} dala-d${delay}${spot ? ` ${spot}` : ""}`} aria-hidden="true">
      <span className="dala-horse">
        <DalaHorse />
      </span>
    </span>
  );
}

/**
 * Below the header: every so often a Dala horse pops up from the bottom edge of a random cookie
 * photo that's on screen, looks around for a moment, and ducks back down. It only covers the photo
 * (never the Top/Bottom buttons) and takes no clicks. Off with reduced motion.
 */
export function DalaPopper() {
  const [spot, setSpot] = useState<{ top: number; left: number; key: number } | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let below = false;
    let timer = 0;
    const band = document.querySelector(".band");
    const io = new IntersectionObserver(([e]) => {
      below = !e?.isIntersecting;
    });
    if (band) io.observe(band);
    const tick = () => {
      if (below && !document.hidden) {
        const photos = [...document.querySelectorAll<HTMLElement>(".cookie .photo")].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.top > 40 && r.bottom < window.innerHeight - 90 && r.width > 80;
        });
        const el = photos[Math.floor(Math.random() * photos.length)];
        if (el) {
          const r = el.getBoundingClientRect();
          setSpot({ top: r.bottom + window.scrollY - 37, left: r.left + window.scrollX + 8 + Math.random() * (r.width - 64), key: Date.now() });
          window.setTimeout(() => setSpot(null), 3400);
        }
      }
      timer = window.setTimeout(tick, 6000 + Math.random() * 8000);
    };
    timer = window.setTimeout(tick, 4000);
    return () => {
      window.clearTimeout(timer);
      io.disconnect();
    };
  }, []);

  if (!spot) return null;
  return createPortal(
    <span key={spot.key} className="dala dala-pop" aria-hidden="true" ref={(el) => el?.style.setProperty("translate", `${spot.left}px ${spot.top}px`)}>
      <span className="dala-horse">
        <DalaHorse />
      </span>
    </span>,
    document.body,
  );
}
