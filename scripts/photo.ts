// npm run photo -- [--remote] --contest 2026-christmas --cookie "Krumkake" ./krumkake.jpg
// npm run photo -- [--remote] --contest 2026-christmas --dir ./photos
//
// Resizes (max 900 px on the long side, JPEG quality 80, auto-rotated, metadata stripped),
// uploads to R2 as <contestSlug>/<sha256-prefix>.jpg, and points cookie.photo_key at it.
// The key contains a hash of the image, so a new photo gets a new address and caches never go stale.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { sqlStr } from "./lib/seed-plan";
import { d1Exec, d1Query, label, parseArgs, r2Put, type Target } from "./lib/wrangler";

const { flags, positional, target } = parseArgs(process.argv.slice(2));
const slug = flags.get("contest");
if (typeof slug !== "string") usage();

function usage(): never {
  console.error('Usage: npm run photo -- [--remote] --contest <slug> (--cookie "<name or key>" <file> | --dir <folder>)');
  process.exit(1);
}

interface CookieRow {
  id: string;
  key: string;
  name: string;
}
const cookies = d1Query<CookieRow>(
  target,
  `SELECT c.id AS id, c.key AS key, c.name AS name FROM cookie AS c JOIN contest AS ct ON ct.id = c.contest_id WHERE ct.slug = ${sqlStr(slug)};`,
);
if (!cookies.length) {
  console.error(`No cookies found for contest "${slug}" in ${label(target)}. Did you run the seed?`);
  process.exit(1);
}

const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
function findCookie(nameOrKey: string): CookieRow | undefined {
  const n = norm(nameOrKey);
  return cookies.find((c) => c.key === n || norm(c.name) === n);
}

async function upload(t: Target, cookie: CookieRow, file: string) {
  const jpeg = await sharp(file).rotate().resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  const hash = crypto.createHash("sha256").update(jpeg).digest("hex").slice(0, 16);
  const key = `${slug}/${hash}.jpg`;
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cookie-photo-")), "photo.jpg");
  fs.writeFileSync(tmp, jpeg);
  r2Put(t, key, tmp, "image/jpeg");
  d1Exec(t, [`UPDATE cookie SET photo_key = ${sqlStr(key)} WHERE id = ${sqlStr(cookie.id)};`]);
  console.log(`  ${cookie.name}: ${path.basename(file)} -> ${key} (${Math.round(jpeg.length / 1024)} KB)`);
}

const IMAGE = /\.(jpe?g|png|webp|heic|heif|avif|tiff?)$/i;

console.log(`Uploading photos to ${label(target)}…`);
if (flags.has("dir")) {
  const dir = flags.get("dir") as string;
  const files = fs.readdirSync(dir).filter((f) => IMAGE.test(f));
  const unmatched = files.filter((f) => !findCookie(path.parse(f).name));
  if (unmatched.length) {
    console.error("These files match no cookie name or key:");
    for (const f of unmatched) console.error(`  - ${f}`);
    console.error("Cookies are:\n" + cookies.map((c) => `  - ${c.name}  (key: ${c.key})`).join("\n"));
    process.exit(1);
  }
  for (const f of files) await upload(target, findCookie(path.parse(f).name)!, path.join(dir, f));
} else {
  const which = flags.get("cookie");
  const file = positional[0];
  if (typeof which !== "string" || !file) usage();
  const cookie = findCookie(which);
  if (!cookie) {
    console.error(`No cookie called "${which}". Cookies are:\n` + cookies.map((c) => `  - ${c.name}  (key: ${c.key})`).join("\n"));
    process.exit(1);
  }
  await upload(target, cookie, file);
}
console.log("Done. No redeploy needed.");
