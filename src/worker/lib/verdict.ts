import { eq } from "drizzle-orm";
import * as schema from "../db/schema";
import type { ListId, ResultsDto } from "../../shared/types";
import { sha256Hex } from "./crypto";
import { getDb } from "./data";
import { listNames } from "./results";

// Santa's verdict: one short, funny line per list, from Workers AI.
// The model only ever sees the list's title and the cookie names on it, in rank order.
// No voter names, no counts, no user free text.

export const MAX_VERDICT_CHARS = 140;
export const REGEN_EVERY_MS = 10 * 60 * 1000;

const LIST_TITLES: Record<ListId, string> = {
  classics_nice: "the Nice List for the classic Christmas cookies",
  classics_naughty: "the Naughty List for the classic Christmas cookies",
  newcomers_nice: "the Nice List for the newcomer Christmas cookies",
  newcomers_naughty: "the Naughty List for the newcomer Christmas cookies",
};

/** Minimal shape of the AI binding we use, so tests can pass a mock. */
export interface AiLike {
  run(model: string, input: { messages: { role: string; content: string }[]; max_tokens?: number }): Promise<unknown>;
}

export function buildPrompt(listId: ListId, names: string[]) {
  return [
    {
      role: "system",
      content:
        "You are Santa Claus writing one short, warm, funny, family-friendly line about Christmas cookies. " +
        "Talk only about the cookies. Never mention people. Reply with the line only: plain text, no quotes, no emoji, under 120 characters.",
    },
    {
      role: "user",
      content: `Write one line for ${LIST_TITLES[listId]}. The cookies on it, best ranked first: ${names.join(", ")}.`,
    },
  ];
}

/** Plain text, one line, at most 140 characters. Returns null if nothing usable is left. */
export function cleanVerdict(raw: unknown): string | null {
  const text =
    typeof raw === "string"
      ? raw
      : raw && typeof raw === "object" && "response" in raw && typeof (raw as { response: unknown }).response === "string"
        ? (raw as { response: string }).response
        : null;
  if (!text) return null;
  let s = text
    .replace(/<[^>]*>/g, "") // no HTML, ever (the client renders text anyway)
    .replace(/[*_`#>]/g, "") // drop stray markdown
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
  if ([...s].length > MAX_VERDICT_CHARS) s = [...s].slice(0, MAX_VERDICT_CHARS - 1).join("").trimEnd() + "…";
  return s.length >= 3 ? s : null;
}

// Per-isolate memory of the last attempt, so a failing model is not retried on every request.
const lastAttempt = new Map<string, number>();

/**
 * Regenerates any list whose cookie line-up changed, at most once per 10 minutes per list.
 * Meant to run in ctx.waitUntil so results are never delayed. Returns true if any line changed.
 */
export async function refreshVerdicts(
  env: { DB: D1Database; VERDICT_MODEL: string; VERDICTS_ENABLED: string },
  ai: AiLike | undefined,
  contestId: string,
  results: ResultsDto,
  now: Date,
): Promise<boolean> {
  if (env.VERDICTS_ENABLED !== "1" || !ai) return false;
  const db = getDb(env.DB);
  const cached = await db.select().from(schema.verdictCache).where(eq(schema.verdictCache.contestId, contestId)).all();
  const names = listNames(results);
  let changed = false;

  for (const listId of Object.keys(names) as ListId[]) {
    const list = names[listId];
    if (list.length === 0) continue; // empty list: fixed line, no model call
    const inputHash = await sha256Hex(JSON.stringify(list));
    const row = cached.find((c) => c.listId === listId);
    if (row?.inputHash === inputHash) continue;
    if (row && now.getTime() - Date.parse(row.createdAt) < REGEN_EVERY_MS) continue;
    const memKey = `${contestId}:${listId}`;
    const last = lastAttempt.get(memKey);
    if (last !== undefined && now.getTime() - last < REGEN_EVERY_MS) continue;
    lastAttempt.set(memKey, now.getTime());

    let text: string | null = null;
    try {
      text = cleanVerdict(await ai.run(env.VERDICT_MODEL, { messages: buildPrompt(listId, list), max_tokens: 60 }));
    } catch {
      text = null; // keep the last good line, or show nothing
    }
    if (!text) continue;
    await db
      .insert(schema.verdictCache)
      .values({ contestId, listId, inputHash, text, createdAt: now.toISOString() })
      .onConflictDoUpdate({
        target: [schema.verdictCache.contestId, schema.verdictCache.listId],
        set: { inputHash, text, createdAt: now.toISOString() },
      });
    changed = true;
  }
  return changed;
}

/** Test helper: forget in-memory attempt times. */
export function resetVerdictThrottle() {
  lastAttempt.clear();
}
