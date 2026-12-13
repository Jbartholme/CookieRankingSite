import { useEffect, useState } from "react";
import type { VoterPicksDto } from "../../../src/shared/types";
import { ACHIEVEMENTS, earnedByRow } from "../achievements";
import { api, ApiError } from "../api";
import { Badge } from "./Results";

// /achievements: who unlocked which achievement, worked out from the same public data as /votes.
// Achievements nobody has unlocked yet stay secret: only how many are left is shown.

export function Trophies() {
  const [rows, setRows] = useState<VoterPicksDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    api.votes().then(
      (r) => live && (setRows(r), setError(null)),
      (e) => live && setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."),
    );
    return () => {
      live = false;
    };
  }, [tick]);

  const earned = rows?.map((r) => ({ name: r.name, ids: new Set(earnedByRow(r).map((a) => a.id)) })) ?? [];
  const unlocked = ACHIEVEMENTS.map((a) => ({ a, names: earned.filter((e) => e.ids.has(a.id)).map((e) => e.name) })).filter((x) => x.names.length);
  const secret = ACHIEVEMENTS.length - unlocked.length;

  return (
    <>
      <header className="band">
        <div className="band-inner">
          <p className="eyebrow">
            <a className="band-link" href="/">
              &larr; Back to the Cookie Thing
            </a>
          </p>
          <h1>Who unlocked what</h1>
          <p className="lede">Every achievement someone has earned so far, and who earned it.</p>
        </div>
      </header>
      <main className="wrap trophies" id="main">
        {error && <p className="hint error">{error}</p>}
        {!rows && !error && <p className="muted">Loading…</p>}
        {rows && (
          <>
            <p className="tally">
              <strong>{unlocked.length}</strong> of {ACHIEVEMENTS.length} achievements unlocked by {rows.length} ballot{rows.length === 1 ? "" : "s"}{" "}
              <button type="button" className="link" onClick={() => setTick((t) => t + 1)}>
                Refresh
              </button>
              <span className="votes-link">
                <a href="/votes">Who voted for what &rarr;</a>
              </span>
            </p>
            <ul className="trophy-list">
              {unlocked.map(({ a, names }) => (
                <li key={a.id} className={`trophy achievement-${a.side} achievement-${a.id}`}>
                  <span className="achievement-badge" aria-hidden="true">
                    <Badge icon={a.icon} size="card" />
                  </span>
                  <div>
                    <p className="achievement-kicker">
                      {a.side === "top" ? "Top" : "Bottom"} · {names.length} {names.length === 1 ? "person" : "people"}
                    </p>
                    <h2>{a.title}</h2>
                    <ul className="trophy-names">
                      {names.map((n, i) => (
                        <li key={`${n}-${i}`}>{n}</li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
            {secret > 0 && (
              <p className="trophy-secret">
                🔒 {secret} secret achievement{secret === 1 ? "" : "s"} nobody has found yet.
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}
