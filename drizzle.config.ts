import { defineConfig } from "drizzle-kit";

// Generates SQL migrations from the schema. Apply them with
// `wrangler d1 migrations apply cookie-vote` so D1 keeps its own migrations table.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/worker/db/schema.ts",
  out: "./migrations",
});
