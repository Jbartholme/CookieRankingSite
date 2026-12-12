// npm run setup
// One command that takes the site from a fresh clone to live on Cloudflare. Safe to run again:
// every step checks what already exists and skips it, so a rerun just redeploys.
//
//   1. Signs you in to Cloudflare (wrangler login) if needed
//   2. Finds or creates the D1 database and writes its id into wrangler.jsonc
//   3. Finds or creates the R2 bucket for photos and music
//   4. Asks for your Turnstile site key (saved in wrangler.jsonc) and secret key (sent to Cloudflare only)
//   5. Applies the database migrations and seeds the contest
//   6. Builds and deploys, uploading any missing secrets with the deploy
//
// Flags: --yes skips the "go live?" question. --contest <file> seeds a different contest file.
// Secrets are never written to the repo. They go to Cloudflare through a temp file that is deleted right after.
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { BUCKET, DB_NAME, WRANGLER, bin, parseArgs } from "./lib/wrangler";

const root = path.resolve(import.meta.dirname, "..");
const configPath = path.join(root, "wrangler.jsonc");
const ZERO_ID = "00000000-0000-0000-0000-000000000000";
const TEST_SITE_KEY = "1x00000000000000000000BB";
const SECRETS = ["COOKIE_SECRET", "IP_SALT", "TURNSTILE_SECRET"] as const;
// Run CLIs with node directly (see bin() in lib/wrangler.ts for why not npx/npm).
const [node, wranglerJs] = WRANGLER;
const [, tsxJs] = bin("tsx", "dist/cli.mjs");
const [, viteJs] = bin("vite", "bin/vite.js");

const { flags } = parseArgs(process.argv.slice(2));
const contestFile = typeof flags.get("contest") === "string" ? (flags.get("contest") as string) : "contests/2026-christmas.json";

// Wrangler stops to ask questions (e.g. "add this database to your config?") when it thinks a person
// is typing. On Windows that prompt could hang with no visible question. CI=true makes every wrangler
// call except login non-interactive: it either does the job or fails with a message.
const quiet = { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" };

/** Runs wrangler and returns stdout. Throws on a non-zero exit. */
function wranglerOut(args: string[]): string {
  return execFileSync(node, [wranglerJs, ...args], { cwd: root, env: quiet, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
/** Runs a command with the terminal attached (for prompts and progress). Exits the script if it fails. */
function run(label: string, args: string[], interactive = false): void {
  const r = spawnSync(node, args, {
    cwd: root,
    env: interactive ? process.env : quiet,
    stdio: [interactive ? "inherit" : "ignore", "inherit", "inherit"],
  });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    console.error(`\nStopped: "${label}" failed. Fix the error above, then run npm run setup again.`);
    process.exit(r.status ?? 1);
  }
}
function step(n: number, text: string) {
  console.log(`\n[${n}/6] ${text}`);
}

async function ask(question: string, hidden = false): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Echo * instead of the typed characters.
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    out._writeToOutput = (s: string) => {
      if (s.includes(question)) out.output.write(s);
      else if (s === "\r\n" || s === "\n") out.output.write(s);
      else out.output.write("*".repeat(s.length));
    };
  }
  const answer = await new Promise<string>((resolve) => rl.question(question, resolve));
  rl.close();
  if (hidden) process.stdout.write("\n");
  return answer.trim();
}

function readConfig() {
  return fs.readFileSync(configPath, "utf8");
}
function writeConfig(from: string, to: string) {
  const src = readConfig();
  if (!src.includes(from)) throw new Error(`Could not find ${from} in wrangler.jsonc`);
  fs.writeFileSync(configPath, src.replace(from, to));
}

async function main() {
  console.log("Cookie vote setup. This creates and deploys the LIVE site on your Cloudflare account.");
  if (!flags.has("yes")) {
    const ok = await ask("Continue? (y/N) ");
    if (!/^y(es)?$/i.test(ok)) return console.log("Nothing changed.");
  }

  step(1, "Cloudflare sign-in");
  // whoami exits 0 even when signed out, so read what it says.
  const who = wranglerOut(["whoami"]);
  if (/not authenticated/i.test(who)) {
    console.log("Not signed in yet. Wrangler will print a link and a code: open the link, enter the code, approve.");
    // --device prints a link and a code instead of relying on a popup and a localhost callback,
    // which often fails on Windows. Open the link in any signed-in browser and enter the code.
    run("wrangler login", [wranglerJs, "login", "--device"], true);
  } else console.log(who.split("\n").find((l) => /logged in/i.test(l)) ?? "Signed in.");

  step(2, `D1 database "${DB_NAME}"`);
  if (!readConfig().includes(ZERO_ID)) {
    console.log("wrangler.jsonc already has a database id. Skipping.");
  } else {
    const find = () =>
      (JSON.parse(wranglerOut(["d1", "list", "--json"])) as { name: string; uuid: string }[]).find((d) => d.name === DB_NAME);
    let db = find();
    if (db) console.log("Found the existing database.");
    else {
      run("wrangler d1 create", [wranglerJs, "d1", "create", DB_NAME, "--location", "wnam", "--no-update-config"]);
      db = find();
    }
    if (!db) throw new Error("The database was created but its id could not be read. Paste it into wrangler.jsonc by hand.");
    writeConfig(ZERO_ID, db.uuid);
    console.log(`Saved database id ${db.uuid} in wrangler.jsonc.`);
  }

  step(3, `R2 bucket "${BUCKET}"`);
  const buckets = wranglerOut(["r2", "bucket", "list"]);
  if (new RegExp(`name:\\s+${BUCKET}\\b`).test(buckets)) console.log("Found the existing bucket.");
  else run("wrangler r2 bucket create", [wranglerJs, "r2", "bucket", "create", BUCKET, "--no-update-config"]);

  step(4, "Turnstile (bot check)");
  if (readConfig().includes(TEST_SITE_KEY)) {
    console.log("In the Cloudflare dashboard: Turnstile > Add widget > hostname cookies.kyngrove.com > Managed or Invisible.");
    const siteKey = await ask("Paste the SITE key (blank keeps the test key, which lets bots through): ");
    if (siteKey) {
      writeConfig(TEST_SITE_KEY, siteKey);
      console.log("Saved the site key in wrangler.jsonc (site keys are public, this is fine to commit).");
    } else console.log("Keeping the test key. Run setup again later to replace it.");
  } else console.log("wrangler.jsonc already has a real site key. Skipping.");

  // Which secrets does the live Worker already have? Before the first deploy there is no Worker, so none.
  let existing: string[] = [];
  try {
    existing = (JSON.parse(wranglerOut(["secret", "list", "--format", "json"])) as { name: string }[]).map((s) => s.name);
  } catch (err) {
    // Only "this Worker doesn't exist yet" means no secrets. Any other failure stops here, because
    // making new COOKIE_SECRET / IP_SALT values over old ones would break everyone's personal links.
    const msg = String((err as { stderr?: string }).stderr ?? err);
    if (!/not found|does not exist|10007/i.test(msg)) throw new Error(`Could not list the Worker's secrets:\n${msg}`);
  }
  const secrets: Record<string, string> = {};
  for (const name of SECRETS) {
    if (existing.includes(name)) continue;
    if (name === "TURNSTILE_SECRET") {
      const s = await ask("Paste the Turnstile SECRET key (blank uses the test secret): ", true);
      secrets[name] = s || "1x0000000000000000000000000000000AA";
    } else secrets[name] = crypto.randomBytes(32).toString("base64url"); // long random value nobody needs to know
  }

  step(5, "Database tables and cookies");
  run("wrangler d1 migrations apply", [wranglerJs, "d1", "migrations", "apply", DB_NAME, "--remote"]);
  run("seed", [tsxJs, "scripts/seed.ts", "--remote", contestFile]);

  step(6, "Build and deploy");
  const deployArgs = [wranglerJs, "deploy"];
  let tmp = "";
  if (Object.keys(secrets).length) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cookie-vote-"));
    const file = path.join(tmp, "secrets.json");
    fs.writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    deployArgs.push("--secrets-file", file);
    console.log(`Uploading ${Object.keys(secrets).join(", ")} with this deploy.`);
  }
  try {
    run("vite build", [viteJs, "build"]);
    run("wrangler deploy", deployArgs);
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log("\nDone. The site is live at https://cookies.kyngrove.com (the workers.dev address above also works).");
  console.log("Next: open /print for the QR page, and commit wrangler.jsonc so the database id and site key are saved.");
}

main().catch((err: unknown) => {
  console.error(`\nSetup stopped: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
