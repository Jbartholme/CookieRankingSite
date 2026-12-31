import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { MAX_BALLOTS_PER_DEVICE } from "../../shared/types";
import { randomToken, sign, verify } from "./crypto";
import type { AppEnv } from "../env";

// Two signed cookies:
// - cv_ballot: this device's id plus the ballots it may edit (up to 10, for a parent voting for kids).
// - cv_view:   read-only access to results after "I already voted" name lookup.
// Both are HttpOnly so page scripts can't read them, and HMAC-signed with COOKIE_SECRET.

export const BALLOT_COOKIE = "cv_ballot";
export const VIEW_COOKIE = "cv_view";
const MAX_AGE = 60 * 60 * 24 * 60; // 60 days: comfortably past the close date

export interface BallotSession {
  d: string; // device id (random). Only its SHA-256 is stored, as voter.device_hash.
  ids: string[];
}
export interface ViewSession {
  c: string; // contest id
}

type Ctx = Context<AppEnv>;

function opts(c: Ctx) {
  // Secure cookies are ignored on plain http://localhost by some browsers, so only set Secure over https.
  const secure = new URL(c.req.url).protocol === "https:";
  return { httpOnly: true, secure, sameSite: "Lax" as const, path: "/", maxAge: MAX_AGE };
}

export async function readBallotSession(c: Ctx): Promise<BallotSession | null> {
  const s = await verify<BallotSession>(getCookie(c, BALLOT_COOKIE), c.env.COOKIE_SECRET);
  if (!s || typeof s.d !== "string" || !Array.isArray(s.ids)) return null;
  return { d: s.d, ids: s.ids.filter((x): x is string => typeof x === "string").slice(0, MAX_BALLOTS_PER_DEVICE) };
}

export function newBallotSession(): BallotSession {
  return { d: randomToken(18), ids: [] };
}

export async function writeBallotSession(c: Ctx, s: BallotSession): Promise<void> {
  setCookie(c, BALLOT_COOKIE, await sign({ d: s.d, ids: s.ids.slice(0, MAX_BALLOTS_PER_DEVICE) }, c.env.COOKIE_SECRET), opts(c));
}

export async function readViewSession(c: Ctx): Promise<ViewSession | null> {
  const s = await verify<ViewSession>(getCookie(c, VIEW_COOKIE), c.env.COOKIE_SECRET);
  return s && typeof s.c === "string" ? s : null;
}

export async function writeViewSession(c: Ctx, s: ViewSession): Promise<void> {
  setCookie(c, VIEW_COOKIE, await sign(s, c.env.COOKIE_SECRET), opts(c));
}

/** Forget every ballot and view grant on this device (used by GET /reset). */
export function clearSessions(c: Ctx): void {
  const { secure } = opts(c);
  for (const name of [BALLOT_COOKIE, VIEW_COOKIE]) deleteCookie(c, name, { path: "/", secure });
}
