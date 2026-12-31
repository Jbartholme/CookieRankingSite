import { track } from "../track";
import { useEffect, useState } from "react";
import { CREDITS } from "../credits";
import { Dialog } from "./Dialog";
import { sprinkleBurst } from "../sprinkles";

// Easter egg: a tiny pixel rolling pin hides in the footer. Tap it (or type "bake" anywhere)
// and the secret credits roll for the bakers and the cookie tasters.
const PIN = ["e..........e", "eeccccccccee", "eeccccccccee", "e..........e"];
const PIN_COLORS: Record<string, string> = { e: "#7a4a2a", c: "#e2c08d" };

/** The credits roll, shared by the footer rolling pin and the site menu. */
export function CreditsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="You found the secret credits!" onClose={onClose}>
      <div className="credits">
        <p className="credits-kicker">Starring</p>
        {CREDITS.map((s) => (
          <section key={s.title}>
            <h3>{s.title}</h3>
            <ul>{s.names.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
        ))}
        <p className="credits-end">No cookies were harmed in the making of this vote. (Okay, a lot were eaten.)</p>
      </div>
    </Dialog>
  );
}

export function SecretCredits() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      typed = (typed + e.key.toLowerCase()).slice(-4);
      if (typed === "bake") setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button
        type="button"
        className="secret-pin"
        aria-label="Secret"
        title="?"
        onClick={(e) => {
          sprinkleBurst(e.currentTarget, 18);
          track("egg_credits");
          setOpen(true);
        }}
      >
        <svg viewBox="0 0 12 4" width="36" height="12" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          {PIN.flatMap((row, y) => [...row].map((c, x) => (PIN_COLORS[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={PIN_COLORS[c]} /> : null)))}
        </svg>
      </button>
      {open && <CreditsDialog onClose={() => setOpen(false)} />}
    </>
  );
}
