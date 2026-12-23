import { useCallback, useEffect, useRef, useState } from "react";
import type { CookieDto } from "../../../src/shared/types";
import { cleanDisplayName, displayNameError } from "../../../src/shared/normalize";
import { api, ApiError } from "../api";
import { prefersReducedMotion } from "../storage";
import { VERDICTS, verdictOf } from "./labels";
import { PixelCookie } from "./PixelCookie";
import { Scene } from "./Scene";
import type { Verdict } from "./scenes";
import { isMuted, setMuted, sfx } from "./sfx";
import "./fmk.css";

// /FMK: the secret game show. Three cookies hide behind three doors; give one each to
// FUCK, MARRY and KILL, then watch the cartoons. Plays are saved apart from the real vote.

type Phase = "boot" | "title" | "doors" | "judge" | "scenes" | "done" | "error";
const ORDER: Verdict[] = ["fuck", "marry", "kill"];
const NAME_KEY = "cookieVote.fmkName";

/** Three different random cookies, avoiding the last round's when there are enough to choose from. */
function draw3(all: CookieDto[], avoid: string[]): CookieDto[] {
  let pool = all.filter((c) => !avoid.includes(c.id));
  if (pool.length < 3) pool = all;
  const out: CookieDto[] = [];
  const buf = new Uint32Array(3);
  crypto.getRandomValues(buf);
  const copy = [...pool];
  for (let i = 0; i < 3; i++) {
    const j = buf[i]! % copy.length;
    out.push(copy.splice(j, 1)[0]!);
  }
  return out;
}

const HOST: Record<string, string> = {
  title: "Welcome to COOKIE F-M-K! The game show where nobody is a winner but the cookies are delicious.",
  doors: "Let's meet tonight's contestants…",
  judge: "Pick a fate for each cookie. Every cookie gets a different one!",
  ready: "Locked and loaded? Ooh. This is going to be good.",
};

export function Fmk() {
  const [reduced] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState<Phase>("boot");
  const [all, setAll] = useState<CookieDto[]>([]);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [nameError, setNameError] = useState<string | null>(null);
  const [round, setRound] = useState<CookieDto[]>([]);
  const [opened, setOpened] = useState<boolean[]>([false, false, false]);
  const [verdicts, setVerdicts] = useState<(Verdict | null)[]>([null, null, null]);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [rounds, setRounds] = useState(0);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [mute, setMute] = useState(isMuted);
  const last = useRef<string[]>([]);

  useEffect(() => {
    document.title = "COOKIE F-M-K";
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.appendChild(m);
    api.contest().then(
      (c) => {
        setAll(c.cookies);
        setPhase(c.cookies.length >= 3 ? "title" : "error");
      },
      () => setPhase("error"),
    );
    return () => m.remove();
  }, []);

  const startRound = useCallback(() => {
    const picks = draw3(all, last.current);
    last.current = picks.map((c) => c.id);
    setRound(picks);
    setOpened(reduced ? [true, true, true] : [false, false, false]);
    setVerdicts([null, null, null]);
    setSceneIdx(0);
    setSaveNote(null);
    setPhase(reduced ? "judge" : "doors");
  }, [all, reduced]);

  function start() {
    const clean = cleanDisplayName(name);
    const bad = clean ? displayNameError(clean) : null;
    setNameError(bad);
    if (bad) return;
    try {
      localStorage.setItem(NAME_KEY, clean);
    } catch {
      // ignore
    }
    setName(clean);
    sfx.start();
    setRounds((r) => r + 1);
    startRound();
  }

  // Doors swing open one at a time.
  useEffect(() => {
    if (phase !== "doors") return;
    const timers = [0, 1, 2].map((i) =>
      window.setTimeout(() => {
        setOpened((o) => o.map((v, j) => (j === i ? true : v)));
        sfx.door();
      }, 500 + i * 900),
    );
    timers.push(window.setTimeout(() => setPhase("judge"), 500 + 2 * 900 + 900));
    return () => timers.forEach(clearTimeout);
  }, [phase]);

  function assign(i: number, v: Verdict) {
    setVerdicts((prev) => {
      const n = [...prev];
      if (n[i] === v) {
        n[i] = null;
        return n;
      }
      const j = n.indexOf(v);
      if (j >= 0) n[j] = n[i] ?? null; // swap with whoever had it
      n[i] = v;
      return n;
    });
    sfx.pick();
  }

  const ready = verdicts.every((v) => v !== null);
  const who = (v: Verdict) => round[verdicts.indexOf(v)]!;

  async function lockIn() {
    if (!ready) return;
    sfx.lock();
    setSceneIdx(0);
    setPhase("scenes");
    try {
      await api.fmkPlay({ name, fuck: who("fuck").id, marry: who("marry").id, kill: who("kill").id });
    } catch (e) {
      setSaveNote(e instanceof ApiError ? e.message : "Couldn't save that round, but the show goes on.");
    }
  }

  const nextScene = useCallback(() => {
    setSceneIdx((i) => {
      if (i >= ORDER.length - 1) {
        setPhase("done");
        sfx.done();
        return i;
      }
      return i + 1;
    });
  }, []);

  const toggleMute = () => {
    setMuted(!mute);
    setMute(!mute);
  };

  const host = phase === "title" ? HOST.title : phase === "doors" ? HOST.doors : phase === "judge" ? (ready ? HOST.ready : HOST.judge) : "";

  return (
    <div className="fmk">
      <div className="fmk-scan" aria-hidden="true" />
      <button type="button" className="fmk-mute" onClick={toggleMute} aria-pressed={mute} aria-label={mute ? "Turn sound on" : "Turn sound off"}>
        {mute ? "SOUND OFF" : "SOUND ON"}
      </button>
      <main className="fmk-stage">
        <h1 className="fmk-logo">
          COOKIE <span className="f">F</span>
          <span className="m">M</span>
          <span className="k">K</span>
        </h1>

        {phase === "boot" && <p className="fmk-host">Warming up the studio…</p>}
        {phase === "error" && <p className="fmk-host">The studio is dark. Reload to try again.</p>}

        {host && (
          <p className="fmk-host" aria-live="polite">
            <span className="fmk-mic" aria-hidden="true">
              ♪
            </span>{" "}
            {host}
          </p>
        )}

        {phase === "title" && (
          <form
            className="fmk-title"
            onSubmit={(e) => {
              e.preventDefault();
              start();
            }}
          >
            <label htmlFor="fmk-name">CONTESTANT NAME (OPTIONAL)</label>
            <input id="fmk-name" value={name} maxLength={40} autoComplete="off" placeholder="mystery contestant" onChange={(e) => setName(e.target.value)} />
            {nameError && <p className="fmk-err">{nameError}</p>}
            <button type="submit" className="fmk-btn big">
              PRESS START
            </button>
            <a className="fmk-link" href="/FMK/results">
              SECRET SCOREBOARD
            </a>
          </form>
        )}

        {(phase === "doors" || phase === "judge") && (
          <>
            <p className="fmk-round">ROUND {rounds}</p>
            <div className="fmk-doors">
              {round.map((c, i) => {
                const v = verdicts[i];
                return (
                  <div key={c.id} className={`fmk-slot${v ? ` is-${v}` : ""}`}>
                    <div className={`fmk-door${opened[i] ? " open" : ""}`}>
                      <div className="fmk-door-back">{opened[i] && <PixelCookie url={c.photoUrl} label={c.name} size={110} />}</div>
                      <div className="fmk-door-leaf" aria-hidden={opened[i]}>
                        <span className="fmk-door-no">{i + 1}</span>
                        <span className="fmk-door-knob" />
                      </div>
                    </div>
                    <p className="fmk-cname">{opened[i] ? c.name : `DOOR ${i + 1}`}</p>
                    {phase === "judge" && (
                      <div className="fmk-verdicts" role="group" aria-label={`Choose a fate for ${c.name}`}>
                        {VERDICTS.map((x) => (
                          <button
                            key={x.key}
                            type="button"
                            className={`fmk-vbtn v-${x.key}${v === x.key ? " on" : ""}`}
                            aria-pressed={v === x.key}
                            onClick={() => assign(i, x.key)}
                          >
                            <span aria-hidden="true">{x.icon}</span> {x.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {phase === "judge" && (
              <button type="button" className="fmk-btn big" disabled={!ready} onClick={() => void lockIn()}>
                {ready ? "LOCK IT IN!" : `${verdicts.filter(Boolean).length}/3 CHOSEN`}
              </button>
            )}
          </>
        )}

        {phase === "scenes" && round.length === 3 && (
          <>
            <p className="fmk-round" style={{ color: verdictOf(ORDER[sceneIdx]!).color }}>
              {verdictOf(ORDER[sceneIdx]!).label}: {who(ORDER[sceneIdx]!).name.toUpperCase()}
            </p>
            <Scene key={sceneIdx} verdict={ORDER[sceneIdx]!} cookieName={who(ORDER[sceneIdx]!).name} photoUrl={who(ORDER[sceneIdx]!).photoUrl} reduced={reduced} onDone={nextScene} />
            <button type="button" className="fmk-btn small" onClick={nextScene}>
              SKIP ▶
            </button>
          </>
        )}

        {phase === "done" && round.length === 3 && (
          <>
            <p className="fmk-round">FINAL ANSWER</p>
            <div className="fmk-final">
              {ORDER.map((k) => {
                const c = who(k);
                const v = verdictOf(k);
                return (
                  <div key={k} className="fmk-final-card" style={{ borderColor: v.color }}>
                    <p style={{ color: v.color }}>{v.label}</p>
                    <PixelCookie url={c.photoUrl} label={c.name} size={80} />
                    <p className="fmk-cname">{c.name}</p>
                  </div>
                );
              })}
            </div>
            {saveNote && <p className="fmk-err">{saveNote}</p>}
            <div className="fmk-row">
              <button
                type="button"
                className="fmk-btn big"
                onClick={() => {
                  sfx.start();
                  setRounds((r) => r + 1);
                  startRound();
                }}
              >
                PLAY AGAIN
              </button>
              <a className="fmk-btn big alt" href="/FMK/results">
                SCOREBOARD
              </a>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
