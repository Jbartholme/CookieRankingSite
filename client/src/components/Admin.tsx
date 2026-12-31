import { useMemo, useState } from "react";
import type { VoterPicksDto } from "../../../src/shared/types";
import { TRACK_EVENTS, type AdminFmkDto, type AdminRowDto } from "../../../src/shared/track";
import { earnedByRow } from "../achievements";
import { api, ApiError } from "../api";
import { curiosity, EGG_TOTAL, eggsFound, firstTapped, fmkRoundsFor, fmkSummary, topBy } from "../adminStats";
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
const CHOICE: Record<string, string> = { top: "Top", bottom: "Bottom", keep: "Keep", trash: "Trash", na: "NA" };
/** "Spritz (Top), Fudge (Bottom), ..." in the order they were sent, or a note when the ballot was edited. */
const orderText = (r: AdminRowDto) => (r.pickOrder ? r.pickOrder.map((p) => `${p.name} (${CHOICE[p.choice] ?? p.choice})`).join(", ") : "Edited, order not reliable");
const andList = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more` : xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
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
  const [fmk, setFmk] = useState<AdminFmkDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(k = key) {
    setBusy(true);
    setError(null);
    try {
      const table = await api.adminTable(k.trim());
      setFmk(await api.adminFmk(k.trim()).catch(() => []));
      setRows(table);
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

  const highlights = useMemo(() => {
    if (!rows) return [];
    const out: { title: string; text: string; note?: string }[] = [];
    const shared = (names: string[]) => (rows.some((r) => names.includes(r.name) && r.sharedDevice) ? "Shared phone: others on it share these clicks." : undefined);
    const curious = topBy(rows, (r) => curiosity(r).distinct, (r) => curiosity(r).total);
    if (curious) out.push({ title: "Most curious visitor", text: `${andList(curious.names)}: ${curious.value} different pages and eggs`, note: shared(curious.names) });
    const eggs = topBy(rows, eggsFound);
    if (eggs) out.push({ title: "Most Easter eggs found", text: `${andList(eggs.names)}: ${eggs.value} of ${EGG_TOTAL}`, note: shared(eggs.names) });
    const ft = firstTapped(rows);
    if (ft.cookies) out.push({ title: "Cookie tapped first most often", text: `${andList(ft.cookies.names)}: ${ft.cookies.value} of ${ft.ballots} ballots`, note: "Only ballots nobody edited." });
    else if (ft.ballots) out.push({ title: "Cookie tapped first", text: `No cookie was tapped first twice yet (${ft.ballots} ballots with a trustworthy order).` });
    return out;
  }, [rows]);
  const fmkInfo = useMemo(() => (rows ? fmkSummary(fmk, rows) : null), [rows, fmk]);

  function download() {
    const head = ["Name", "Voted (PT)", "Last changed (PT)", "Achievements", "Cookie Twin", "Cookie Grinch", "Top", "Bottom", "Newcomers", "Pick order", "Clicked around", "Easter eggs found", "FMK rounds (by name)", "Reindeer Run", "Shared device"];
    const body = lines.map(({ r, achievements, twin, grinch }) => [r.name, pt(r.createdAt), pt(r.updatedAt), achievements.join("; "), matchText(twin), matchText(grinch), r.top.join("; "), r.bottom.join("; "), newcomerText(r), orderText(r), clickedText(r), `${eggsFound(r)} of ${EGG_TOTAL}`, String(fmkRoundsFor(r.name, fmk)), runText(r), r.sharedDevice ? "yes" : ""]);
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
            <section className="admin-highlights" aria-label="Highlights">
              <h2>Highlights</h2>
              <ul>
                {highlights.map((h) => (
                  <li key={h.title}>
                    <b>{h.title}:</b> {h.text}
                    {h.note && <span className="muted"> {h.note}</span>}
                  </li>
                ))}
                {fmkInfo && fmkInfo.rounds > 0 && (
                  <>
                    <li>
                      <b>FMK:</b> {fmkInfo.rounds} rounds, {fmkInfo.named} with a name typed.
                      {fmkInfo.married && <> Most married: {andList(fmkInfo.married.names)} ({fmkInfo.married.value}).</>}
                      {fmkInfo.killed && <> Most killed: {andList(fmkInfo.killed.names)} ({fmkInfo.killed.value}).</>}
                    </li>
                    {fmkInfo.players.length > 0 && (
                      <li>
                        <b>FMK by name:</b> {fmkInfo.players.slice(0, 8).map((p) => `${p.name} ${p.rounds}${p.voter ? "" : " (no ballot by that name)"}`).join(", ")}
                        <span className="muted"> Names are typed by hand and not tied to a ballot, so a match is a guess.</span>
                      </li>
                    )}
                  </>
                )}
                {highlights.length === 0 && !fmkInfo?.rounds && <li className="muted">Nothing to show yet.</li>}
              </ul>
            </section>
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
                    <th>Pick order</th>
                    <th>Clicked around</th>
                    <th>Eggs</th>
                    <th>FMK rounds</th>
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
                      <td className="admin-wide">{r.pickOrder ? orderText(r) : <span className="muted">{orderText(r)}</span>}</td>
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
                      <td>{eggsFound(r)} of {EGG_TOTAL}</td>
                      <td title="Matched by the typed name only">{fmkRoundsFor(r.name, fmk) || <span className="muted">–</span>}</td>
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
