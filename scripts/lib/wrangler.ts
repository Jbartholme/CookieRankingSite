// Thin wrappers around the wrangler CLI so the scripts work against local (default) or --remote resources.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DB_NAME = "cookie-vote";
export const BUCKET = "cookie-vote-photos";

export interface Target {
  remote: boolean;
}

export function parseArgs(argv: string[]) {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--") && !["remote", "local", "force", "dry-run"].includes(key)) {
        flags.set(key, next);
        i++;
      } else flags.set(key, true);
    } else positional.push(a);
  }
  return { flags, positional, target: { remote: flags.has("remote") } as Target };
}

function wrangler(args: string[]): string {
  const bin = process.platform === "win32" ? "npx.cmd" : "npx";
  return execFileSync(bin, ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
}

const where = (t: Target) => (t.remote ? "--remote" : "--local");

/** Runs one read query and returns its rows. */
export function d1Query<T>(t: Target, sql: string): T[] {
  const out = wrangler(["d1", "execute", DB_NAME, where(t), "--json", "--command", sql]);
  const parsed = JSON.parse(out) as { results: T[] }[];
  return parsed[0]?.results ?? [];
}

/** Runs a list of statements from a temp file (wrangler runs a file as one batch). */
export function d1Exec(t: Target, statements: string[]): void {
  if (!statements.length) return;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cookie-vote-")), "run.sql");
  fs.writeFileSync(file, statements.join("\n") + "\n");
  wrangler(["d1", "execute", DB_NAME, where(t), "--file", file, "--yes"]);
}

export function r2Put(t: Target, key: string, file: string, contentType: string): void {
  wrangler(["r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", contentType, where(t)]);
}

export const label = (t: Target) => (t.remote ? "REMOTE (live site)" : "local (wrangler dev)");
