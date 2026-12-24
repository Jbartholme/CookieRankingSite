import { useEffect, useRef, useState } from "react";
import { eggNow, soupCountdown } from "../eggs/dates";
import { RUN_READY, startRun } from "../gameBus";
import { OPEN_CATCH } from "./Eggs";
import { CreditsDialog } from "./SecretCredits";

// The site menu: a little hamburger on the left edge that collects what used to hide in the footer
// (pages, the games, the credits). The secret /FMK game is deliberately NOT in here.
export function SiteMenu() {
  const [open, setOpen] = useState(false);
  const [credits, setCredits] = useState(false);
  const [, tick] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    panel.current?.querySelector<HTMLElement>("a, button")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      window.clearInterval(t);
    };
  }, [open]);

  const here = location.pathname.replace(/\/$/, "") || "/";
  const canRun = RUN_READY.on || here !== "/";
  const cd = soupCountdown(eggNow());
  const close = () => setOpen(false);
  const page = (href: string, label: string, note?: string) => (
    <li>
      <a href={href} aria-current={here === href ? "page" : undefined} onClick={close}>
        {label}
        {note && <small>{note}</small>}
      </a>
    </li>
  );
  const game = (label: string, note: string, run: () => void) => (
    <li>
      <button
        type="button"
        onClick={() => {
          close();
          run();
        }}
      >
        {label}
        <small>{note}</small>
      </button>
    </li>
  );

  return (
    <>
      <button ref={button} type="button" className="menu-btn no-print" aria-expanded={open} aria-controls="site-menu" aria-label="Open the menu" onClick={() => setOpen(true)}>
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>
      {open && (
        <div className="menu-back no-print" onClick={(e) => e.target === e.currentTarget && close()}>
          <nav className="menu-panel" id="site-menu" aria-label="Site menu" ref={panel}>
            <div className="menu-head">
              <h2>The Cookie Thing</h2>
              <button type="button" className="box-close" onClick={close}>
                Close
              </button>
            </div>
            <h3>Pages</h3>
            <ul>
              {page("/", "Cookie lists", "Vote and see the results")}
              {page("/votes", "Who voted for what")}
              {page("/achievements", "Who unlocked what")}
              {page("/print", "Printable QR page")}
            </ul>
            <h3>Games</h3>
            <ul>
              {game("🎯 Cookie Catch", "Catch falling cookies on a plate", () => window.dispatchEvent(new Event(OPEN_CATCH)))}
              {canRun && game("🦌 Reindeer Run", "Three modes and a family leaderboard", startRun)}
            </ul>
            <p className="menu-soup" role="status">
              {cd.kind === "soup"
                ? "🥣 French onion soup is on!"
                : `🥣 French onion soup in ${cd.days}d ${String(cd.hours).padStart(2, "0")}h ${String(cd.minutes).padStart(2, "0")}m ${String(cd.seconds).padStart(2, "0")}s`}
            </p>
            <h3>More</h3>
            <ul>
              {page("/secrets", "Secrets", "Every hidden surprise on the site")}
              {game("🎞️ Secret credits", "Who made this happen", () => setCredits(true))}
              {page("/audio/CREDITS.md", "Music credits")}
            </ul>
          </nav>
        </div>
      )}
      {credits && <CreditsDialog onClose={() => setCredits(false)} />}
    </>
  );
}
