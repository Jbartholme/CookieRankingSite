import { useCallback, useEffect, useRef, useState } from "react";
import type { Choice, ContestDto, MyBallotDto, ResultsDto } from "../../src/shared/types";
import { api, ApiError } from "./api";
import { music } from "./audio";
import { useLiveResults } from "./live";
import { load, prefersReducedMotion, remove, save } from "./storage";
import { getTurnstileToken } from "./turnstile";
import { AlreadyVoted } from "./components/AlreadyVoted";
import { Ballot } from "./components/Ballot";
import { Dialog } from "./components/Dialog";
import { MusicToggle } from "./components/MusicToggle";
import { Results } from "./components/Results";
import { Santa } from "./components/Santa";
import { DalaPeek } from "./components/DalaPeek";
import { SkyChase } from "./components/SkyChase";
import { SecretCredits } from "./components/SecretCredits";
import { Snow } from "./components/Snow";
import { track } from "./track";
import { FooterEggs, SeasonBanner } from "./components/Eggs";

// One page, no reloads, so the music never stops between screens.
type View = "boot" | "ballot" | "snow" | "santa" | "results" | "error";
interface Draft {
  picks: Record<string, Choice>;
  name: string;
  editingId: string | null;
}
const emptyDraft: Draft = { picks: {}, name: "", editingId: null };
const draftKey = (slug: string) => `cookieVote.draft.${slug}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function App() {
  const [reduced] = useState(prefersReducedMotion);
  const [view, setView] = useState<View>("boot");
  const [contest, setContest] = useState<ContestDto | null>(null);
  const [mine, setMine] = useState<MyBallotDto[]>([]);
  const [draft, setDraftState] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [initialResults, setInitialResults] = useState<ResultsDto | null>(null);
  const [recoveryLink, setRecoveryLink] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"already" | "choose" | null>(null);
  const pendingResults = useRef<Promise<ResultsDto | null> | null>(null);

  const setDraft = useCallback(
    (d: Draft) => {
      setDraftState(d);
      if (contest) save(draftKey(contest.slug), d);
    },
    [contest],
  );

  /** Keep only picks for cookies that still exist (a cookie could be removed by the host). */
  const cleanPicks = (c: ContestDto, picks: Record<string, Choice>) =>
    Object.fromEntries(Object.entries(picks).filter(([id]) => c.cookies.some((k) => k.id === id)));

  const goResults = useCallback(async () => {
    const r = await api.results().catch(() => null);
    if (r) setInitialResults(r);
    setView("results");
  }, []);

  // ---- Boot ----
  useEffect(() => {
    (async () => {
      let claimedId: string | null = null;
      const m = location.pathname.match(/^\/b\/([A-Za-z0-9_-]{10,})\/?$/);
      if (m) {
        // Personal link: attach that ballot to this device, then tidy the address bar.
        try {
          claimedId = (await api.claim(m[1]!)).ballotId;
        } catch (e) {
          setBootError(e instanceof ApiError ? e.message : "That personal link didn't work.");
        }
        history.replaceState(null, "", "/");
      }
      let c: ContestDto;
      try {
        c = await api.contest();
      } catch (e) {
        setBootError(e instanceof ApiError ? e.message : "Couldn't load the contest.");
        setView("error");
        return;
      }
      const owned = await api.mine().catch(() => [] as MyBallotDto[]);
      setContest(c);
      setMine(owned);
      music.setTrack(c.musicUrl);
      const saved = load<Draft>(draftKey(c.slug), emptyDraft);
      setDraftState({ ...emptyDraft, ...saved, picks: cleanPicks(c, saved.picks ?? {}) });

      const claimed = claimedId ? owned.find((b) => b.ballotId === claimedId) : undefined;
      if (claimed && c.status === "open") {
        const d = { picks: cleanPicks(c, claimed.picks), name: claimed.name, editingId: claimed.ballotId };
        setDraftState(d);
        save(draftKey(c.slug), d);
        setView("ballot");
        return;
      }
      if (c.status === "closed" || owned.length > 0) {
        await goResults();
        return;
      }
      // Someone who looked themselves up by name earlier still has read-only access.
      const r = await api.results().catch(() => null);
      if (r) {
        setInitialResults(r);
        setView("results");
      } else {
        setView("ballot");
      }
    })();
  }, [goResults]);

  // Music: the 8-bit tune on the Santa screen, separate carol sets on voting and results.
  useEffect(() => {
    if (view === "ballot") track("page_home");
    if (view === "results") track("page_results");
  }, [view]);
  useEffect(() => {
    music.setMode(view === "santa" ? "santa" : view === "results" ? "results" : "ballot");
    if (view === "snow") music.snowfall();
  }, [view]);

  // ---- Santa screen: Santa dances at least 4.5 s (1 s with reduced motion), and until results are in ----
  useEffect(() => {
    if (view !== "santa") return;
    let cancelled = false;
    (async () => {
      const [r] = await Promise.all([pendingResults.current ?? api.results().catch(() => null), sleep(reduced ? 1000 : 4500)]);
      if (cancelled) return;
      if (r) setInitialResults(r);
      setView("results");
      window.scrollTo(0, 0);
    })();
    return () => {
      cancelled = true;
    };
  }, [view, reduced]);

  async function send() {
    if (!contest) return;
    setBusy(true);
    setError(null);
    try {
      let token: string;
      try {
        token = await getTurnstileToken(contest.turnstileSiteKey);
      } catch {
        throw new ApiError(0, "turnstile", "Please try again.");
      }
      const res = await api.submit({
        name: draft.name,
        picks: draft.picks,
        ballotId: draft.editingId ?? undefined,
        turnstileToken: token,
      });
      // Clear the form so the next person on a shared phone never sees these picks.
      setDraftState(emptyDraft);
      remove(draftKey(contest.slug));
      if (res.recoveryToken) setRecoveryLink(`${location.origin}/b/${res.recoveryToken}`);
      pendingResults.current = api.results().catch(() => null);
      void api.mine().then(setMine, () => undefined);
      setView(reduced ? "santa" : "snow");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function edit(b: MyBallotDto) {
    if (!contest) return;
    setDialog(null);
    setError(null);
    setDraft({ picks: cleanPicks(contest, b.picks), name: b.name, editingId: b.ballotId });
    setView("ballot");
    window.scrollTo(0, 0);
  }

  function voteAnother() {
    setError(null);
    setRecoveryLink(null);
    setDraft(emptyDraft);
    setView("ballot");
    window.scrollTo(0, 0);
  }

  const snowDone = useCallback(() => setView("santa"), []);

  if (view === "boot") return <p className="boot">Loading the cookie plate…</p>;
  if (view === "error" || !contest)
    return (
      <main className="wrap">
        <h1>Hmm.</h1>
        <p>{bootError ?? "Something went wrong."}</p>
        <button type="button" className="btn" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    );

  return (
    <>
      {view !== "santa" && <SeasonBanner />}
      <a className="skip" href="#main">
        Skip to content
      </a>
      {bootError && (
        <div className="toast" role="alert">
          {bootError}{" "}
          <button type="button" className="link" onClick={() => setBootError(null)}>
            OK
          </button>
        </div>
      )}
      {(view === "ballot" || view === "snow") && (
        <Ballot
          contest={contest}
          picks={draft.picks}
          name={draft.name}
          editingName={draft.editingId ? mine.find((b) => b.ballotId === draft.editingId)?.name ?? draft.name : null}
          busy={busy}
          error={error}
          onPicks={(picks) => setDraft({ ...draft, picks })}
          onName={(name) => setDraft({ ...draft, name })}
          onSend={send}
          onAlreadyVoted={() => setDialog("already")}
          onShowResults={mine.length > 0 || contest.status === "closed" ? () => void goResults() : null}
          onCancelEdit={draft.editingId ? () => (setDraft(emptyDraft), void goResults()) : null}
        />
      )}
      {view === "snow" && <Snow onDone={snowDone} />}
      {view === "santa" && <Santa reducedMotion={reduced} />}
      {view === "results" && (
        <LiveResults
          contest={contest}
          initial={initialResults}
          ballots={mine}
          recoveryLink={recoveryLink}
          onDismissLink={() => setRecoveryLink(null)}
          onEdit={edit}
          onVoteAnother={voteAnother}
        />
      )}
      {dialog === "already" && (
        <AlreadyVoted
          onClose={() => setDialog(null)}
          onViewer={() => {
            setDialog(null);
            window.scrollTo(0, 0); // the link sits at the bottom of the ballot; start results at the top
            void goResults();
          }}
          onClaimed={async () => {
            setDialog(null);
            const owned = await api.mine().catch(() => mine);
            setMine(owned);
            if (owned.length === 1 && owned[0]) edit(owned[0]);
            else if (owned.length > 1) setDialog("choose");
          }}
        />
      )}
      {dialog === "choose" && (
        <Dialog title="Whose votes?" onClose={() => setDialog(null)}>
          <p>This device holds more than one ballot. Pick one to change.</p>
          <ul className="choose">
            {mine.map((b) => (
              <li key={b.ballotId}>
                <button type="button" className="btn" onClick={() => edit(b)}>
                  {b.name}
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      <footer className="foot">
        {view !== "santa" && <DalaPeek from="top" delay={3} spot="foot-left" />}
        <a href="/votes">Who voted for what</a> · <a href="/achievements">Who unlocked what</a> · <a href="/audio/CREDITS.md">Music credits</a>
        {view !== "santa" && <SecretCredits />}
        {view !== "santa" && <FooterEggs />}
      </footer>
      {(view === "ballot" || view === "results") && <SkyChase key={view} />}
      <MusicToggle />
    </>
  );
}

function LiveResults(props: Omit<Parameters<typeof Results>[0], "results" | "live"> & { initial: ResultsDto | null }) {
  const { results, mode } = useLiveResults(props.initial);
  return <Results {...props} results={results} live={mode} />;
}
