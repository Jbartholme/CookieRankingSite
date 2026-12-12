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
