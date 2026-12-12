// npm run music -- [--remote] [--contest 2026-christmas] ./track.mp3
//
// Uploads the host's MP3 to R2 under a content-hash key and records it on the contest
// (contest.music_key). Swap it any time without a redeploy. Record its license in
// client/public/audio/CREDITS.md first. Use --clear to go back to the built-in 8-bit carols.
import crypto from "node:crypto";
import fs from "node:fs";
import { sqlStr } from "./lib/seed-plan";
import { d1Exec, d1Query, label, parseArgs, r2Put } from "./lib/wrangler";

const { flags, positional, target } = parseArgs(process.argv.slice(2));
const slugFlag = flags.get("contest");
const contest =
  typeof slugFlag === "string"
    ? d1Query<{ id: string; slug: string }>(target, `SELECT id, slug FROM contest WHERE slug = ${sqlStr(slugFlag)};`)[0]
    : d1Query<{ id: string; slug: string }>(target, `SELECT id, slug FROM contest WHERE is_current = 1;`)[0];
if (!contest) {
  console.error(`No contest found in ${label(target)}. Run the seed first.`);
  process.exit(1);
}

if (flags.has("clear")) {
  d1Exec(target, [`UPDATE contest SET music_key = NULL WHERE id = ${sqlStr(contest.id)};`]);
  console.log("Music cleared. The site plays the built-in 8-bit carols.");
  process.exit(0);
}

const file = positional[0];
if (!file || !/\.mp3$/i.test(file)) {
  console.error("Usage: npm run music -- [--remote] [--contest <slug>] ./track.mp3   (or --clear)");
  process.exit(1);
}
const bytes = fs.readFileSync(file);
if (bytes.length > 5 * 1024 * 1024) console.warn(`Warning: ${Math.round(bytes.length / 1024 / 1024)} MB is over the 5 MB target. Aim for ~128 kbps.`);
const key = `${contest.slug}/music-${crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.mp3`;
r2Put(target, key, file, "audio/mpeg");
d1Exec(target, [`UPDATE contest SET music_key = ${sqlStr(key)} WHERE id = ${sqlStr(contest.id)};`]);
console.log(`Uploaded ${file} -> ${key} in ${label(target)}. Done, no redeploy needed.`);
