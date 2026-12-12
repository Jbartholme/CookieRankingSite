declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    MEDIA: R2Bucket;
    ASSETS: Fetcher;
    RESULTS_ROOM: DurableObjectNamespace<import("../src/worker/results-room").ResultsRoom>;
    AI: Ai;
    TURNSTILE_SITE_KEY: string;
    PUBLIC_URL: string;
    VERDICT_MODEL: string;
    VERDICTS_ENABLED: string;
    WEB_ANALYTICS_BEACON: string;
    COOKIE_SECRET: string;
    IP_SALT: string;
    TURNSTILE_SECRET: string;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
