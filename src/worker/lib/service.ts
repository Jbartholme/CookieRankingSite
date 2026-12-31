import type { ResultsDto } from "../../shared/types";
import type { Env } from "../env";
import { computeLiveResults, getDb, getSnapshot, isOpen, type ContestRow } from "./data";
import { refreshVerdicts } from "./verdict";

/** Final snapshot once voting is closed and the closing job has frozen it; otherwise live from D1. */
export async function currentResults(env: Env, contest: ContestRow, now: Date): Promise<ResultsDto> {
  if (!isOpen(contest, now)) {
    const snap = await getSnapshot(getDb(env.DB), contest.id);
    if (snap) return snap;
  }
  return computeLiveResults(env, contest, now);
}

// Per-isolate cache so the 5-second polling fallback costs little on D1 reads. Tallying reads every
// vote, and D1's daily row limit is shared by every site on the account, so only tally again when the
// contest row (already read on each request) says something changed. The time cap picks up what the
// version doesn't track: Santa's lines, cookie renames and new photos.
const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; key: string; payload: ResultsDto }>();

export function invalidateResultsCache(contestId: string) {
  cache.delete(contestId);
}

export async function cachedResults(env: Env, contest: ContestRow, now: Date, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<ResultsDto> {
  const key = [contest.resultsVersion, contest.closedAt, isOpen(contest, now)].join("|");
  const hit = cache.get(contest.id);
  if (hit && hit.key === key && now.getTime() - hit.at < CACHE_MS) return hit.payload;
  const payload = await currentResults(env, contest, now);
  cache.set(contest.id, { at: now.getTime(), key, payload });
  // Santa's verdict is generated in the background; until a line exists the client shows nothing.
  if (!payload.final && ctx) {
    ctx.waitUntil(
      refreshVerdicts(env, env.AI as never, contest.id, payload, now)
        .then((changed) => (changed ? notifyRoom(env, contest) : undefined))
        .catch(() => undefined),
    );
  }
  return payload;
}

export function roomFor(env: Env, contest: Pick<ContestRow, "slug">) {
  return env.RESULTS_ROOM.get(env.RESULTS_ROOM.idFromName(contest.slug));
}

/** Tells the live room that results changed. Never lets a room problem fail a ballot write. */
export async function notifyRoom(env: Env, contest: ContestRow): Promise<void> {
  try {
    invalidateResultsCache(contest.id);
    await roomFor(env, contest).changed(contest.id);
  } catch (err) {
    console.error("results room ping failed", err);
  }
}
