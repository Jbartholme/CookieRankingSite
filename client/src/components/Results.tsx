import { useCallback, useState } from "react";
import { EARLY_RESULTS_UNDER, type ClassicRow, type ContestDto, type ListId, type MyBallotDto, type NewcomerRow, type ResultsDto } from "../../../src/shared/types";
import { pacificDateTime } from "../time";
import { Photo } from "./Photo";
import { DalaHorse, DalaPeek } from "./DalaPeek";
import { ReindeerChase } from "./ReindeerChase";
import { ReindeerRun } from "./ReindeerRun";
import { useWide } from "./Ballot";
import { SCANDI_COOKIES, SPRINKLE_COOKIES, sprinkleBurst } from "../sprinkles";
import { load, save } from "../storage";

// Ballot ids that have already seen each achievement on this device. The sprinkle one keeps its
// original key so anyone who closed it before doesn't see it again.
const SEEN: Record<AchievementKind, string> = {
  sprinkle: "cookieVote.sprinkleAchievement",
  grinch: "cookieVote.grinchAchievement",
  scandi: "cookieVote.scandiAchievement",
};
type AchievementKind = "sprinkle" | "grinch" | "scandi";
const TITLES: Record<AchievementKind, string> = { sprinkle: "Frankie\u2019s Sprinkle Squad", grinch: "Grinch", scandi: "Scandinavian Lover" };

const joinNames = (who: string[]) => (who.length === 1 ? who[0]! : `${who.slice(0, -1).join(", ")} and ${who[who.length - 1]}`);

/** Which ballots earned an achievement. Pure, so it is easy to reason about (and test). */
export function earned(kind: AchievementKind, contest: ContestDto, b: MyBallotDto): boolean {
  const byId = new Map(contest.cookies.map((k) => [k.id, k.name]));
  const picks = Object.entries(b.picks).map(([id, ch]) => ({ name: byId.get(id) ?? "", ch }));
  if (kind === "sprinkle") return picks.some((p) => (p.ch === "top" || p.ch === "keep") && SPRINKLE_COOKIES.has(p.name));
  if (kind === "grinch") return picks.some((p) => p.ch === "bottom" && SPRINKLE_COOKIES.has(p.name));
  const tops = picks.filter((p) => p.ch === "top");
  return tops.length > 0 && tops.every((p) => SCANDI_COOKIES.has(p.name));
}

/**
 * Secret achievements, earned per person from their own ballot. Each shows once per person (Close remembers it):
 * - Frankie's Sprinkle Squad: a sprinkle cookie in Top (or Keep for Cornflake Clusters). Sprinkle burst.
 * - Frankie's Naughty List: a sprinkle cookie in Bottom. A pixel grump peeks over the card.
 * - Scandinavian Lover: every Top pick is a Swedish or Norwegian cookie.
 */
function Achievements({ contest, ballots }: { contest: ContestDto; ballots: MyBallotDto[] }) {
  const [seen, setSeen] = useState<Record<AchievementKind, string[]>>(() => ({
    sprinkle: load<string[]>(SEEN.sprinkle, []),
    grinch: load<string[]>(SEEN.grinch, []),
    scandi: load<string[]>(SEEN.scandi, []),
  }));
  const kinds: AchievementKind[] = ["grinch", "sprinkle", "scandi"];
  // One card per person per achievement: each voter earns their own from their own picks, so a
  // household can see several cards and one person can earn more than one.
  // A new achievement opens as a full card. Close folds it into a small chip (remembered on this
  // device), and tapping the chip opens the card again to reread it.
  const [reopened, setReopened] = useState<string[]>([]);
  const all = ballots.flatMap((b) => kinds.filter((kind) => earned(kind, contest, b)).map((kind) => ({ kind, winners: [b], id: `${kind}-${b.ballotId}` })));
  if (all.length === 0) return null;
  const isOpen = (c: (typeof all)[number]) => !seen[c.kind].includes(c.winners[0]!.ballotId) || reopened.includes(c.id);
  const cards = all.filter(isOpen);
  const folded = all.filter((c) => !isOpen(c));
  const close = (kind: AchievementKind, ids: string[], cardId: string) => {
    setReopened(reopened.filter((x) => x !== cardId));
    if (ids.every((id) => seen[kind].includes(id))) return;
    const next = { ...seen, [kind]: [...new Set([...seen[kind], ...ids])] };
    save(SEEN[kind], next[kind]);
    setSeen(next);
  };
  return (
    <>
      {folded.length > 0 && (
        <div className="achievement-chips" aria-label="Achievements">
          {folded.map((c) => (
            <button key={c.id} type="button" className={`achievement-chip achievement-chip-${c.kind}`} onClick={() => setReopened([...reopened, c.id])}>
              <span className="chip-icon" aria-hidden="true">
                {c.kind === "sprinkle" ? "🏆" : c.kind === "grinch" ? <Coal size={18} /> : <DalaHorse />}
              </span>
              <span>
                <b>{c.winners[0]!.name}</b> · {TITLES[c.kind]}
              </span>
            </button>
          ))}
        </div>
      )}
      {cards.map(({ kind, winners, id }) => {
        const who = winners.map((b) => b.name);
        const names = joinNames(who);
        const many = who.length > 1;
        return (
          <section
            key={`${kind}-${winners[0]!.ballotId}`}
            className={`achievement achievement-${kind}`}
            role="status"
            aria-live="polite"
            ref={(el) => {
              if (el && kind === "sprinkle" && !el.dataset.burst) {
                el.dataset.burst = "1";
                window.setTimeout(() => sprinkleBurst(el.querySelector(".achievement-badge") ?? el, 40), 250);
              }
            }}
          >
            {kind === "grinch" && <PixelGrump />}
            <span className="achievement-badge" aria-hidden="true">
              {kind === "sprinkle" ? "🏆" : kind === "grinch" ? <Coal size={34} /> : <DalaHorse />}
            </span>
            {kind === "sprinkle" && (
              <div>
                <p className="achievement-kicker">Achievement unlocked</p>
                <h2>Frankie&rsquo;s Sprinkle Squad</h2>
                <p>
                  Congratulations, {names}! You {many ? "each picked" : "picked"} one of Frankie&rsquo;s favorite cookies.
                </p>
                <p>Her favorites are the ones she gets to make with her grandma, with lots and lots of sprinkles on top. Thank you for picking them!</p>
                <p className="sign">Love, Frankie</p>
              </div>
            )}
            {kind === "grinch" && (
              <div>
                <p className="achievement-kicker">Achievement unlocked</p>
                <h2>Grinch</h2>
                <p>
                  Uh oh, {names}! You put one of Frankie&rsquo;s sprinkle cookies in your Bottom picks, so you{" "}
                  {many ? "have each" : "have"} made Frankie&rsquo;s naughty list.
                </p>
                <p>Those are the cookies she makes with her grandma. Maybe try one more before Christmas?</p>
                <p className="sign">Signed, Frankie (watching you)</p>
              </div>
            )}
            {kind === "scandi" && (
              <div>
                <p className="achievement-kicker">Achievement unlocked</p>
                <h2>Scandinavian Lover</h2>
                <p>
                  Skål, {names}! Every cookie in your Top picks is Swedish or Norwegian. Grandma&rsquo;s recipe box salutes you.
                </p>
                <p className="sign">God jul!</p>
              </div>
            )}
            <button type="button" className="link achievement-close" onClick={() => close(kind, winners.map((b) => b.ballotId), id)}>
              Minimize
            </button>
          </section>
        );
      })}
    </>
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
const classicStats = (r: ClassicRow) => `Top ${r.top} · Bottom ${r.bottom} · Net ${r.net > 0 ? "+" : ""}${r.net}`;
const newcomerStats = (r: NewcomerRow, kind: "keep" | "trash") =>
  kind === "keep" ? `Keep ${r.keep} · Trash ${r.trash} · ${pct(r.keepPct)} keep` : `Trash ${r.trash} · Keep ${r.keep} · ${pct(r.trashPct)} trash`;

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
                {kind === "naughty" ? <Coal size={r.rank === 1 ? 44 : 34} /> : r.rank === 1 && <Crown />}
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
        <Achievements contest={contest} ballots={ballots} />
        <button type="button" className="run-launch no-print" onClick={() => setPlaying(true)}>
          <span aria-hidden="true">🦌🍪</span>
          <span>
            <strong>Play Reindeer Run</strong>
            <br />
            <small>A mini game: run, hop and eat every cookie.</small>
          </span>
        </button>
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
