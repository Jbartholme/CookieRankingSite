import { useEffect, useState } from "react";
import type { RunBoardDto, StatsTimesDto, VoterPicksDto } from "../../../src/shared/types";
import { api } from "../api";
import { achievementAwards, agreement, lovedPairs, MIN_BALLOTS, MIN_COOKIE_BALLOTS, mostDivisive, runChamps } from "../stats";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " PT";

const andNames = (xs: string[]) => {
  const x = xs.length > 4 ? [...xs.slice(0, 3), `${xs.length - 3} more`] : xs;
  return x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}`;
};
const MODE_LABEL: Record<string, string> = { beginner: "Beginner", normal: "Normal", insane: "Insane" };

/**
 * "Fun stats" under the lists: quirky awards worked out from everyone's public picks. Follows the
 * live vote count, so it refreshes as ballots arrive. Nothing about FMK or anyone's clicks.
 */
export function FunStats({ version }: { version: number | undefined }) {
  const [rows, setRows] = useState<VoterPicksDto[] | null>(null);
  const [times, setTimes] = useState<StatsTimesDto | null>(null);
  const [board, setBoard] = useState<RunBoardDto | null>(null);
  useEffect(() => {
    let live = true;
    api.votes().then((r) => live && setRows(r), () => {});
    api.statsTimes().then((r) => live && setTimes(r), () => {});
    api.runBoard().then((r) => live && setBoard(r), () => {});
    return () => {
      live = false;
    };
  }, [version]);
  if (!rows || rows.length === 0) return null;

  const items: { icon: string; title: string; text: React.ReactNode }[] = [];
  if (rows.length >= MIN_COOKIE_BALLOTS) {
    const d = mostDivisive(rows);
    if (d) items.push({ icon: "⚔️", title: "Most divisive cookie", text: <><b>{andNames(d.names)}</b>{d.names.length > 1 ? " (tied)" : ""}: {d.good} loved it and {d.bad} didn’t.</> });
    const pairs = lovedPairs(rows);
    if (pairs.length)
      items.push({
        icon: "💞",
        title: "Cookie soulmates",
        text: (
          <ul className="fun-pairs">
            {pairs.map((p) => (
              <li key={p.a + p.b}>
                People who loved <b>{p.a}</b> also loved <b>{p.b}</b> ({p.people} of {p.ofA}).
              </li>
            ))}
          </ul>
        ),
      });
  }
  const ag = agreement(rows);
  if (ag) {
    items.push({ icon: "🤝", title: "Most agreeable voter", text: <><b>{andNames(ag.agreeable.names)}</b>{ag.agreeable.names.length > 1 ? " (tied)" : ""} picked what the family likes best.</> });
    items.push({ icon: "🦹", title: "Biggest rebel", text: <><b>{andNames(ag.rebel.names)}</b>{ag.rebel.names.length > 1 ? " (tied)" : ""} marched to a different cookie drum.</> });
  }
  if (times?.first) items.push({ icon: "🥇", title: "First voter", text: <><b>{times.first.name}</b>, at {when(times.first.at)}.</> });
  if (times?.last && rows.length >= 2 && times.last.name !== times.first?.name) items.push({ icon: "⏰", title: "Latest voter so far", text: <><b>{times.last.name}</b>, at {when(times.last.at)}.</> });
  const aw = achievementAwards(rows);
  if (aw.most) items.push({ icon: "🏆", title: "Most achievements", text: <><b>{andNames(aw.most.names)}</b>{aw.most.names.length > 1 ? " (tied)" : ""} with {aw.most.count}.</> });
  if (aw.rarest) items.push({ icon: "💎", title: "Rarest achievement", text: <><b>{aw.rarest.title}</b>, earned only by {andNames(aw.rarest.names)}.</> });
  const champs = board ? runChamps(board) : [];
  if (champs.length)
    items.push({
      icon: "🦌",
      title: "Reindeer Run champs",
      text: (
        <ul className="fun-pairs">
          {champs.map((c) => (
            <li key={c.mode}>
              {MODE_LABEL[c.mode]}: <b>{andNames(c.names)}</b> ({c.cookies} cookies)
            </li>
          ))}
        </ul>
      ),
    });

  const waiting = rows.length < MIN_BALLOTS;
  return (
    <section className="fun-stats" aria-label="Fun stats">
      <h2 className="group-title">Fun stats</h2>
      {waiting && <p className="muted">More stats appear once {MIN_BALLOTS} ballots are in.</p>}
      {items.length === 0 ? null : (
        <ul className="fun-grid">
          {items.map((i) => (
            <li key={i.title} className="fun-card">
              <span className="fun-icon" aria-hidden="true">{i.icon}</span>
              <div>
                <p className="fun-title">{i.title}</p>
                <div className="fun-text">{i.text}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
