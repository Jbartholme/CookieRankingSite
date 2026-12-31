import type { FmkPlayDto, FmkResultsDto } from "../../shared/types";
import { getCookies, getDb } from "./data";

interface PlayRow {
  name: string | null;
  fuck_id: string;
  marry_id: string;
  kill_id: string;
  created_at: string;
}

// The scoreboard page refreshes every 20 seconds and a tally reads every round ever played, so keep the
// last one per isolate and only tally again when a newer round exists (a one-row index lookup).
// The time cap picks up cookie renames and new photos.
const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; newest: string | null; payload: FmkResultsDto }>();

export async function fmkResults(env: { DB: D1Database }, contestId: string, now: Date): Promise<FmkResultsDto> {
  const newest =
    (await env.DB.prepare(`SELECT id FROM fmk_play WHERE contest_id = ? ORDER BY created_at DESC LIMIT 1`).bind(contestId).first<{ id: string }>())?.id ?? null;
  const hit = cache.get(contestId);
  if (hit && hit.newest === newest && now.getTime() - hit.at < CACHE_MS) return hit.payload;

  const cookies = await getCookies(getDb(env.DB), contestId);
  const byId = new Map(cookies.map((k) => [k.id, k]));
  // One pass over the rounds, newest first, counted here instead of one full pass per column.
  const { results } = await env.DB
    .prepare(`SELECT name, fuck_id, marry_id, kill_id, created_at FROM fmk_play WHERE contest_id = ? ORDER BY created_at DESC`)
    .bind(contestId)
    .all<PlayRow>();
  const count = (col: "fuck_id" | "marry_id" | "kill_id") => {
    const n = new Map<string, number>();
    for (const r of results) n.set(r[col], (n.get(r[col]) ?? 0) + 1);
    return n;
  };
  const [f, m, k] = [count("fuck_id"), count("marry_id"), count("kill_id")];
  const pick = (id: string) => ({ name: byId.get(id)?.name ?? "(removed)", photoUrl: byId.get(id)?.photoUrl ?? null });
  const payload: FmkResultsDto = {
    rounds: results.length,
    cookies: cookies.map((x) => ({ id: x.id, name: x.name, photoUrl: x.photoUrl, fuck: f.get(x.id) ?? 0, marry: m.get(x.id) ?? 0, kill: k.get(x.id) ?? 0 })),
    recent: results.slice(0, 30).map((r): FmkPlayDto => ({ name: r.name, fuck: pick(r.fuck_id), marry: pick(r.marry_id), kill: pick(r.kill_id), at: r.created_at })),
  };
  cache.set(contestId, { at: now.getTime(), newest, payload });
  return payload;
}
