import { useEffect, useState } from "react";
import type { FmkCookieTally, FmkResultsDto } from "../../../src/shared/types";
import { api, ApiError } from "../api";
import { VERDICTS } from "./labels";
import { PixelCookie } from "./PixelCookie";
import "./fmk.css";

// /FMK/results: the secret scoreboard. Refreshes itself every 20 seconds while the tab is showing.

type Key = "fuck" | "marry" | "kill";

function Board({ k, cookies }: { k: Key; cookies: FmkCookieTally[] }) {
  const v = VERDICTS.find((x) => x.key === k)!;
  const top = [...cookies].filter((c) => c[k] > 0).sort((a, b) => b[k] - a[k] || a.name.localeCompare(b.name)).slice(0, 5);
  return (
    <section className="fmk-board" style={{ borderColor: v.color }}>
      <h2 style={{ color: v.color }}>
        {v.icon} MOST {v.label}ED
      </h2>
      {top.length === 0 ? (
        <p className="fmk-dim">Nobody yet.</p>
      ) : (
        <ol>
          {top.map((c, i) => (
            <li key={c.id}>
              <span className="fmk-rank">{i + 1}</span>
              <PixelCookie url={c.photoUrl} label={c.name} size={40} />
              <span className="fmk-board-name">{c.name}</span>
              <span className="fmk-board-n" style={{ color: v.color }}>
                {c[k]}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function FmkResults() {
  const [data, setData] = useState<FmkResultsDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = "COOKIE F-M-K: scoreboard";
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.appendChild(m);
    let live = true;
    const load = () =>
      api.fmkResults().then(
        (r) => live && (setData(r), setError(null)),
        (e) => live && setError(e instanceof ApiError ? e.message : "Something went wrong."),
      );
    void load();
    const id = window.setInterval(() => !document.hidden && void load(), 20_000);
    return () => {
      live = false;
      clearInterval(id);
      m.remove();
    };
  }, []);

  const all = data ? [...data.cookies].sort((a, b) => b.fuck + b.marry + b.kill - (a.fuck + a.marry + a.kill) || a.name.localeCompare(b.name)) : [];

  return (
    <div className="fmk">
      <div className="fmk-scan" aria-hidden="true" />
      <main className="fmk-stage wide">
        <h1 className="fmk-logo">
          COOKIE <span className="f">F</span>
          <span className="m">M</span>
          <span className="k">K</span>
        </h1>
        <p className="fmk-round">SECRET SCOREBOARD</p>
        {error && <p className="fmk-err">{error}</p>}
        {!data && !error && <p className="fmk-host">Counting…</p>}
        {data && (
          <>
            <p className="fmk-host">
              {data.rounds} {data.rounds === 1 ? "ROUND" : "ROUNDS"} PLAYED
            </p>
            <div className="fmk-boards">
              {(["fuck", "marry", "kill"] as Key[]).map((k) => (
                <Board key={k} k={k} cookies={data.cookies} />
              ))}
            </div>

            <h2 className="fmk-h2">EVERY COOKIE</h2>
            <ul className="fmk-all">
              {all.map((c) => {
                const total = c.fuck + c.marry + c.kill;
                return (
                  <li key={c.id}>
                    <PixelCookie url={c.photoUrl} label={c.name} size={36} />
                    <div className="fmk-all-main">
                      <span className="fmk-board-name">{c.name}</span>
                      <div className="fmk-bar" role="img" aria-label={`${c.fuck} fuck, ${c.marry} marry, ${c.kill} kill`}>
                        {total === 0 ? (
                          <span className="fmk-bar-empty" />
                        ) : (
                          VERDICTS.map((v) => c[v.key] > 0 && <span key={v.key} style={{ width: `${(c[v.key] / total) * 100}%`, background: v.color }} />)
                        )}
                      </div>
                    </div>
                    <span className="fmk-counts">
                      <b style={{ color: VERDICTS[0]!.color }}>{c.fuck}</b> <b style={{ color: VERDICTS[1]!.color }}>{c.marry}</b> <b style={{ color: VERDICTS[2]!.color }}>{c.kill}</b>
                    </span>
                  </li>
                );
              })}
            </ul>

            <h2 className="fmk-h2">LATEST ROUNDS</h2>
            {data.recent.length === 0 ? (
              <p className="fmk-dim">No rounds yet. Go play!</p>
            ) : (
              <ul className="fmk-recent">
                {data.recent.map((r, i) => (
                  <li key={i}>
                    <span className="fmk-who">{r.name ?? "Mystery contestant"}</span>
                    {VERDICTS.map((v) => (
                      <span key={v.key} className="fmk-pick" style={{ color: v.color }}>
                        {v.label}: <span className="fmk-pickname">{r[v.key].name}</span>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <a className="fmk-btn big" href="/FMK">
          PLAY
        </a>
      </main>
    </div>
  );
}
