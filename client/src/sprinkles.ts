import { prefersReducedMotion } from "./storage";

// Frankie's sprinkle cookies: the ones she makes with her grandma, covered in sprinkles.
// Picking one as a favorite (Top for a classic, Keep for a newcomer) pops sprinkles out of the
// button, and a ballot with one picked that way unlocks a little achievement from Frankie.
export const SPRINKLE_COOKIES = new Set(["Spritz", "Rock-a-byes (Krokta)", "Sugar Cutouts", "Scotch Shortbread", "Cornflake Clusters"]);

// Swedish and Norwegian cookies on the list. A Top made only of these earns "Scandinavian Lover".
export const SCANDI_COOKIES = new Set(["Krumkake", "Rock-a-byes (Krokta)", "Rosettes", "Sandbakkels", "Spritz", "Havreflarn"]);

const COLORS = ["#e63946", "#2a9d8f", "#f4c430", "#457b9d", "#ff7eb6", "#ffffff", "#8ac926"];

/** A burst of sprinkles flying out of an element (e.g. the Top button just tapped). */
export function sprinkleBurst(from: Element, count = 26) {
  if (prefersReducedMotion()) return;
  const r = from.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const layer = document.createElement("div");
  layer.className = "sprinkle-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    s.className = "sprinkle";
    s.style.setProperty("background", COLORS[i % COLORS.length]!);
    s.style.setProperty("left", `${cx}px`);
    s.style.setProperty("top", `${cy}px`);
    layer.appendChild(s);
    const angle = Math.random() * Math.PI * 2;
    const dist = 40 + Math.random() * 70;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 30;
    const spin = (Math.random() - 0.5) * 720;
    s.animate(
      [
        { transform: `translate(-50%, -50%) rotate(0deg)`, opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${spin}deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + ${dx * 1.1}px), calc(-50% + ${dy + 60}px)) rotate(${spin * 1.3}deg)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 400, easing: "cubic-bezier(.2,.7,.4,1)", fill: "forwards" },
    );
  }
  window.setTimeout(() => layer.remove(), 1500);
}
