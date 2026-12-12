import { useEffect, useState } from "react";
import type { VoterPicksDto } from "../../../src/shared/types";
import { api, ApiError } from "../api";
import { pacificDateTime } from "../time";

// /votes: every ballot, by name, with exactly what each person picked. Open to everyone.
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
    <main className="wrap host" id="main">
      <p>
        <a href="/">&larr; Back to the cookie vote</a>
      </p>
      <h1>Who voted for what</h1>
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
          <div className="host-scroll">
            <table className="host-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Top</th>
                  <th>Bottom</th>
                  <th>Keep</th>
                  <th>Trash</th>
                  <th>Last changed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.name}-${r.updatedAt}-${i}`}>
                    <th scope="row">{r.name}</th>
                    <td>{r.top.join(", ")}</td>
                    <td>{r.bottom.join(", ")}</td>
                    <td>{r.keep.join(", ")}</td>
                    <td>{r.trash.join(", ")}</td>
                    <td className="when">{pacificDateTime(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
