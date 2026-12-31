import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import seedJson from "../contests/2026-christmas.json";
import { planSeed, stateQueries, validateSeed, type CurrentState, type SeedFile } from "../scripts/lib/seed-plan";
import { createApp } from "../src/worker/app";
import type { Env } from "../src/worker/env";
import type { Choice, ContestDto, CookieDto } from "../src/shared/types";
import { TEST_DUMMY_TOKEN } from "../src/worker/lib/turnstile";

export const CLOSES_AT = "2027-01-01T07:59:59Z";
export const OPEN_TIME = new Date("2026-12-15T18:00:00Z");
export const testEnv = env as unknown as Env;

export async function resetDb() {
  await env.DB.batch(
    ["fmk_play", "run_best", "run_session", "vote", "voter", "result_snapshot", "verdict_cache", "rate_limit", "cookie", "contest"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
}

export async function readState(slug: string): Promise<CurrentState> {
  const q = stateQueries(slug);
  const contest = await env.DB.prepare(q.contest).first<CurrentState["contest"]>();
  const cookies = (await env.DB.prepare(q.cookies).all<CurrentState["cookies"][number]>()).results;
  const other = (await env.DB.prepare(q.otherCurrent).all<{ slug: string }>()).results;
  return { contest: contest ?? null, cookies, otherCurrentSlugs: other.map((o) => o.slug) };
}

/** Runs the real seed planner against the local D1, exactly like `npm run seed` does remotely. */
export async function seed(file: SeedFile = validateSeed(seedJson), opts: { force?: boolean } = {}) {
  const plan = planSeed(file, await readState(file.slug), opts);
  if (plan.statements.length) await env.DB.batch(plan.statements.map((s) => env.DB.prepare(s)));
  return plan;
}

export const seedFile = () => structuredClone(validateSeed(seedJson));

/** A tiny browser: keeps cookies between requests, and lets each test pick the clock and IP. */
export class Browser {
  jar = new Map<string, string>();
  constructor(
    public now: Date = OPEN_TIME,
    public ip = "203.0.113.7",
    public fetchMock: typeof fetch = () => Promise.reject(new Error("no network in tests")),
  ) {}

  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const app = createApp({ now: () => this.now, fetch: this.fetchMock });
    const h = new Headers(headers);
    h.set("CF-Connecting-IP", this.ip);
    if (body !== undefined) h.set("Content-Type", "application/json");
    if (this.jar.size) h.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const ctx = createExecutionContext();
    const res = await app.fetch(
      new Request(`https://thecookiething.com${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }),
      env,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(";");
      const i = pair!.indexOf("=");
      this.jar.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    return res;
  }

  async json<T = Record<string, unknown>>(method: string, path: string, body?: unknown) {
    const res = await this.req(method, path, body);
    return { res, status: res.status, body: (await res.json()) as T };
  }

  contest() {
    return this.json<ContestDto>("GET", "/api/contest").then((r) => r.body);
  }

  vote(name: string, picks: Record<string, Choice>, extra: Record<string, unknown> = {}) {
    return this.json<{ ok?: boolean; ballotId?: string; recoveryToken?: string; error?: string; message?: string }>("POST", "/api/ballot", {
      name,
      picks,
      turnstileToken: TEST_DUMMY_TOKEN,
      ...extra,
    });
  }
}

/** Builds a valid ballot. top/bottom are indexes into the A-to-Z classics; newcomers default to keep. */
export function picksFor(
  cookies: CookieDto[],
  opts: { top?: number[]; bottom?: number[]; newcomers?: Choice | Choice[] } = {},
): Record<string, Choice> {
  const classics = cookies.filter((c) => c.grp === "classic");
  const newcomers = cookies.filter((c) => c.grp === "newcomer");
  const picks: Record<string, Choice> = {};
  for (const i of opts.top ?? [0, 1, 2, 3, 4]) picks[classics[i]!.id] = "top";
  for (const i of opts.bottom ?? [1, 2, 3, 4, 5].map((n) => classics.length - n)) picks[classics[i]!.id] = "bottom";
  newcomers.forEach((c, i) => {
    const n = opts.newcomers ?? "keep";
    const v = Array.isArray(n) ? n[i] : n;
    if (v) picks[c.id] = v; // a short array leaves the rest unrated
  });
  return picks;
}
