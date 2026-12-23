import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CLASSIC_MIN, CLASSIC_PICKS, type Choice, type ContestDto, type CookieDto } from "../../../src/shared/types";
import { displayNameError } from "../../../src/shared/normalize";
import { pacificDateTime } from "../time";
import { music } from "../audio";
import { Photo } from "./Photo";
import { ingredients } from "./Eggs";
import { tapForSanta } from "../eggs/santa";
import { DalaPeek, DalaPopper } from "./DalaPeek";
import { SPRINKLE_COOKIES, sprinkleBurst } from "../sprinkles";
import { ReindeerChase } from "./ReindeerChase";

type Tab = "all" | "classic" | "newcomer";

// Wide screens get the ballot in a sticky side panel; phones get a one-line bar plus a finish sheet.
const WIDE = "(min-width: 1000px)";
export function useWide(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", fn);
      return () => m.removeEventListener("change", fn);
    },
    () => window.matchMedia(WIDE).matches,
  );
}

const GROUPS = {
  classic: { title: "Classics", rule: `Tap Top on ${CLASSIC_MIN} to ${CLASSIC_PICKS} and Bottom on ${CLASSIC_MIN} to ${CLASSIC_PICKS}`, a: "top", b: "bottom", aLabel: "Top", bLabel: "Bottom" },
  newcomer: { title: "Newcomers", rule: "Keep, Trash or NA each one", a: "keep", b: "trash", aLabel: "Keep", bLabel: "Trash" },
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
  const [sheet, setSheet] = useState(false);
  const wide = useWide();

  const classics = useMemo(() => contest.cookies.filter((c) => c.grp === "classic"), [contest]);
  const newcomers = useMemo(() => contest.cookies.filter((c) => c.grp === "newcomer"), [contest]);
  const count = (choice: Choice) => Object.values(picks).filter((p) => p === choice).length;
  const top = count("top");
  const bottom = count("bottom");
  // "Limited" newcomers weren't shipped to every household, so rating them is optional.
  const required = newcomers.filter((c) => !c.limited);
  const rated = required.filter((c) => picks[c.id]).length;
  const nameErr = displayNameError(name);
  const complete = top >= CLASSIC_MIN && top <= CLASSIC_PICKS && bottom >= CLASSIC_MIN && bottom <= CLASSIC_PICKS && rated === required.length;

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [zoom]);

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    document.addEventListener("keydown", onKey);
    document.getElementById("name")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet]);

  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(null), 3500);
    return () => window.clearTimeout(t);
  }, [hint]);

  function toggle(cookie: CookieDto, choice: Choice, button?: Element) {
    if (closed) return;
    music.unlock(); // first tap starts the music (browsers block autoplay)
    const next = { ...picks };
    if (next[cookie.id] === choice) {
      delete next[cookie.id];
    } else {
      if (cookie.grp === "classic" && count(choice) >= CLASSIC_PICKS) {
        setHint(`You already have ${CLASSIC_PICKS} on ${choice === "top" ? "Top" : "Bottom"}. That's the most. Tap one of them again to take it off first.`);
        return;
      }
      next[cookie.id] = choice;
      // Frankie's sprinkle cookies throw sprinkles when picked as a favorite (Top or Keep).
      if ((choice === "top" || choice === "keep") && button && SPRINKLE_COOKIES.has(cookie.name)) sprinkleBurst(button);
    }
    props.onPicks(next);
  }

  const missing: string[] = [];
  if (top < CLASSIC_MIN) missing.push(`${CLASSIC_MIN - top} more Top`);
  if (bottom < CLASSIC_MIN) missing.push(`${CLASSIC_MIN - bottom} more Bottom`);
  if (rated < required.length) missing.push(`${required.length - rated} newcomer${required.length - rated === 1 ? "" : "s"} to rate`);
  if (nameErr) missing.push("your name");

  const status = closed
    ? "Voting has closed."
    : props.error ?? hint ?? (missing.length ? `Still to do: ${missing.join(", ")}.` : "All set. Tap Send when you're ready.");

  const groups: ("classic" | "newcomer")[] = tab === "all" ? ["classic", "newcomer"] : [tab];

  const totalNeeded = CLASSIC_MIN * 2 + required.length;
  const done = Math.min(top, CLASSIC_MIN) + Math.min(bottom, CLASSIC_MIN) + rated;
  const pct = Math.round((done / Math.max(1, totalNeeded)) * 100);
  const sendLabel = props.busy ? "Sending…" : props.editingName ? "Save my changes" : "Send my votes";

  const counts = [
    { label: "Top", n: top, of: CLASSIC_PICKS, need: CLASSIC_MIN },
    { label: "Bottom", n: bottom, of: CLASSIC_PICKS, need: CLASSIC_MIN },
    { label: "Newcomers", n: rated, of: required.length, need: required.length },
  ];
  const meter = (
    <div className="meter" aria-hidden="true">
      <i style={{ width: `${pct}%` }} />
    </div>
  );

  // The name box and Send button. Rendered once: in the side panel (wide) or the finish sheet (phone).
  const sendForm = (
    <form
      className="send-form"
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
        {sendLabel}
      </button>
      <p className={`hint${props.error ? " error" : ""}`} role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );

  return (
    <>
      <header className="band band-wide">
        <div className="band-inner">
          <h1 onClick={tapForSanta}>{contest.title}</h1>
          <p className="lede thing-note">
            Back in Viking times, a &ldquo;thing&rdquo; was where everyone gathered to settle the big questions and cast their votes. This
            year, the big question is cookies.
          </p>
          <p className="lede">
            <strong>Pick your favorite Christmas cookies.</strong>{" "}
            {closed ? "Voting has closed. Thanks for playing!" : `Voting closes ${pacificDateTime(contest.closesAt)}.`}
          </p>
        </div>
        <ReindeerChase />
        <DalaPeek from="left" />
      </header>

      <div className={`ballot-layout${wide && !closed ? " with-panel" : ""}`}>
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
          <DalaPeek from="top" delay={2} />
          <li><b>1</b><span>Browse the plate. Tap a photo to see it bigger.</span></li>
          <li><b>2</b><span>Classics: tap Top on {CLASSIC_MIN} to {CLASSIC_PICKS} favorites and Bottom on {CLASSIC_MIN} to {CLASSIC_PICKS} least favorites.</span></li>
          <li><b>3</b><span>Newcomers: tap Keep or Trash on each one, or NA if you didn't get it.</span></li>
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
                    <article key={c.id} className={c.limited ? "cookie limited" : "cookie"} data-state={state}>
                      <Photo cookie={c} onOpen={() => setZoom(c)} />
                      <div className="label">
                        <h3 {...ingredients(c.name)}>{c.name}</h3>
                        {c.description && <p className="desc">{c.description}</p>}
                        {c.limited && (
                          <p className="limited-note">
                            <span aria-hidden="true">📦</span> Not shipped to everyone.
                            {g === "newcomer" ? " Tap NA if you didn't get one." : " Only vote if you tried it."}
                          </p>
                        )}
                      </div>
                      <div className="choices">
                        <button
                          type="button"
                          className="ch a"
                          aria-pressed={state === meta.a}
                          aria-label={`${meta.aLabel}: ${c.name}`}
                          disabled={closed}
                          onClick={(e) => toggle(c, meta.a, e.currentTarget)}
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
                        {g === "newcomer" && (
                          <button
                            type="button"
                            className="ch na"
                            aria-pressed={state === "na"}
                            aria-label={`NA, didn't get one: ${c.name}`}
                            title="Didn't get one"
                            disabled={closed}
                            onClick={() => toggle(c, "na")}
                          >
                            NA
                          </button>
                        )}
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
      <DalaPopper />

      {wide && !closed && (
        <aside className="side-panel" aria-label="Your ballot">
          <h2>Your ballot</h2>
          <ul className="counts">
            {counts.map((c) => (
              <li key={c.label} className={c.n >= c.need ? "done" : ""}>
                <span>{c.label}</span>
                <span>
                  {c.n}/{c.of}
                  {c.n >= c.need ? " ✓" : ""}
                </span>
              </li>
            ))}
          </ul>
          {meter}
          {sendForm}
        </aside>
      )}
      </div>

      {!wide && !closed && (
        <div className="bar">
          <div className="bar-inner">
            <div className="bar-progress">
              <p className="bar-counts">
                {counts.map((c, k) => (
                  <span key={c.label} className={c.n >= c.need ? "done" : ""}>
                    {k > 0 && " · "}
                    {c.label === "Newcomers" ? "New" : c.label} {c.n}/{c.of}
                    {c.n >= c.need ? " ✓" : ""}
                  </span>
                ))}
              </p>
              {meter}
            </div>
            <button type="button" className={`finish${complete ? " ready" : ""}`} onClick={() => setSheet(true)}>
              {complete ? "Add name & send" : "Finish"}
            </button>
          </div>
          {hint && (
            <p className="hint bar-hint" role="status" aria-live="polite">
              {hint}
            </p>
          )}
        </div>
      )}

      {sheet && !wide && !closed && (
        <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && setSheet(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Finish your ballot">
            <h2>{complete ? "Last step: your name" : "Almost there"}</h2>
            <p className="bar-counts">
              {counts.map((c, k) => (
                <span key={c.label} className={c.n >= c.need ? "done" : ""}>
                  {k > 0 && " · "}
                  {c.label} {c.n}/{c.of}
                  {c.n >= c.need ? " ✓" : ""}
                </span>
              ))}
            </p>
            {sendForm}
            <button type="button" className="link keep-browsing" onClick={() => setSheet(false)}>
              Keep browsing
            </button>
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
