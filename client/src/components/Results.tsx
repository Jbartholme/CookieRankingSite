import { useCallback, useEffect, useState } from "react";
import { EARLY_RESULTS_UNDER, type ClassicRow, type ContestDto, type ListId, type MyBallotDto, type NewcomerRow, type ResultsDto, type VoterPicksDto } from "../../../src/shared/types";
import { pacificDateTime } from "../time";
import { Photo } from "./Photo";
import { ingredients } from "./Eggs";
import { tapForSanta } from "../eggs/santa";
import { DalaHorse, DalaPeek } from "./DalaPeek";
import { ReindeerChase } from "./ReindeerChase";
import { ReindeerRun } from "./ReindeerRun";
import { OPEN_RUN, RUN_READY, takeRunFlag } from "../gameBus";
import { useWide } from "./Ballot";
import { sprinkleBurst } from "../sprinkles";
import { cardText, earnedBy, sideLabel } from "../achievements";
import { load, save } from "../storage";
import { api } from "../api";
import { cookieMatches, type CookieMatch } from "../twins";
import { FunStats } from "./FunStats";

// Achievements already minimized on this device, as "<achievementId>:<ballotId>". The three
// earlier achievements map onto these (Sprinkle Squad keeps its id "frankie"), so anyone who closed one keeps it closed.
const SEEN = "cookieVote.achievementsSeen";
function loadSeen(): string[] {
  const seen = load<string[]>(SEEN, []);
  const legacy: [string, string][] = [
    ["cookieVote.sprinkleAchievement", "frankie"],
    ["cookieVote.grinchAchievement", "heart"],
    ["cookieVote.scandiAchievement", "dala"],
  ];
  for (const [key, id] of legacy) for (const ballot of load<string[]>(key, [])) seen.push(`${id}:${ballot}`);
  return [...new Set(seen)];
}

export function Badge({ icon, size }: { icon: string; size: "card" | "chip" }) {
  if (icon === "dala") return <DalaHorse />;
  if (icon === "coal") return <Coal size={size === "card" ? 34 : 18} />;
  return <>{icon}</>;
}

/**
 * Secret achievements (definitions in achievements.ts), earned per person from their own ballot.
 * A new one opens as a full card; Minimize folds it into a chip that reopens it. Sprinkle Squad
 * throws sprinkles, and a pixel grump peeks over Heart Two Sizes Too Small.
 */
function Achievements({ contest, ballots }: { contest: ContestDto; ballots: MyBallotDto[] }) {
  const [seen, setSeen] = useState<string[]>(loadSeen);
  const [reopened, setReopened] = useState<string[]>([]);
  const all = ballots.flatMap((b) => earnedBy(contest, b).map((a) => ({ a, b, key: `${a.id}:${b.ballotId}` })));
  if (all.length === 0) return null;
  const isOpen = (c: (typeof all)[number]) => !seen.includes(c.key) || reopened.includes(c.key);
  const cards = all.filter(isOpen);
  const folded = all.filter((c) => !isOpen(c));
  const minimize = (key: string) => {
    setReopened((r) => r.filter((x) => x !== key));
    setSeen((prev) => {
      if (prev.includes(key)) return prev;
      const next = [...prev, key];
      save(SEEN, next);
      return next;
    });
  };
  return (
    <>
      {folded.length > 0 && (
        <div className="achievement-chips" aria-label="Achievements">
          {folded.map(({ a, b, key }) => (
            <button key={key} type="button" className={`achievement-chip achievement-chip-${a.side}`} onClick={() => setReopened([...reopened, key])}>
              <span className="chip-icon" aria-hidden="true">
                <Badge icon={a.icon} size="chip" />
              </span>
              <span>
                <b>{b.name}</b> · {a.title}
              </span>
            </button>
          ))}
        </div>
      )}
      {cards.length > 2 && (
        <p className="achievement-all">
          <button
            type="button"
            className="link"
            onClick={() => {
              const next = [...new Set([...seen, ...cards.map((c) => c.key)])];
              save(SEEN, next);
              setSeen(next);
              setReopened([]);
            }}
          >
            Minimize all {cards.length}
          </button>
        </p>
      )}
      {cards.map(({ a, b, key }) => (
        <section
          key={key}
          className={`achievement achievement-${a.side} achievement-${a.id}`}
          role="status"
          aria-live="polite"
          ref={(el) => {
            if (el && a.id === "frankie" && !el.dataset.burst) {
              el.dataset.burst = "1";
              window.setTimeout(() => sprinkleBurst(el.querySelector(".achievement-badge") ?? el, 40), 250);
            }
          }}
        >
          {a.id === "heart" && <PixelGrump />}
          <span className="achievement-badge" aria-hidden="true">
            <Badge icon={a.icon} size="card" />
          </span>
          <div>
            <p className="achievement-kicker">
              Achievement unlocked · {b.name} · {sideLabel(a.side)}
            </p>
            <h2>{a.title}</h2>
            {(() => {
              const t = cardText(a, contest, b);
              return (
                <>
                  <p>{t.message}</p>
                  {t.more && <p>{t.more}</p>}
                  {t.sign && <p className="sign">{t.sign}</p>}
                </>
              );
            })()}
          </div>
          <button type="button" className="link achievement-close" onClick={() => minimize(key)}>
            Minimize
          </button>
        </section>
      ))}
    </>
  );
}

/** "A", "A and B", "A, B and C" */
const andNames = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * Cookie Twin (shares 3+ of your Top picks) and Cookie Grinch (shares 3+ of your Bottom picks),
 * for each ballot on this device, from everyone's public picks. Refreshes as new ballots come in.
 */
function CookieMatches({ contest, ballots, version }: { contest: ContestDto; ballots: MyBallotDto[]; version: number | undefined }) {
  const [rows, setRows] = useState<VoterPicksDto[] | null>(null);
  useEffect(() => {
    if (ballots.length === 0) return;
    let live = true;
    api.votes().then(
      (r) => live && setRows(r),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [version, ballots.length]);
  if (!rows || ballots.length === 0) return null;
  const line = (m: CookieMatch | null, kind: "twin" | "grinch") => {
    const label = kind === "twin" ? "Cookie Twin" : "Cookie Grinch";
    if (!m) {
      return (
        <p className={`match match-${kind} match-none`}>
          <span className="match-icon" aria-hidden="true">{kind === "twin" ? "👯" : "😒"}</span>
          <span>
            <b>{label}:</b> nobody yet. You need someone who also put 3 of the same cookies in your {kind === "twin" ? "Top" : "Bottom"}.
          </span>
        </p>
      );
    }
    const who = m.names.length > 3 ? `${andNames(m.names.slice(0, 3))} +${m.names.length - 3} more` : andNames(m.names);
    return (
      <p className={`match match-${kind}`}>
        <span className="match-icon" aria-hidden="true">{kind === "twin" ? "👯" : "😒"}</span>
        <span>
          <b>{label}:</b> <strong className="match-name">{who}</strong>
          {m.names.length > 1 ? " (tied)" : ""}. {kind === "twin" ? "You both love" : "You both can't stand"} {andNames(m.shared)}.
        </span>
      </p>
    );
  };
  return (
    <section className="matches" aria-label="Cookie twins">
      {ballots.map((b) => {
        const { twin, grinch } = cookieMatches(contest, b, rows);
        return (
          <div key={b.ballotId} className="matches-one">
            {ballots.length > 1 && <p className="matches-for">{b.name}</p>}
            {line(twin, "twin")}
            {line(grinch, "grinch")}
          </div>
        );
      })}
    </section>
  );
}

// An original 8-bit green holiday grump who peeks over the top edge of the naughty-list card:
// the head sits in a clipped box above the card (so only the eyes up show), hands grip the edge.
const GRUMP = [
  "....gggggggg....",
  "..gggggggggggg..",
  ".gggggggggggggg.",
  ".gGGGggggggGGGg.",
  "gggGGGggggGGGggg",
  "ggyyKKggggKKyygg",
  "ggyyyyggggyyyygg",
  "gggggggnnggggggg",
  "ggnggggggggggngg",
  "gggnnnnnnnnnnggg",
];
const HAND = [".gg.", "gggg", "gGgG"];
const GRUMP_COLORS: Record<string, string> = { g: "#6aa84f", G: "#38761d", y: "#f1e05a", K: "#1b1b1b", n: "#274e13" };
const pixels = (rows: string[]) =>
  rows.flatMap((row, y) => [...row].map((c, x) => (GRUMP_COLORS[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={GRUMP_COLORS[c]} /> : null)));
function PixelGrump() {
  return (
    <span className="grump" aria-hidden="true">
      <span className="grump-head">
        <svg viewBox="0 0 16 10" width="96" height="60" shapeRendering="crispEdges" focusable="false">
          {pixels(GRUMP)}
        </svg>
      </span>
      <svg className="grump-hand grump-hand-l" viewBox="0 0 4 3" width="24" height="18" shapeRendering="crispEdges" focusable="false">
        {pixels(HAND)}
      </svg>
      <svg className="grump-hand grump-hand-r" viewBox="0 0 4 3" width="24" height="18" shapeRendering="crispEdges" focusable="false">
        {pixels(HAND)}
      </svg>
    </span>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
// Naughty scores read as negative: the more confident the dislike, the further below zero.
const signed = (n: number, naughty: boolean) => (naughty && Math.round(n) > 0 ? `−${Math.round(n)}` : `${Math.round(n)}`);
const classicStats = (r: ClassicRow, naughty = false) => `Top ${r.top} · Bottom ${r.bottom} · Score ${signed(r.score, naughty)}`;
const newcomerStats = (r: NewcomerRow, kind: "keep" | "trash") =>
  kind === "keep" ? `Keep ${r.keep} · Trash ${r.trash} · Score ${signed(r.score, false)}` : `Trash ${r.trash} · Keep ${r.keep} · Score ${signed(r.score, true)}`;

// A holly crown for each Nice list's #1: gold points tipped with snow, a sprig of holly leaves
// and red berries across the front.
const CROWN = [
  "w.....w.....w",
  "y.....y.....y",
  "yy...yyy...yy",
  "yyy.yyyyy.yyy",
  "yyGGgyyygGGyy",
  "yGgGGgrgGGgGy",
  "yyGGgrrrgGGyy",
  "yyyyyyyyyyyyy",
];
const CROWN_COLORS: Record<string, string> = { y: "#f4c430", r: "#d61f3a", g: "#3f9b4a", G: "#1f6b2c", w: "#ffffff" };

// A lump of coal for the Naughty list's "winner": it won at not being good.
const COAL = [
  "...kkkk...",
  ".kkKkkkkk.",
  "kkKkkkKkkk",
  "kkkkkkkKkk",
  "kKkkkkkkkk",
  ".kkkkKkkk.",
  "...kkkk...",
];
const COAL_COLORS: Record<string, string> = { k: "#2b2b2b", K: "#6b6b6b" };
function Coal({ size = 30 }: { size?: number }) {
  return (
    <svg className="coal" viewBox="0 0 10 7" width={size} height={(size * 7) / 10} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {COAL.flatMap((row, y) =>
        [...row].map((c, x) => (COAL_COLORS[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={COAL_COLORS[c]} /> : null)),
      )}
    </svg>
  );
}

function Crown() {
  return (
    <svg className="crown" viewBox="0 0 13 8" width="52" height="32" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {CROWN.flatMap((row, y) =>
        [...row].map((c, x) => (CROWN_COLORS[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={CROWN_COLORS[c]} /> : null)),
      )}
    </svg>
  );
}

type Row = { id: string; name: string; photoUrl: string | null; rank: number | null; tie: boolean };

function List<T extends Row>({
  title,
  kind,
  rows,
  verdict,
  stats,
  empty,
}: {
  title: string;
  kind: "nice" | "naughty";
  rows: T[];
  verdict: string | null;
  stats: (r: T) => string;
  empty: string;
}) {
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  return (
    <section className={`list list-${kind}`} aria-label={title}>
      <h3 className="list-title">{title}</h3>
      {/* Always three children (title, blurb, body) so Nice and Naughty line up row by row. */}
      <p className={`verdict${verdict ? "" : " verdict-empty"}`}>{verdict}</p>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <div className="list-body">
          <ol className="podium">
            {podium.map((r) => (
              <li key={r.id} className={`podium-card${r.rank === 1 ? " winner" : ""}`}>
                {/* Coal only for last place (Naughty #1, ties included); the holly crown for Nice #1. */}
                {r.rank === 1 && (kind === "naughty" ? <Coal size={44} /> : <Crown />)}
                <span className="medal" aria-label={`Rank ${r.rank}${r.tie ? ", tie" : ""}`}>
                  {r.rank}
                </span>
                <Photo cookie={r} />
                <div className="podium-body">
                  <strong {...ingredients(r.name)}>{r.name}</strong>
                  {r.tie && <span className="tie">tie</span>}
                  <span className="stats">{stats(r)}</span>
                </div>
              </li>
            ))}
          </ol>
          {rest.length > 0 && (
            <ol className="rest">
              {rest.map((r) => (
                <li key={r.id}>
                  <span className="rank">{r.rank}</span>
                  <Photo cookie={r} />
                  <span className="rest-name" {...ingredients(r.name)}>
                    {r.name}
                    {r.tie && <span className="tie">tie</span>}
                  </span>
                  <span className="stats">{stats(r)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

export interface ResultsProps {
  contest: ContestDto;
  results: ResultsDto | null;
  live: "live" | "polling";
  /** Every ballot cast on this device (a family sharing one phone or tablet). */
  ballots: MyBallotDto[];
  recoveryLink: string | null;
  onDismissLink: () => void;
  onEdit: (b: MyBallotDto) => void;
  onVoteAnother: () => void;
}

export function Results({ contest, results, live, ballots, recoveryLink, onDismissLink, onEdit, onVoteAnother }: ResultsProps) {
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  const closeGame = useCallback(() => setPlaying(false), []);
  useEffect(() => {
    // The site menu starts the run too (from another page it sends people here with the flag set).
    const open = () => setPlaying(true);
    window.addEventListener(OPEN_RUN, open);
    if (takeRunFlag()) open();
    RUN_READY.on = true;
    return () => {
      RUN_READY.on = false;
      window.removeEventListener(OPEN_RUN, open);
    };
  }, []);
  const wide = useWide();
  const closed = (results?.status ?? contest.status) === "closed";
  const v = (id: ListId) => results?.verdicts[id] ?? null;

  const devicePanel = (
    <>
      {ballots.length > 0 && (
        <section className="device-ballots" aria-labelledby="device-ballots-h">
          <DalaPeek from="top" delay={2} spot="device-left" />
          <h2 id="device-ballots-h">{ballots.length === 1 ? "Your ballot" : "Ballots on this device"}</h2>
          {!closed && <p className="muted">Tap Edit to change anyone&rsquo;s picks until voting closes.</p>}
          <ul>
            {ballots.map((b) => (
              <li key={b.ballotId}>
                <span className="who">{b.name}</span>
                {!closed && (
                  <button type="button" className="btn small" onClick={() => onEdit(b)} aria-label={`Edit ${b.name}'s votes`}>
                    Edit
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!closed && (
            <button type="button" className="btn primary add-voter" onClick={onVoteAnother}>
              + Add another voter
            </button>
          )}
        </section>
      )}
      {ballots.length === 0 && !closed && (
        <div className="actions">
          <button type="button" className="btn primary" onClick={onVoteAnother}>
            Vote
          </button>
        </div>
      )}

      {recoveryLink && !closed && (
        <details className="save-link">
          <summary>Edit from a different phone?</summary>
          <p>Save this link. Anyone with it can change the newest ballot until voting closes. On this device you don&rsquo;t need it.</p>
          <div className="row">
            <input type="text" readOnly value={recoveryLink} aria-label="Your personal link" onFocus={(e) => e.currentTarget.select()} />
            <button
              type="button"
              className="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(recoveryLink).then(
                  () => setCopied(true),
                  () => setCopied(false),
                );
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <button type="button" className="link" onClick={onDismissLink}>
            Hide this
          </button>
        </details>
      )}
    </>
  );
  // The game's button sits right under "Ballots on this device" (in the side panel on wide screens).
  const runLaunch = (
    <button type="button" className="run-launch no-print" onClick={() => setPlaying(true)}>
      <span aria-hidden="true">🦌🍪</span>
      <span>
        <strong>Play Reindeer Run</strong>
        <br />
        <small>A mini game: run, hop and eat every cookie.</small>
      </span>
    </button>
  );
  const hasPanel = ballots.length > 0 || !closed || (!!recoveryLink && !closed);

  return (
    <>
      <header className={`band${wide ? " band-wide" : ""}`}>
        <div className="band-inner">
          <p className="eyebrow">{contest.title}</p>
          <h1 onClick={tapForSanta}>{closed ? "The final verdict" : "Santa's lists so far"}</h1>
          <p className="lede">
            {closed ? "Voting has closed. These are the final results." : `Voting closes ${pacificDateTime(contest.closesAt)}. Lists update live.`}
          </p>
        </div>
        <ReindeerChase />
        <DalaPeek from="right" delay={3} />
      </header>
      <div className={`results-layout${wide && hasPanel ? " with-panel" : ""}`}>
      <main className="wrap results-wrap" id="main">
        <Achievements contest={contest} ballots={ballots} />
        <CookieMatches contest={contest} ballots={ballots} version={results?.version} />
        {!hasPanel && runLaunch}
        {playing && <ReindeerRun players={ballots.map((b) => ({ id: b.ballotId, name: b.name }))} onClose={closeGame} />}
        {/* Phones: the results come first; the ballots on this device fold into one small row. */}
        {!wide && hasPanel && (
          ballots.length > 0 ? (
            <details className="device-compact">
              <summary>
                {ballots.length === 1 ? `Your ballot: ${ballots[0]!.name}` : `${ballots.length} ballots on this device`}
                {!closed && <span className="device-compact-edit">Edit</span>}
              </summary>
              {devicePanel}
            </details>
          ) : (
            devicePanel
          )
        )}
        {!wide && hasPanel && runLaunch}

        {!results ? (
          <p className="muted">Loading results…</p>
        ) : (
          <>
            <p className="tally">
              <strong>{results.ballots}</strong> ballot{results.ballots === 1 ? "" : "s"} cast
              {!closed && <span className={`live-dot ${live}`}>{live === "live" ? "Live" : "Updating"}</span>}
              <span className="votes-link">
                <a href="/votes">Who voted for what &rarr;</a>
                <a href="/achievements">Who unlocked what &rarr;</a>
              </span>
            </p>
            {results.ballots > 0 && results.ballots < EARLY_RESULTS_UNDER && (
              <p className="notice">
                Early results: {results.ballots} ballot{results.ballots === 1 ? "" : "s"} in so far.
              </p>
            )}

            <p className="notice">
              Cookies rank higher when more people vote for them and more of those votes are good. The score (0 to 100) is a
              cautious share of good votes, so one lucky Top counts for less than seven. On the Naughty lists the score is negative: the further below zero, the surer we are people dislike it.
            </p>
            <h2 className="group-title">Classics</h2>
            <div className="pair">
              <List title="Nice List" kind="nice" rows={results.classics.nice} verdict={v("classics_nice")} stats={classicStats} empty="No cookie has more Tops than Bottoms yet." />
              <List title="Naughty List" kind="naughty" rows={results.classics.naughty} verdict={v("classics_naughty")} stats={(r) => classicStats(r, true)} empty="No cookie has more Bottoms than Tops yet." />
            </div>
            {results.classics.middle.length > 0 && (
              <details className="more" open>
                <summary>Split votes ({results.classics.middle.length}): Tops and Bottoms cancel out, higher score first</summary>
                <ul className="plain">
                  {results.classics.middle.map((r) => (
                    <li key={r.id}>
                      <span>{r.name}</span>
                      <span className="stats">{classicStats(r)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <h2 className="group-title">Newcomers</h2>
            <div className="pair">
              <List title="Nice List" kind="nice" rows={results.newcomers.nice} verdict={v("newcomers_nice")} stats={(r) => newcomerStats(r, "keep")} empty="No newcomer has more Keeps than Trashes yet." />
              <List title="Naughty List" kind="naughty" rows={results.newcomers.naughty} verdict={v("newcomers_naughty")} stats={(r) => newcomerStats(r, "trash")} empty="No newcomer has more Trashes than Keeps yet." />
            </div>

            <FunStats version={results.version} />

            <details className="more">
              <summary>See full standings</summary>
              <h3>Classics, A to Z</h3>
              <ul className="plain">
                {results.classics.all.map((r) => (
                  <li key={r.id}>
                    <span>{r.name}</span>
                    <span className="stats">{classicStats(r)}</span>
                  </li>
                ))}
              </ul>
              <h3>Newcomers, A to Z</h3>
              <ul className="plain">
                {results.newcomers.all.map((r) => (
                  <li key={r.id}>
                    <span>
                      {r.name}
                      {r.keep > 0 && r.keep === r.trash && <span className="tie">Split decision</span>}
                    </span>
                    <span className="stats">
                      Keep {r.keep} ({pct(r.keepPct)}) · Trash {r.trash} ({pct(r.trashPct)})
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </main>
      {wide && hasPanel && (
        <aside className="side-panel device-panel" aria-label="Ballots on this device">
          {devicePanel}
          {runLaunch}
        </aside>
      )}
      </div>
    </>
  );
}
