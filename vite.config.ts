import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The client lives in client/ and builds to dist/client, which wrangler serves as static assets.
export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist/client", emptyOutDir: true },
  server: {
    // `npm run dev:client` proxies the API to a running `wrangler dev` on 8787.
    proxy: { "/api": { target: "http://localhost:8787", ws: true }, "/img": "http://localhost:8787", "/audio": "http://localhost:8787" },
  },
});
