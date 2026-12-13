import { useEffect, useState } from "react";
import type { PickedCookieDto, VoterPicksDto } from "../../../src/shared/types";
import { api, ApiError } from "../api";

// /votes: every ballot, one row per person, laid out like the results page.
// The name stays put on the left; the picks (Top, Bottom, then every newcomer) scroll sideways.

function Chip({ c, tag }: { c: PickedCookieDto; tag?: "keep" | "trash" | "na" | null }) {
  return (
    <span className={`vchip${tag ? ` vchip-${tag}` : ""}`}>
      <span className="vchip-photo">{c.photoUrl ? <img src={c.photoUrl} alt="" loading="lazy" decoding="async" /> : null}</span>
      <span className="vchip-name">{c.name}</span>
      {tag !== undefined && <span className="vchip-tag">{tag === "keep" ? "Keep" : tag === "trash" ? "Trash" : tag === "na" ? "NA" : "–"}</span>}
    </span>
  );
}

export function Votes() {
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

  return (
    <>
      <header className="band">
        <div className="band-inner">
          <p className="eyebrow">
            <a className="band-link" href="/">
              &larr; Back to the Cookie Thing
            </a>
          </p>
          <h1>Who voted for what</h1>
          <p className="lede">Every ballot, one row each. Swipe sideways to see all the picks.</p>
        </div>
      </header>
      <main className="wrap votes" id="main">
        {error && <p className="hint error">{error}</p>}
        {!rows && !error && <p className="muted">Loading…</p>}
        {rows && (
          <>
            <p className="tally">
              <strong>{rows.length}</strong> ballot{rows.length === 1 ? "" : "s"}{" "}
              <button type="button" className="link" onClick={() => setTick((t) => t + 1)}>
                Refresh
              </button>
            </p>
            <div className="votes-scroll">
              <table className="votes-board">
                <thead>
                  <tr>
                    <th className="vname">Name</th>
                    <th className="vgroup vgroup-top">Top picks</th>
                    <th className="vgroup vgroup-bottom">Bottom picks</th>
                    <th className="vgroup">Newcomers</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.name}-${i}`}>
                      <th scope="row" className="vname">
                        {r.name}
                      </th>
                      <td className="vgroup vgroup-top">
                        <div className="vchips">{r.top.map((c) => <Chip key={c.name} c={c} />)}</div>
                      </td>
                      <td className="vgroup vgroup-bottom">
                        <div className="vchips">{r.bottom.map((c) => <Chip key={c.name} c={c} />)}</div>
                      </td>
                      <td className="vgroup">
                        <div className="vchips">{r.newcomers.map((c) => <Chip key={c.name} c={c} tag={c.choice} />)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </>
  );
}
