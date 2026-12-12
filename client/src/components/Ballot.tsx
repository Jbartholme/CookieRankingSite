import { useEffect, useMemo, useState } from "react";
import { CLASSIC_PICKS, type Choice, type ContestDto, type CookieDto } from "../../../src/shared/types";
import { displayNameError } from "../../../src/shared/normalize";
import { pacificDateTime } from "../time";
import { music } from "../audio";
import { Photo } from "./Photo";
import { ReindeerChase } from "./ReindeerChase";

type Tab = "all" | "classic" | "newcomer";

const GROUPS = {
  classic: { title: "Classics", rule: `Tap Top on ${CLASSIC_PICKS} and Bottom on ${CLASSIC_PICKS}`, a: "top", b: "bottom", aLabel: "Top", bLabel: "Bottom" },
  newcomer: { title: "Newcomers", rule: "Keep or Trash each one", a: "keep", b: "trash", aLabel: "Keep", bLabel: "Trash" },
} as const;

export interface BallotProps {
  contest: ContestDto;
  picks: Record<string, Choice>;
  name: string;
  editingName: string | null;
  busy: boolean;
  error: string | null;
  onPicks: (p: Record<string, Choice>) => void;
  onName: (n: string) => void;
  onSend: () => void;
  onAlreadyVoted: () => void;
  onShowResults: (() => void) | null;
  onCancelEdit: (() => void) | null;
}

export function Ballot(props: BallotProps) {
  const { contest, picks, name } = props;
  const closed = contest.status === "closed";
  const [tab, setTab] = useState<Tab>("all");
  const [hint, setHint] = useState<string | null>(null);
  const [zoom, setZoom] = useState<CookieDto | null>(null);

  const classics = useMemo(() => contest.cookies.filter((c) => c.grp === "classic"), [contest]);
  const newcomers = useMemo(() => contest.cookies.filter((c) => c.grp === "newcomer"), [contest]);
  const count = (choice: Choice) => Object.values(picks).filter((p) => p === choice).length;
  const top = count("top");
  const bottom = count("bottom");
  const rated = newcomers.filter((c) => picks[c.id]).length;
  const nameErr = displayNameError(name);
  const complete = top === CLASSIC_PICKS && bottom === CLASSIC_PICKS && rated === newcomers.length;

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [zoom]);

  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(null), 3500);
    return () => window.clearTimeout(t);
  }, [hint]);

  function toggle(cookie: CookieDto, choice: Choice) {
    if (closed) return;
    music.unlock(); // first tap starts the music (browsers block autoplay)
    const next = { ...picks };
    if (next[cookie.id] === choice) {
      delete next[cookie.id];
    } else {
      if (cookie.grp === "classic" && count(choice) >= CLASSIC_PICKS) {
        setHint(`You already have ${CLASSIC_PICKS} on ${choice === "top" ? "Top" : "Bottom"}. Tap one of them again to take it off first.`);
        return;
      }
      next[cookie.id] = choice;
    }
    props.onPicks(next);
  }

  const missing: string[] = [];
  if (top < CLASSIC_PICKS) missing.push(`${CLASSIC_PICKS - top} more Top`);
  if (bottom < CLASSIC_PICKS) missing.push(`${CLASSIC_PICKS - bottom} more Bottom`);
  if (rated < newcomers.length) missing.push(`${newcomers.length - rated} newcomer${newcomers.length - rated === 1 ? "" : "s"} to rate`);
  if (nameErr) missing.push("your name");

  const status = closed
    ? "Voting has closed."
    : props.error ?? hint ?? (missing.length ? `Still to do: ${missing.join(", ")}.` : "All set. Tap Send when you're ready.");

  const groups: ("classic" | "newcomer")[] = tab === "all" ? ["classic", "newcomer"] : [tab];

  return (
    <>
      <header className="band">
        <div className="band-inner">
          <p className="eyebrow">{contest.title}</p>
          <h1>Pick your favorite Christmas cookies</h1>
          <p className="lede">
            {closed ? "Voting has closed. Thanks for playing!" : `Voting closes ${pacificDateTime(contest.closesAt)}.`}
          </p>
        </div>
        <ReindeerChase />
      </header>

      <main className="wrap ballot-wrap" id="main">
        {props.editingName && (
          <div className="notice">
            Changing <strong>{props.editingName}</strong>&rsquo;s votes.{" "}
            {props.onCancelEdit && (
              <button type="button" className="link" onClick={props.onCancelEdit}>
                Cancel
              </button>
            )}
          </div>
        )}
        {closed && props.onShowResults && (
          <div className="notice">
            Voting has closed.{" "}
            <button type="button" className="link" onClick={props.onShowResults}>
              See the final results
            </button>
          </div>
        )}

        <ol className="steps">
          <li><b>1</b><span>Browse the plate. Tap a photo to see it bigger.</span></li>
          <li><b>2</b><span>Classics: tap Top on your {CLASSIC_PICKS} favorites and Bottom on your {CLASSIC_PICKS} least favorites.</span></li>
          <li><b>3</b><span>Newcomers: tap Keep or Trash on each one.</span></li>
          <li><b>4</b><span>Type your name and tap Send.</span></li>
        </ol>

        <div className="tabs" role="tablist" aria-label="Cookie groups">
          {(
            [
              ["all", "All cookies"],
              ["classic", "Classics"],
              ["newcomer", "Newcomers"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" className="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        {groups.map((g) => {
          const list = g === "classic" ? classics : newcomers;
          const meta = GROUPS[g];
          return (
            <section key={g} aria-labelledby={`h-${g}`}>
              <h2 className="section-label" id={`h-${g}`}>
                {meta.title} · {list.length} cookies · {meta.rule}
              </h2>
              <div className="grid">
                {list.map((c) => {
                  const state = picks[c.id] ?? "";
                  return (
                    <article key={c.id} className="cookie" data-state={state}>
                      <Photo cookie={c} onOpen={() => setZoom(c)} />
                      <div className="label">
                        <h3>{c.name}</h3>
                        {c.description && <p className="desc">{c.description}</p>}
                      </div>
                      <div className="choices">
                        <button
                          type="button"
                          className="ch a"
                          aria-pressed={state === meta.a}
                          aria-label={`${meta.aLabel}: ${c.name}`}
                          disabled={closed}
                          onClick={() => toggle(c, meta.a)}
                        >
                          {meta.aLabel}
                        </button>
                        <button
                          type="button"
                          className="ch b"
                          aria-pressed={state === meta.b}
                          aria-label={`${meta.bLabel}: ${c.name}`}
                          disabled={closed}
                          onClick={() => toggle(c, meta.b)}
                        >
                          {meta.bLabel}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}

        <p className="already">
          <button type="button" className="link" onClick={props.onAlreadyVoted}>
            I already voted
          </button>
          {props.onShowResults && !closed && (
            <>
              {" · "}
              <button type="button" className="link" onClick={props.onShowResults}>
                Back to results
              </button>
            </>
          )}
        </p>
      </main>

      {!closed && (
        <div className="bar">
          <div className="bar-inner">
            <div className="progress" aria-hidden="true">
              <span className={`chip${top === CLASSIC_PICKS ? " done" : ""}`}>Top {top}/{CLASSIC_PICKS}</span>
              <span className={`chip${bottom === CLASSIC_PICKS ? " done" : ""}`}>Bottom {bottom}/{CLASSIC_PICKS}</span>
              <span className={`chip${rated === newcomers.length ? " done" : ""}`}>Newcomers {rated}/{newcomers.length}</span>
            </div>
            <form
              className="send-row"
              onSubmit={(e) => {
                e.preventDefault();
                music.unlock();
                if (complete && !nameErr && !props.busy) props.onSend();
              }}
            >
              <input
                id="name"
                type="text"
                placeholder="Your name"
                autoComplete="name"
                maxLength={40}
                aria-label="Your name"
                value={name}
                onChange={(e) => props.onName(e.target.value)}
              />
              <button className="vote" type="submit" disabled={!complete || !!nameErr || props.busy}>
                {props.busy ? "Sending…" : props.editingName ? "Save my changes" : "Send my votes"}
              </button>
            </form>
            <p className={`hint${props.error ? " error" : ""}`} role="status" aria-live="polite">
              {status}
            </p>
          </div>
        </div>
      )}

      {zoom && (
        <div className="box" role="dialog" aria-modal="true" aria-label={`Photo of ${zoom.name}`} onClick={(e) => e.target === e.currentTarget && setZoom(null)}>
          <div className="box-card">
            <Photo cookie={zoom} large />
            <div className="box-cap">
              <strong>{zoom.name}</strong>
              <button type="button" className="box-close" autoFocus onClick={() => setZoom(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
