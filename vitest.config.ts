import fs from "node:fs";
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Tests run inside the real Workers runtime (Miniflare) with local D1, R2 and Durable Objects.
export default defineConfig(async () => {
  // The assets binding needs the client build folder to exist; a stub is enough for API tests.
  const client = path.join(import.meta.dirname, "dist/client");
  if (!fs.existsSync(path.join(client, "index.html"))) {
    fs.mkdirSync(client, { recursive: true });
    fs.writeFileSync(path.join(client, "index.html"), "<!doctype html><title>stub</title>");
  }
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        // Never reach Cloudflare's network from tests (Workers AI is mocked).
        remoteBindings: false,
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            COOKIE_SECRET: "test-cookie-secret-0123456789abcdef",
            IP_SALT: "test-salt",
            TURNSTILE_SECRET: "1x0000000000000000000000000000000AA",
            VERDICTS_ENABLED: "0",
            PUBLIC_URL: "https://thecookiething.com",
            LEGACY_HOSTS: "www.thecookiething.com,cookies.kyngrove.com",
          },
        },
      }),
    ],
    test: {
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/setup.ts"],
    },
  };
});
