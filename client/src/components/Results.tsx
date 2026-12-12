import { useState } from "react";
import { EARLY_RESULTS_UNDER, type ClassicRow, type ContestDto, type ListId, type MyBallotDto, type NewcomerRow, type ResultsDto } from "../../../src/shared/types";
import { pacificDateTime } from "../time";
import { Photo } from "./Photo";
import { DalaPeek } from "./DalaPeek";
import { ReindeerChase } from "./ReindeerChase";
import { useWide } from "./Ballot";
import { SPRINKLE_COOKIES, sprinkleBurst } from "../sprinkles";
import { load, save } from "../storage";

const SEEN = "cookieVote.sprinkleAchievement";

/**
 * Secret achievement: a ballot on this device picked one of Frankie's sprinkle cookies as a
 * favorite (in its Top 3, or Keep for Cornflake Clusters).
 * Shows once per ballot (dismissing it remembers that on this device), with a sprinkle burst.
 */
function SprinkleAchievement({ contest, ballots }: { contest: ContestDto; ballots: MyBallotDto[] }) {
  const sprinkleIds = new Set(contest.cookies.filter((k) => SPRINKLE_COOKIES.has(k.name)).map((k) => k.id));
  const [seen, setSeen] = useState<string[]>(() => load<string[]>(SEEN, []));
  const winners = ballots.filter((b) => !seen.includes(b.ballotId) && Object.entries(b.picks).some(([id, ch]) => (ch === "top" || ch === "keep") && sprinkleIds.has(id)));
  if (winners.length === 0) return null;
  const who = winners.map((b) => b.name);
  const names = who.length === 1 ? who[0] : `${who.slice(0, -1).join(", ")} and ${who[who.length - 1]}`;
  return (
    <section
      className="achievement"
      role="status"
      aria-live="polite"
      ref={(el) => {
        if (el && !el.dataset.burst) {
          el.dataset.burst = "1";
          window.setTimeout(() => sprinkleBurst(el.querySelector(".achievement-badge") ?? el, 40), 250);
        }
      }}
    >
      <span className="achievement-badge" aria-hidden="true">
        🏆
      </span>
      <div>
        <p className="achievement-kicker">Achievement unlocked</p>
        <h2>Frankie&rsquo;s Sprinkle Squad</h2>
        <p>
          Congratulations, {names}! You {who.length > 1 ? "each picked" : "picked"} one of Frankie&rsquo;s favorite cookies.
        </p>
        <p>
          Her favorites are the ones she gets to make with her grandma, with lots and lots of sprinkles on top. Thank you for picking them!
        </p>
        <p className="sign">Love, Frankie</p>
      </div>
      <button
        type="button"
        className="link achievement-close"
        onClick={() => {
          const next = [...seen, ...winners.map((b) => b.ballotId)];
          save(SEEN, next);
          setSeen(next);
        }}
      >
        Close
      </button>
    </section>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const classicStats = (r: ClassicRow) => `Top ${r.top} · Bottom ${r.bottom} · Net ${r.net > 0 ? "+" : ""}${r.net}`;
const newcomerStats = (r: NewcomerRow, kind: "keep" | "trash") =>
  kind === "keep" ? `Keep ${r.keep} · Trash ${r.trash} · ${pct(r.keepPct)} keep` : `Trash ${r.trash} · Keep ${r.keep} · ${pct(r.trashPct)} trash`;

// A little gold pixel crown with red and green jewels, worn by each list's winner.
const CROWN = [
  "y....y....y",
  "yy..yyy..yy",
  "yyy.yyy.yyy",
  "yyyyyyyyyyy",
  "yrryyggyyrr",
  "yyyyyyyyyyy",
];
const CROWN_COLORS: Record<string, string> = { y: "#f4c430", r: "#c8102e", g: "#2e8b3d" };
function Crown() {
  return (
    <svg className="crown" viewBox="0 0 11 6" width="44" height="24" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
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
      {verdict && <p className="verdict">{verdict}</p>}
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <>
          <ol className="podium">
            {podium.map((r) => (
              <li key={r.id} className={`podium-card${r.rank === 1 ? " winner" : ""}`}>
                {r.rank === 1 && <Crown />}
                <span className="medal" aria-label={`Rank ${r.rank}${r.tie ? ", tie" : ""}`}>
                  {r.rank}
                </span>
                <Photo cookie={r} />
                <div className="podium-body">
                  <strong>{r.name}</strong>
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
                  <span className="rest-name">
                    {r.name}
                    {r.tie && <span className="tie">tie</span>}
                  </span>
                  <span className="stats">{stats(r)}</span>
                </li>
              ))}
            </ol>
          )}
        </>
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
  const hasPanel = ballots.length > 0 || !closed || (!!recoveryLink && !closed);

  return (
    <>
      <header className={`band${wide ? " band-wide" : ""}`}>
        <div className="band-inner">
          <p className="eyebrow">{contest.title}</p>
          <h1>{closed ? "The final verdict" : "Santa's lists so far"}</h1>
          <p className="lede">
            {closed ? "Voting has closed. These are the final results." : `Voting closes ${pacificDateTime(contest.closesAt)}. Lists update live.`}
          </p>
        </div>
        <ReindeerChase />
        <DalaPeek from="right" delay={3} />
      </header>
      <div className={`results-layout${wide && hasPanel ? " with-panel" : ""}`}>
      <main className="wrap results-wrap" id="main">
        <SprinkleAchievement contest={contest} ballots={ballots} />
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

        {!results ? (
          <p className="muted">Loading results…</p>
        ) : (
          <>
            <p className="tally">
              <strong>{results.ballots}</strong> ballot{results.ballots === 1 ? "" : "s"} cast
              {!closed && <span className={`live-dot ${live}`}>{live === "live" ? "Live" : "Updating"}</span>}
              <a className="votes-link" href="/votes">
                See who voted for what &rarr;
              </a>
            </p>
            {results.ballots > 0 && results.ballots < EARLY_RESULTS_UNDER && (
              <p className="notice">
                Early results: {results.ballots} ballot{results.ballots === 1 ? "" : "s"} in so far.
              </p>
            )}

            <h2 className="group-title">Classics</h2>
            <div className="pair">
              <List title="Nice List" kind="nice" rows={results.classics.nice} verdict={v("classics_nice")} stats={classicStats} empty="No cookie has more Tops than Bottoms yet." />
              <List title="Naughty List" kind="naughty" rows={results.classics.naughty} verdict={v("classics_naughty")} stats={classicStats} empty="No cookie has more Bottoms than Tops yet." />
            </div>
            {results.classics.middle.length > 0 && (
              <details className="more">
                <summary>Middle of the plate ({results.classics.middle.length})</summary>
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
      {wide && hasPanel && <aside className="side-panel device-panel" aria-label="Ballots on this device">{devicePanel}</aside>}
      </div>
    </>
  );
}
