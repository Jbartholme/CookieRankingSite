import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import * as schema from "./db/schema";
import type { AppEnv as AppEnvBase, Deps } from "./env";
import { isRunMode, RUN_MODES, runProblem, type RunMode } from "../shared/run";
import { lateNightBallot } from "../shared/late-night";
import { CLASSIC_MIN, CLASSIC_PICKS, MAX_BALLOTS_PER_DEVICE, type Choice, type ContestDto, type VoterPicksDto, type MyBallotDto, type RunBoardDto, type RunBoardRow, type RunFinishDto, type RunModeBoard, type FmkResultsDto, type FmkPlayDto, type StatsTimesDto } from "../shared/types";
import { cleanDisplayName, displayNameError, normalizeName } from "../shared/normalize";
import { randomToken, sha256Hex } from "./lib/crypto";
import { getCookies, getCurrentContest, getDb, isOpen, ownedVoterIds, type ContestRow } from "./lib/data";
import { hit, ipHash } from "./lib/ratelimit";
import { cachedResults, notifyRoom, roomFor } from "./lib/service";
import {
  clearSessions,
  newBallotSession,
  readBallotSession,
  readViewSession,
  writeBallotSession,
  writeViewSession,
} from "./lib/session";
import { verifyTurnstile } from "./lib/turnstile";
import { qrSvg } from "./lib/qr";
import { TRACK_IDS, type ActivityDto, type AdminFmkDto, type AdminRowDto } from "../shared/track";
import { securityHeaders } from "./lib/headers";

type AppEnv = AppEnvBase;
type Ctx = Context<AppEnv>;

// ---- Validation at the boundary (zod) ----

const choiceSchema = z.enum(["top", "bottom", "keep", "trash", "na"]);
const ballotSchema = z.object({
  name: z.string().max(200),
  picks: z.record(z.string().max(64), choiceSchema).refine((p) => Object.keys(p).length <= 200, "Too many picks"),
  ballotId: z.string().max(64).optional(),
  turnstileToken: z.string().max(2048).optional(),
});
const claimSchema = z.object({ token: z.string().min(10).max(200) });
const runStartSchema = z.object({ ballotId: z.string().min(1).max(64), mode: z.enum(["beginner", "normal", "insane"]).default("normal") });
const runFinishSchema = z.object({ runId: z.string().min(1).max(64), cookies: z.number().int().min(0).max(100_000), meters: z.number().int().min(0).max(100_000) });
const fmkSchema = z.object({
  name: z.string().max(200).optional(),
  fuck: z.string().min(1).max(64),
  marry: z.string().min(1).max(64),
  kill: z.string().min(1).max(64),
});
const trackSchema = z.object({ event: z.enum(TRACK_IDS) });
const lookupSchema = z.object({ name: z.string().max(200) });

const err = (c: Ctx, status: 400 | 403 | 404 | 409 | 410 | 429 | 503, error: string, message: string) =>
  c.json({ error, message }, status);

async function readJson<T>(c: Ctx, s: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = s.safeParse(await c.req.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Picks must follow the contest rules exactly:
 * - Classics: 3 to 5 Top and 3 to 5 Bottom (a cookie is one or the other, never both); others have no row.
 * - Newcomers: every newcomer gets exactly one Keep, Trash or NA (didn't get one), except "limited" ones (not shipped
 *   to every household), which may be left unrated.
 * - Every cookie id must belong to this contest.
 */
export function validatePicks(
  picks: Record<string, Choice>,
  cookies: { id: string; grp: "classic" | "newcomer"; limited?: boolean }[],
): string | null {
  const byId = new Map(cookies.map((c) => [c.id, c.grp]));
  let top = 0;
  let bottom = 0;
  for (const [id, choice] of Object.entries(picks)) {
    const grp = byId.get(id);
    if (!grp) return "That ballot includes a cookie that isn't in this contest. Please reload the page.";
    if (grp === "classic") {
      if (choice === "top") top++;
      else if (choice === "bottom") bottom++;
      else return "Classics take Top or Bottom only.";
    } else if (choice !== "keep" && choice !== "trash" && choice !== "na") {
      return "Newcomers take Keep, Trash or NA only.";
    }
  }
  if (top < CLASSIC_MIN || top > CLASSIC_PICKS || bottom < CLASSIC_MIN || bottom > CLASSIC_PICKS)
    return `Pick ${CLASSIC_MIN} to ${CLASSIC_PICKS} Top and ${CLASSIC_MIN} to ${CLASSIC_PICKS} Bottom classics.`;
  const missing = cookies.filter((c) => c.grp === "newcomer" && !c.limited && !picks[c.id]);
  if (missing.length) return "Please mark every newcomer Keep, Trash or NA.";
  return null;
}

/** May this request see results? A ballot or view cookie for this contest, or voting has closed. */
async function canSeeResults(c: Ctx, contest: ContestRow): Promise<boolean> {
  if (!isOpen(contest, c.var.deps.now())) return true;
  const view = await readViewSession(c);
  if (view?.c === contest.id) return true;
  const session = await readBallotSession(c);
  if (!session) return false;
  return (await ownedVoterIds(getDb(c.env.DB), contest.id, session.ids)).length > 0;
}

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("deps", deps);
    await next();
  });
  // Old addresses (cookies.kyngrove.com, www) go to the real one, keeping the path.
  app.use("*", async (c, next) => {
    const host = new URL(c.req.url).host.toLowerCase();
    const legacy = (c.env.LEGACY_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (legacy.includes(host)) {
      const url = new URL(c.req.url);
      const target = new URL(url.pathname + url.search, c.env.PUBLIC_URL);
      return c.redirect(target.toString(), 301);
    }
    await next();
  });
  app.use("*", securityHeaders());
  // The secret FMK pages stay out of search engines (nothing links to them either).
  app.use("*", async (c, next) => {
    await next();
    if (/^\/(fmk|admin)/.test(new URL(c.req.url).pathname.toLowerCase()) && c.res.status !== 101) c.res.headers.set("X-Robots-Tag", "noindex");
  });
  // Same-origin JSON only. 16 KB is plenty for a ballot of ~30 cookies.
  app.use("/api/*", bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: "too_large", message: "That request is too big." }, 413) }));
  app.use("/api/*", async (c, next) => {
    if (c.req.method === "POST") {
      // Browsers always send Origin on cross-site POSTs; refuse any that isn't ours.
      const origin = c.req.header("Origin");
      if (origin && origin !== new URL(c.req.url).origin) return err(c, 403, "cross_origin", "Requests must come from this site.");
      if (!(c.req.header("Content-Type") ?? "").includes("application/json")) return err(c, 400, "bad_request", "Send JSON.");
    }
    await next();
  });

  app.onError((e, c) => {
    console.error(e);
    return c.json({ error: "server_error", message: "Something went wrong. Please try again." }, 500);
  });

  // ---- GET /reset: make this browser a brand-new voter ----
  // Clears this device's ballot and view cookies (HttpOnly, so only the server can), then sends the
  // page to /?fresh=1, where the client also clears its saved draft and settings. Ballots already
  // submitted stay in the database; this only forgets them on this device.
  app.get("/reset", (c) => {
    clearSessions(c);
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    return c.redirect("/?fresh=1", 302);
  });

  // ---- GET /api/contest ----
  app.get("/api/contest", async (c) => {
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const body: ContestDto = {
      title: contest.title,
      slug: contest.slug,
      closesAt: contest.closesAt,
      status: isOpen(contest, c.var.deps.now()) ? "open" : "closed",
      cookies: await getCookies(db, contest.id),
      musicUrl: contest.musicKey ? `/audio/${contest.musicKey}` : null,
      turnstileSiteKey: c.env.TURNSTILE_SITE_KEY,
      publicUrl: c.env.PUBLIC_URL,
    };
    c.header("Cache-Control", "no-store");
    return c.json(body);
  });

  // ---- POST /api/ballot ----
  app.post("/api/ballot", async (c) => {
    const body = await readJson(c, ballotSchema);
    if (!body) return err(c, 400, "bad_request", "That ballot didn't look right. Please reload and try again.");

    // Bot check first, before touching anything else.
    const human = await verifyTurnstile(body.turnstileToken, c.env.TURNSTILE_SECRET, c.req.header("CF-Connecting-IP") ?? null, c.var.deps.fetch);
    if (!human) return err(c, 403, "turnstile", "Please try again.");

    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const now = c.var.deps.now();
    if (!isOpen(contest, now)) return err(c, 410, "closed", "Voting has closed. Thanks for playing! The results are public now.");

    const hash = await ipHash(c.req.raw, c.env.IP_SALT);
    if (!(await hit(c.env.DB, "ballot", hash, now))) {
      return err(c, 429, "rate_limited", "Too many ballots from this network in the last hour. Please try again a bit later.");
    }

    const nameError = displayNameError(body.name);
    if (nameError) return err(c, 400, "bad_name", nameError);
    const nameDisplay = cleanDisplayName(body.name);
    const nameNorm = normalizeName(body.name);

    const cookies = await getCookies(db, contest.id);
    const pickError = validatePicks(body.picks, cookies);
    if (pickError) return err(c, 400, "bad_picks", pickError);

    const session = (await readBallotSession(c)) ?? newBallotSession();
    const owned = await ownedVoterIds(db, contest.id, session.ids);
    const deviceHash = await sha256Hex(session.d);
    const nowIso = now.toISOString();
    // Two different people can share a name (cousins named Emma on their own phones): that's fine.
    // Only one device holding two ballots under the same name is blocked, since that is
    // almost always the same person voting twice by accident.
    const nameTaken = async (exceptId?: string) => {
      const others = owned.filter((id) => id !== exceptId);
      if (others.length === 0) return false;
      const hit = await db
        .select({ id: schema.voter.id })
        .from(schema.voter)
        .where(and(eq(schema.voter.contestId, contest.id), eq(schema.voter.nameNorm, nameNorm), inArray(schema.voter.id, others)))
        .get();
      return !!hit;
    };
    const TAKEN = "This device already has a ballot with that name. Tap Edit on the results page, or add a last initial.";

    let voterId: string;
    let recoveryToken: string | undefined;
    const statements: D1PreparedStatement[] = [];

    if (body.ballotId) {
      // Update: only a ballot this device owns (from its signed cookie).
      if (!owned.includes(body.ballotId)) return err(c, 403, "not_yours", "This device can't change that ballot.");
      if (await nameTaken(body.ballotId)) return err(c, 409, "name_taken", TAKEN);
      voterId = body.ballotId;
      statements.push(
        c.env.DB.prepare(
          `UPDATE voter SET name_display = ?, name_norm = ?, device_hash = ?, ip_hash = ?, updated_at = ? WHERE id = ?`,
        ).bind(nameDisplay, nameNorm, deviceHash, hash, nowIso, voterId),
        c.env.DB.prepare(`DELETE FROM vote WHERE voter_id = ?`).bind(voterId),
      );
    } else {
      if (await nameTaken()) return err(c, 409, "name_taken", TAKEN);
      if (owned.length >= MAX_BALLOTS_PER_DEVICE) {
        return err(c, 400, "device_full", `One device can hold up to ${MAX_BALLOTS_PER_DEVICE} ballots. Please use another phone.`);
      }
      voterId = crypto.randomUUID();
      recoveryToken = randomToken(32);
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO voter (id, contest_id, name_display, name_norm, device_hash, ip_hash, recovery_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(voterId, contest.id, nameDisplay, nameNorm, deviceHash, hash, await sha256Hex(recoveryToken), nowIso, nowIso),
      );
    }
    for (const [cookieId, choice] of Object.entries(body.picks)) {
      statements.push(c.env.DB.prepare(`INSERT INTO vote (voter_id, cookie_id, choice) VALUES (?, ?, ?)`).bind(voterId, cookieId, choice));
    }
    statements.push(c.env.DB.prepare(`UPDATE contest SET results_version = results_version + 1 WHERE id = ?`).bind(contest.id));

    // D1 runs a batch as one transaction: all of it lands or none of it does.
    await c.env.DB.batch(statements);

    const ids = [voterId, ...owned.filter((i) => i !== voterId)];
    await writeBallotSession(c, { d: session.d, ids });
    c.executionCtx.waitUntil(notifyRoom(c.env, contest));
    return c.json(recoveryToken ? { ok: true, ballotId: voterId, recoveryToken } : { ok: true, ballotId: voterId });
  });

  // ---- GET /api/ballot/mine ----
  app.get("/api/ballot/mine", async (c) => {
    c.header("Cache-Control", "no-store");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    const session = await readBallotSession(c);
    if (!contest || !session) return c.json([]);
    const ids = await ownedVoterIds(db, contest.id, session.ids);
    if (!ids.length) return c.json([]);
    const voters = await db.select().from(schema.voter).where(inArray(schema.voter.id, ids)).all();
    const votes = await db.select().from(schema.vote).where(inArray(schema.vote.voterId, ids)).all();
    const out: MyBallotDto[] = ids.map((id) => ({
      ballotId: id,
      name: voters.find((v) => v.id === id)?.nameDisplay ?? "",
      picks: Object.fromEntries(votes.filter((v) => v.voterId === id).map((v) => [v.cookieId, v.choice])),
      lateNight: (() => {
        const v = voters.find((x) => x.id === id);
        return lateNightBallot(v?.createdAt, v?.updatedAt);
      })(),
    }));
    return c.json(out);
  });

  // ---- POST /api/ballot/claim (personal link) ----
  app.post("/api/ballot/claim", async (c) => {
    const body = await readJson(c, claimSchema);
    if (!body) return err(c, 400, "bad_request", "That link doesn't look right.");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const now = c.var.deps.now();
    if (!(await hit(c.env.DB, "ballot", await ipHash(c.req.raw, c.env.IP_SALT), now))) {
      return err(c, 429, "rate_limited", "Too many tries from this network. Please wait a bit.");
    }
    const found = await db
      .select({ id: schema.voter.id })
      .from(schema.voter)
      .where(and(eq(schema.voter.contestId, contest.id), eq(schema.voter.recoveryHash, await sha256Hex(body.token))))
      .get();
    if (!found) return err(c, 404, "not_found", "That personal link doesn't match a ballot.");
    const session = (await readBallotSession(c)) ?? newBallotSession();
    const owned = await ownedVoterIds(db, contest.id, session.ids);
    if (!owned.includes(found.id) && owned.length >= MAX_BALLOTS_PER_DEVICE) {
      return err(c, 400, "device_full", `One device can hold up to ${MAX_BALLOTS_PER_DEVICE} ballots.`);
    }
    await writeBallotSession(c, { d: session.d, ids: [found.id, ...owned.filter((i) => i !== found.id)] });
    return c.json({ ok: true, ballotId: found.id });
  });

  // ---- POST /api/results/lookup ("I already voted") ----
  app.post("/api/results/lookup", async (c) => {
    const body = await readJson(c, lookupSchema);
    if (!body) return err(c, 400, "bad_request", "Please enter a name.");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    if (!(await hit(c.env.DB, "lookup", await ipHash(c.req.raw, c.env.IP_SALT), c.var.deps.now()))) {
      return err(c, 429, "rate_limited", "Too many lookups from this network. Please wait a bit.");
    }
    const found = await db
      .select({ id: schema.voter.id })
      .from(schema.voter)
      .where(and(eq(schema.voter.contestId, contest.id), eq(schema.voter.nameNorm, normalizeName(body.name))))
      .get();
    if (!found) return err(c, 404, "not_found", "No ballot under that name.");
    await writeViewSession(c, { c: contest.id });
    return c.json({ ok: true });
  });

  // ---- GET /api/votes (the "who voted for what" page, open to everyone) ----
  app.get("/api/votes", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const voters = await db
      .select({ id: schema.voter.id, name: schema.voter.nameDisplay, createdAt: schema.voter.createdAt, updatedAt: schema.voter.updatedAt })
      .from(schema.voter)
      .where(eq(schema.voter.contestId, contest.id))
      .all();
    const cookies = await getCookies(db, contest.id);
    const byId = new Map(cookies.map((k) => [k.id, { name: k.name, photoUrl: k.photoUrl }]));
    const newcomerList = cookies.filter((k) => k.grp === "newcomer");
    const votes = voters.length
      ? await db
          .select({ voterId: schema.vote.voterId, cookieId: schema.vote.cookieId, choice: schema.vote.choice })
          .from(schema.vote)
          .where(inArray(schema.vote.voterId, voters.map((v) => v.id)))
          .all()
      : [];
    const rows: VoterPicksDto[] = voters
      .map((v) => {
        const mine = votes.filter((x) => x.voterId === v.id);
        const pick = (ch: Choice) =>
          mine
            .filter((x) => x.choice === ch)
            .map((x) => byId.get(x.cookieId) ?? { name: "?", photoUrl: null })
            .sort((a, b) => a.name.localeCompare(b.name));
        const choiceOf = new Map(mine.map((x) => [x.cookieId, x.choice]));
        const newcomers = newcomerList
          .map((k) => {
            const ch = choiceOf.get(k.id);
            return { name: k.name, photoUrl: k.photoUrl, limited: k.limited, choice: ch === "keep" || ch === "trash" || ch === "na" ? ch : null };
          })
          // A skipped "not shipped to everyone" newcomer isn't worth a blank chip.
          .filter((k) => k.choice || !k.limited)
          .map(({ limited: _limited, ...k }) => k);
        return { name: v.name ?? "(removed)", top: pick("top"), bottom: pick("bottom"), newcomers, lateNight: lateNightBallot(v.createdAt, v.updatedAt) };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return c.json(rows);
  });

  // ---- GET /api/stats/times: first and latest ballot, for the fun stats (public, names and times only) ----
  app.get("/api/stats/times", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const one = async (dir: "ASC" | "DESC") =>
      (await c.env.DB
        .prepare(`SELECT name_display AS name, created_at AS at FROM voter WHERE contest_id = ? AND name_display IS NOT NULL ORDER BY created_at ${dir}, id ${dir} LIMIT 1`)
        .bind(contest.id)
        .first<{ name: string; at: string }>()) ?? null;
    const out: StatsTimesDto = { first: await one("ASC"), last: await one("DESC") };
    return c.json(out);
  });

  // ---- Reindeer Run: scores ----
  // start: the server opens a run (and stamps the time) for a ballot this device owns.
  app.post("/api/run/start", async (c) => {
    const body = await readJson(c, runStartSchema);
    if (!body) return err(c, 400, "bad_request", "That didn't look right.");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const session = await readBallotSession(c);
    const owned = session ? await ownedVoterIds(db, contest.id, session.ids) : [];
    if (!owned.includes(body.ballotId)) return err(c, 403, "not_yours", "Scores can only be saved for a ballot on this device.");
    const now = c.var.deps.now();
    if (!(await hit(c.env.DB, "run", await ipHash(c.req.raw, c.env.IP_SALT), now))) {
      return err(c, 429, "rate_limited", "Wow, so many runs! Take a cookie break and try again in a bit.");
    }
    const runId = crypto.randomUUID();
    await c.env.DB.batch([
      // Old unfinished runs are just litter; sweep them as we go.
      c.env.DB.prepare(`DELETE FROM run_session WHERE started_at < ?`).bind(new Date(now.getTime() - 24 * 3_600_000).toISOString()),
      c.env.DB.prepare(`INSERT INTO run_session (id, contest_id, voter_id, mode, started_at) VALUES (?, ?, ?, ?, ?)`).bind(runId, contest.id, body.ballotId, body.mode, now.toISOString()),
    ]);
    c.header("Cache-Control", "no-store");
    return c.json({ ok: true, runId });
  });

  // finish: closes the run exactly once, checks the score against the server's own clock, keeps personal bests.
  app.post("/api/run/finish", async (c) => {
    const body = await readJson(c, runFinishSchema);
    if (!body) return err(c, 400, "bad_request", "That score didn't look right.");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const session = await readBallotSession(c);
    const owned = session ? await ownedVoterIds(db, contest.id, session.ids) : [];
    const now = c.var.deps.now();
    const nowIso = now.toISOString();
    // Single use: only the first finish for a run id gets a row back.
    if (owned.length === 0) return err(c, 409, "run_closed", "That run can't be counted.");
    const run = await c.env.DB
      .prepare(
        `UPDATE run_session SET finished_at = ?
          WHERE id = ? AND contest_id = ? AND finished_at IS NULL AND voter_id IN (${owned.map(() => "?").join(",")})
          RETURNING voter_id, mode, started_at`,
      )
      .bind(nowIso, body.runId, contest.id, ...owned)
      .first<{ voter_id: string; mode: string; started_at: string }>();
    if (!run) return err(c, 409, "run_closed", "That run was already counted.");
    const mode: RunMode = isRunMode(run.mode) ? run.mode : "normal";
    const problem = runProblem(mode, body.cookies, body.meters, now.getTime() - Date.parse(run.started_at));
    if (problem) return err(c, 400, "invalid_run", problem);

    const before = await c.env.DB
      .prepare(`SELECT best_cookies, best_meters FROM run_best WHERE voter_id = ? AND mode = ?`)
      .bind(run.voter_id, mode)
      .first<{ best_cookies: number; best_meters: number }>();
    await c.env.DB
      .prepare(
        `INSERT INTO run_best (voter_id, mode, contest_id, best_cookies, best_meters, cookies_at, meters_at, plays)
         VALUES (?1, ?6, ?2, ?3, ?4, ?5, ?5, 1)
         ON CONFLICT (voter_id, mode) DO UPDATE SET
           best_cookies = MAX(best_cookies, excluded.best_cookies)
         , cookies_at = CASE WHEN excluded.best_cookies > best_cookies THEN excluded.cookies_at ELSE cookies_at END
         , best_meters = MAX(best_meters, excluded.best_meters)
         , meters_at = CASE WHEN excluded.best_meters > best_meters THEN excluded.meters_at ELSE meters_at END
         , plays = plays + 1`,
      )
      .bind(run.voter_id, contest.id, body.cookies, body.meters, nowIso, mode)
      .run();
    const mine = await c.env.DB
      .prepare(`SELECT best_cookies, best_meters, cookies_at, meters_at FROM run_best WHERE voter_id = ? AND mode = ?`)
      .bind(run.voter_id, mode)
      .first<{ best_cookies: number; best_meters: number; cookies_at: string; meters_at: string }>();
    if (!mine) throw new Error("run_best row missing after upsert");
    const rank = async (col: "best_cookies" | "best_meters", at: "cookies_at" | "meters_at") =>
      ((await c.env.DB
        .prepare(`SELECT COUNT(*) AS n FROM run_best WHERE contest_id = ? AND mode = ? AND (${col} > ? OR (${col} = ? AND ${at} < ?))`)
        .bind(contest.id, mode, mine[col], mine[col], mine[at])
        .first<{ n: number }>())?.n ?? 0) + 1;
    const players = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM run_best WHERE contest_id = ? AND mode = ?`).bind(contest.id, mode).first<{ n: number }>())?.n ?? 1;
    const out: RunFinishDto = {
      ok: true,
      mode,
      bestCookies: mine.best_cookies,
      bestMeters: mine.best_meters,
      newCookiesBest: body.cookies > (before?.best_cookies ?? 0),
      newMetersBest: body.meters > (before?.best_meters ?? 0),
      rankCookies: await rank("best_cookies", "cookies_at"),
      rankMeters: await rank("best_meters", "meters_at"),
      players,
    };
    c.header("Cache-Control", "no-store");
    return c.json(out);
  });

  // leaderboard: public like /votes. Top 20 of each board, best first, earlier score wins ties.
  app.get("/api/run/leaderboard", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const session = await readBallotSession(c);
    const owned = new Set(session ? await ownedVoterIds(db, contest.id, session.ids) : []);
    const board = async (mode: RunMode, col: "best_cookies" | "best_meters", at: "cookies_at" | "meters_at"): Promise<RunBoardRow[]> => {
      const { results } = await c.env.DB
        .prepare(
          `SELECT b.voter_id AS id, v.name_display AS name, b.${col} AS value
             FROM run_best b JOIN voter v ON v.id = b.voter_id
            WHERE b.contest_id = ? AND b.mode = ? AND b.${col} > 0
            ORDER BY b.${col} DESC, b.${at} ASC, b.voter_id ASC
            LIMIT 20`,
        )
        .bind(contest.id, mode)
        .all<{ id: string; name: string | null; value: number }>();
      return results.map((r) => ({ name: r.name ?? "(removed)", value: r.value, mine: owned.has(r.id) }));
    };
    const modeBoard = async (mode: RunMode): Promise<RunModeBoard> => ({
      cookies: await board(mode, "best_cookies", "cookies_at"),
      meters: await board(mode, "best_meters", "meters_at"),
      players: (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM run_best WHERE contest_id = ? AND mode = ?`).bind(contest.id, mode).first<{ n: number }>())?.n ?? 0,
    });
    const out = Object.fromEntries(await Promise.all(RUN_MODES.map(async (m) => [m, await modeBoard(m)]))) as RunBoardDto;
    return c.json(out);
  });

  // ---- The secret /FMK game ----
  // Nothing on the site links here. Plays live in their own table and never touch the ballots.
  app.post("/api/fmk", async (c) => {
    const body = await readJson(c, fmkSchema);
    if (!body) return err(c, 400, "bad_request", "That round didn't look right. Please reload and try again.");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const now = c.var.deps.now();
    if (!(await hit(c.env.DB, "fmk", await ipHash(c.req.raw, c.env.IP_SALT), now))) {
      return err(c, 429, "rate_limited", "Whoa, slow down! Take a cookie break and try again in a bit.");
    }
    const ids = [body.fuck, body.marry, body.kill];
    if (new Set(ids).size !== 3) return err(c, 400, "bad_round", "Three different cookies, one each.");
    const known = new Set((await getCookies(db, contest.id)).map((k) => k.id));
    if (!ids.every((id) => known.has(id))) return err(c, 400, "bad_round", "That round includes a cookie that isn't in this contest. Please reload the page.");
    const name = cleanDisplayName(body.name ?? "");
    if (name && displayNameError(name)) return err(c, 400, "bad_name", displayNameError(name)!);
    await c.env.DB
      .prepare(`INSERT INTO fmk_play (id, contest_id, name, fuck_id, marry_id, kill_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), contest.id, name || null, body.fuck, body.marry, body.kill, now.toISOString())
      .run();
    c.header("Cache-Control", "no-store");
    return c.json({ ok: true });
  });

  app.get("/api/fmk/results", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const cookies = await getCookies(db, contest.id);
    const byId = new Map(cookies.map((k) => [k.id, k]));
    const count = async (col: "fuck_id" | "marry_id" | "kill_id") =>
      new Map(
        (
          await c.env.DB.prepare(`SELECT ${col} AS id, COUNT(*) AS n FROM fmk_play WHERE contest_id = ? GROUP BY ${col}`).bind(contest.id).all<{ id: string; n: number }>()
        ).results.map((r) => [r.id, r.n]),
      );
    const [f, m, k] = await Promise.all([count("fuck_id"), count("marry_id"), count("kill_id")]);
    const rounds = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM fmk_play WHERE contest_id = ?`).bind(contest.id).first<{ n: number }>())?.n ?? 0;
    const { results } = await c.env.DB
      .prepare(`SELECT name, fuck_id, marry_id, kill_id, created_at FROM fmk_play WHERE contest_id = ? ORDER BY created_at DESC LIMIT 30`)
      .bind(contest.id)
      .all<{ name: string | null; fuck_id: string; marry_id: string; kill_id: string; created_at: string }>();
    const pick = (id: string) => ({ name: byId.get(id)?.name ?? "(removed)", photoUrl: byId.get(id)?.photoUrl ?? null });
    const out: FmkResultsDto = {
      rounds,
      cookies: cookies.map((x) => ({ id: x.id, name: x.name, photoUrl: x.photoUrl, fuck: f.get(x.id) ?? 0, marry: m.get(x.id) ?? 0, kill: k.get(x.id) ?? 0 })),
      recent: results.map((r): FmkPlayDto => ({ name: r.name, fuck: pick(r.fuck_id), marry: pick(r.marry_id), kill: pick(r.kill_id), at: r.created_at })),
    };
    return c.json(out);
  });

  // ---- POST /api/track: one page visit or Easter egg found, counted per device ----
  // Only devices that already have a ballot cookie are counted (so it lines up with a ballot).
  app.post("/api/track", async (c) => {
    const body = await readJson(c, trackSchema);
    if (!body) return c.json({ ok: false }, 400);
    const session = await readBallotSession(c);
    if (!session) return c.json({ ok: true, counted: false });
    const now = c.var.deps.now();
    if (!(await hit(c.env.DB, "track", await ipHash(c.req.raw, c.env.IP_SALT), now))) return c.json({ ok: true, counted: false });
    const iso = now.toISOString();
    await c.env.DB
      .prepare(
        `INSERT INTO activity (device_hash, event, count, first_at, last_at) VALUES (?, ?, 1, ?, ?)
         ON CONFLICT (device_hash, event) DO UPDATE SET count = count + 1, last_at = excluded.last_at`,
      )
      .bind(await sha256Hex(session.d), body.event, iso, iso)
      .run();
    return c.json({ ok: true, counted: true });
  });

  // ---- GET /api/admin/table: everything about every voter, for Jordan only ----
  // Locked by the ADMIN_KEY secret (sent in the X-Admin-Key header). Without the secret the page does not exist.
  // Both admin routes share one lock: the ADMIN_KEY secret, compared by hash, with a rate limit on wrong keys.
  const adminLock = async (c: Context<AppEnv>): Promise<Response | null> => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const key = c.env.ADMIN_KEY;
    const sent = c.req.header("X-Admin-Key") ?? "";
    if (!key || key.length < 8) return err(c, 404, "not_found", "Not found.");
    // Compare hashes so the check takes the same time wherever the first difference is.
    if ((await sha256Hex(sent)) !== (await sha256Hex(key))) {
      if (!(await hit(c.env.DB, "admin", await ipHash(c.req.raw, c.env.IP_SALT), c.var.deps.now()))) {
        return err(c, 429, "rate_limited", "Too many tries. Please wait a bit.");
      }
      return err(c, 403, "bad_key", "That key doesn't match.");
    }
    return null;
  };

  app.get("/api/admin/table", async (c) => {
    const locked = await adminLock(c);
    if (locked) return locked;
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const voters = await db.select().from(schema.voter).where(eq(schema.voter.contestId, contest.id)).all();
    const cookies = await getCookies(db, contest.id);
    const nameOf = new Map(cookies.map((k) => [k.id, k.name]));
    const newcomerList = cookies.filter((k) => k.grp === "newcomer");
    const votes = (await c.env.DB.prepare(`SELECT voter_id, cookie_id, choice FROM vote WHERE voter_id IN (SELECT id FROM voter WHERE contest_id = ?) ORDER BY rowid`).bind(contest.id).all<{ voter_id: string; cookie_id: string; choice: Choice }>()).results;
    const acts = (await c.env.DB.prepare(`SELECT device_hash, event, count, first_at, last_at FROM activity`).all<{ device_hash: string; event: string; count: number; first_at: string; last_at: string }>()).results;
    const runs = (await c.env.DB.prepare(`SELECT voter_id, mode, best_cookies, best_meters, plays FROM run_best WHERE contest_id = ?`).bind(contest.id).all<{ voter_id: string; mode: string; best_cookies: number; best_meters: number; plays: number }>()).results;
    const perDevice = new Map<string, number>();
    for (const v of voters) if (v.deviceHash) perDevice.set(v.deviceHash, (perDevice.get(v.deviceHash) ?? 0) + 1);
    const rows: AdminRowDto[] = voters
      .map((v) => {
        const mine = votes.filter((x) => x.voter_id === v.id);
        const list = (ch: Choice) => mine.filter((x) => x.choice === ch).map((x) => nameOf.get(x.cookie_id) ?? "?").sort((a, b) => a.localeCompare(b));
        const choiceOf = new Map(mine.map((x) => [x.cookie_id, x.choice]));
        return {
          id: v.id,
          name: v.nameDisplay ?? "(removed)",
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
          top: list("top"),
          bottom: list("bottom"),
          newcomers: newcomerList
            .map((k) => {
              const ch = choiceOf.get(k.id);
              return { name: k.name, limited: k.limited, choice: ch === "keep" || ch === "trash" || ch === "na" ? ch : null };
            })
            .filter((k) => k.choice || !k.limited)
            .map(({ limited: _l, ...k }) => k),
          // Rows were inserted in the order the picks were sent, so rowid order is that order. Only
          // trustworthy for a ballot nobody has edited (an edit deletes and re-sends every pick).
          pickOrder: v.createdAt === v.updatedAt ? mine.map((x) => ({ name: nameOf.get(x.cookie_id) ?? "?", choice: x.choice })) : null,
          lateNight: lateNightBallot(v.createdAt, v.updatedAt) === true,
          sharedDevice: !!v.deviceHash && (perDevice.get(v.deviceHash) ?? 0) > 1,
          activity: acts
            .filter((a) => v.deviceHash && a.device_hash === v.deviceHash)
            .map((a): ActivityDto => ({ event: a.event, count: a.count, firstAt: a.first_at, lastAt: a.last_at })),
          run: runs.filter((r) => r.voter_id === v.id).map((r) => ({ mode: r.mode, bestCookies: r.best_cookies, bestMeters: r.best_meters, plays: r.plays })),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return c.json(rows);
  });

  // ---- GET /api/admin/fmk: every FMK round with the name the player typed, for Jordan only ----
  // FMK plays are not tied to a ballot or a device. Names are whatever was typed, so matching one to a voter is a guess.
  app.get("/api/admin/fmk", async (c) => {
    const locked = await adminLock(c);
    if (locked) return locked;
    const db = getDb(c.env.DB);
    const contest = await getCurrentContest(db);
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    const nameOf = new Map((await getCookies(db, contest.id)).map((k) => [k.id, k.name]));
    const { results } = await c.env.DB
      .prepare(`SELECT name, fuck_id, marry_id, kill_id, created_at FROM fmk_play WHERE contest_id = ? ORDER BY created_at ASC`)
      .bind(contest.id)
      .all<{ name: string | null; fuck_id: string; marry_id: string; kill_id: string; created_at: string }>();
    const out: AdminFmkDto[] = results.map((r) => ({
      name: r.name,
      fuck: nameOf.get(r.fuck_id) ?? "(removed)",
      marry: nameOf.get(r.marry_id) ?? "(removed)",
      kill: nameOf.get(r.kill_id) ?? "(removed)",
      at: r.created_at,
    }));
    return c.json(out);
  });

  // ---- GET /api/results ----
  app.get("/api/results", async (c) => {
    c.header("Cache-Control", "no-store");
    const contest = await getCurrentContest(getDb(c.env.DB));
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    if (!(await canSeeResults(c, contest))) return c.json({ error: "vote_first", message: "Vote first to see the results." }, 403);
    return c.json(await cachedResults(c.env, contest, c.var.deps.now(), c.executionCtx));
  });

  // ---- GET /api/live (WebSocket) ----
  app.get("/api/live", async (c) => {
    if (c.req.header("Upgrade") !== "websocket") return c.text("Expected WebSocket", 426);
    const contest = await getCurrentContest(getDb(c.env.DB));
    if (!contest) return err(c, 404, "no_contest", "No contest is running right now.");
    // Gate here, before the socket ever reaches the room.
    if (!(await canSeeResults(c, contest))) return c.json({ error: "vote_first" }, 403);
    const headers = new Headers(c.req.raw.headers);
    headers.set("X-Contest-Id", contest.id);
    return roomFor(c.env, contest).fetch(new Request(c.req.raw.url, { headers }));
  });

  // ---- QR code for /print, generated here so no outside QR service is ever called ----
  app.get("/api/qr.svg", (c) => {
    c.header("Content-Type", "image/svg+xml");
    c.header("Cache-Control", "public, max-age=300");
    return c.body(qrSvg(c.env.PUBLIC_URL));
  });

  // ---- Media from R2. Keys contain a content hash, so they can be cached forever. ----
  const media = (prefix: string) => async (c: Ctx) => {
    const key = c.req.path.slice(prefix.length);
    if (!/^[a-z0-9-]+\/[a-z0-9-]+\.(jpg|webp|mp3)$/i.test(key)) return c.text("Not found", 404);
    const obj = await c.env.MEDIA.get(key);
    if (!obj) return c.text("Not found", 404);
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("ETag", obj.httpEtag);
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    return new Response(obj.body, { headers });
  };
  app.get("/img/*", media("/img/"));
  // The credits file ships with the client build, not R2.
  app.get("/audio/CREDITS.md", async (c) => {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    return new Response(res.body, res);
  });
  app.get("/audio/*", media("/audio/"));

  app.all("/api/*", (c) => err(c, 404, "not_found", "Not found."));

  // Everything else is the React client (index.html fallback covers /print and /b/<token>).
  app.all("*", async (c) => {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    return new Response(res.body, res);
  });

  return app;
}
