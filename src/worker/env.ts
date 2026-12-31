// Bindings and vars from wrangler.jsonc, plus secrets set with `wrangler secret put`.
export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  RESULTS_ROOM: DurableObjectNamespace<import("./results-room").ResultsRoom>;
  AI: Ai;
  TURNSTILE_SITE_KEY: string;
  PUBLIC_URL: string;
  /** Old or alternate hosts that 301 to PUBLIC_URL (comma-separated). */
  LEGACY_HOSTS?: string;
  VERDICT_MODEL: string;
  VERDICTS_ENABLED: string;
  WEB_ANALYTICS_BEACON: string;
  // Secrets
  COOKIE_SECRET: string;
  IP_SALT: string;
  TURNSTILE_SECRET: string;
  /** Optional: unlocks the private /admin table. Without it the table does not exist. */
  ADMIN_KEY?: string;
}

/**
 * Things tests need to control. Production uses the real clock and fetch.
 * Injected instead of mocking globals so a test can never leak into the deployed Worker.
 */
export interface Deps {
  now: () => Date;
  fetch: typeof fetch;
}

export const realDeps: Deps = { now: () => new Date(), fetch: (...a) => fetch(...a) };

/** Hono environment for the app: bindings plus per-request injected deps. */
export type AppEnv = { Bindings: Env; Variables: { deps: Deps } };
