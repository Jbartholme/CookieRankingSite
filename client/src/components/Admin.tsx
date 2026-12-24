import { useMemo, useState } from "react";
import type { VoterPicksDto } from "../../../src/shared/types";
import { TRACK_EVENTS, type AdminRowDto } from "../../../src/shared/track";
import { earnedByRow } from "../achievements";
import { api, ApiError } from "../api";
import { matchesForRow, type CookieMatch } from "../twins";

// /admin: Jordan's private table. One row per voter with what they see on their own results page
// (achievements, Cookie Twin, Cookie Grinch, picks) plus what they clicked around on.
// Locked by the ADMIN_KEY secret. Twin, Grinch and achievements are worked out here with the same code the results page uses.

const KEY = "cookieVote.adminKey";
const pt = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const asPicks = (r: AdminRowDto): VoterPicksDto => ({
  name: r.name,
  top: r.top.map((name) => ({ name, photoUrl: null })),
  bottom: r.bottom.map((name) => ({ name, photoUrl: null })),
  newcomers: r.newcomers.map((n) => ({ name: n.name, photoUrl: null, choice: n.choice })),
  lateNight: r.lateNight,
});

const matchText = (m: CookieMatch | null) => (m ? `${m.names.join(" & ")} (${m.shared.length} shared)` : "None yet");
const newcomerText = (r: AdminRowDto) => {
  const n = (c: string) => r.newcomers.filter((x) => x.choice === c).map((x) => x.name);
  return [["Keep", n("keep")], ["Trash", n("trash")], ["NA", n("na")]].filter(([, l]) => l!.length).map(([k, l]) => `${k}: ${(l as string[]).join(", ")}`).join(" | ");
};
const clickedText = (r: AdminRowDto) =>
  r.activity.map((a) => `${TRACK_EVENTS[a.event as keyof typeof TRACK_EVENTS] ?? a.event} x${a.count}`).join("; ");
const runText = (r: AdminRowDto) => r.run.map((x) => `${x.mode}: ${x.bestCookies} cookies, ${x.bestMeters} m, ${x.plays} plays`).join("; ");

interface Line {
  r: AdminRowDto;
  achievements: string[];
  twin: CookieMatch | null;
  grinch: CookieMatch | null;
}

function csvCell(v: string) {
  return /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

export function Admin() {
  const [key, setKey] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [rows, setRows] = useState<AdminRowDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(k = key) {
    setBusy(true);
    setError(null);
    try {
      setRows(await api.adminTable(k.trim()));
      try {
        sessionStorage.setItem(KEY, k.trim());
      } catch {
        // storage blocked: just ask again next time
      }
    } catch (e) {
      setRows(null);
      setError(e instanceof ApiError ? (e.status === 404 ? "The admin table isn't turned on yet (the ADMIN_KEY secret isn't set)." : e.message) : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const lines = useMemo<Line[]>(() => {
    if (!rows) return [];
    const picks = rows.map(asPicks);
    return rows.map((r, i) => {
      const me = picks[i]!;
      const { twin, grinch } = matchesForRow(me, picks);
      return { r, achievements: earnedByRow(me).map((a) => a.title), twin, grinch };
    });
  }, [rows]);

  function download() {
    const head = ["Name", "Voted (PT)", "Last changed (PT)", "Achievements", "Cookie Twin", "Cookie Grinch", "Top", "Bottom", "Newcomers", "Clicked around", "Reindeer Run", "Shared device"];
    const body = lines.map(({ r, achievements, twin, grinch }) => [r.name, pt(r.createdAt), pt(r.updatedAt), achievements.join("; "), matchText(twin), matchText(grinch), r.top.join("; "), r.bottom.join("; "), newcomerText(r), clickedText(r), runText(r), r.sharedDevice ? "yes" : ""]);
    const csv = [head, ...body].map((l) => l.map(csvCell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "cookie-thing-voters.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <header className="band">
        <div className="band-inner">
          <p className="eyebrow">
            <a className="band-link" href="/">
              &larr; Back to the Cookie Thing
            </a>
          </p>
          <h1>Everyone&rsquo;s results</h1>
          <p className="lede">Private. One row per voter: what they see on their own results page, plus what they clicked around on.</p>
        </div>
      </header>
      <main className="wrap votes" id="main">
        {!rows && (
          <form
            className="admin-key"
            onSubmit={(e) => {
              e.preventDefault();
              void load();
            }}
          >
            <label>
              Admin key{" "}
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            </label>{" "}
            <button type="submit" className="btn" disabled={busy || !key.trim()}>
              {busy ? "Checking…" : "Open"}
            </button>
          </form>
        )}
        {error && <p className="hint error">{error}</p>}
        {rows && (
          <>
            <p className="tally">
              <strong>{rows.length}</strong> voter{rows.length === 1 ? "" : "s"} · times are Pacific{" "}
              <button type="button" className="link" onClick={() => void load()}>
                Refresh
              </button>{" "}
              <button type="button" className="link" onClick={download}>
                Download CSV
              </button>
            </p>
            <div className="votes-scroll">
              <table className="votes-board admin-board">
                <thead>
                  <tr>
                    <th className="vname">Name</th>
                    <th>Voted</th>
                    <th>Achievements</th>
                    <th>Cookie Twin</th>
                    <th>Cookie Grinch</th>
                    <th>Top</th>
                    <th>Bottom</th>
                    <th>Newcomers</th>
                    <th>Clicked around</th>
                    <th>Reindeer Run</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map(({ r, achievements, twin, grinch }) => (
                    <tr key={r.id}>
                      <td className="vname">{r.name}</td>
                      <td className="admin-wide">
                        {pt(r.createdAt)}
                        {r.updatedAt !== r.createdAt && <div className="muted">edited {pt(r.updatedAt)}</div>}
                      </td>
                      <td className="admin-wide">{achievements.length ? achievements.join(", ") : <span className="muted">None</span>}</td>
                      <td className="admin-wide">{matchText(twin)}</td>
                      <td className="admin-wide">{matchText(grinch)}</td>
                      <td className="admin-wide">{r.top.join(", ")}</td>
                      <td className="admin-wide">{r.bottom.join(", ")}</td>
                      <td className="admin-wide">{newcomerText(r) || <span className="muted">–</span>}</td>
                      <td className="admin-wide">
                        {r.activity.length ? (
                          <ul className="admin-clicks">
                            {r.activity.map((a) => (
                              <li key={a.event} title={`First ${pt(a.firstAt)}, last ${pt(a.lastAt)}`}>
                                {TRACK_EVENTS[a.event as keyof typeof TRACK_EVENTS] ?? a.event}
                                {a.count > 1 ? ` ×${a.count}` : ""}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="muted">Nothing recorded</span>
                        )}
                        {r.sharedDevice && <div className="muted">Shared phone: clicks are for everyone on it</div>}
                      </td>
                      <td className="admin-wide">{runText(r) || <span className="muted">–</span>}</td>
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
