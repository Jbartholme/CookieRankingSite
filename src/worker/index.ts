import { createApp } from "./app";
import { realDeps, type Env } from "./env";
import { runClosingJob } from "./lib/closing";

export { ResultsRoom } from "./results-room";

const app = createApp(realDeps);

export default {
  fetch: app.fetch,
  // Hourly cron (wrangler.jsonc triggers). Closes the contest and runs the 30-day cleanup.
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      runClosingJob(env, new Date()).then((r) => console.log("closing job", JSON.stringify(r))),
    );
  },
} satisfies ExportedHandler<Env>;
