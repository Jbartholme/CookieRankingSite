// npm run photo -- [--remote] --contest 2026-christmas --cookie "Krumkaka" ./krumkaka.jpg
// npm run photo -- [--remote] --contest 2026-christmas --dir ./photos
// npm run photo -- [--remote] --contest 2026-christmas --list                     (which cookies have a photo)
// npm run photo -- [--remote] --contest 2026-christmas --clear "Sugar Cutouts"     (takes a photo off; repeat names after it)
// npm run photo -- --preview --dir ./photos        (writes the cut-out versions to ./photos/preview, uploads nothing)
//
// Resizes (max 900 px on the long side, auto-rotated, metadata stripped) and cuts a plain white or
// black background out (see lib/cutout.ts), so the cookie sits right on the card. A cut-out photo is
// saved as WebP with transparency; a photo with no plain background stays a JPEG.
// Flags: --keep-bg skips the cut-out. --white 232 / --black 40 tune what counts as background
// (lower --white removes more off-white; raise it if the fill eats into pale icing).
// Uploads to R2 as <contestSlug>/<sha256-prefix>.webp|.jpg, and points cookie.photo_key at it.
// The key contains a hash of the image, so a new photo gets a new address and caches never go stale.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { cutOutBackground } from "./lib/cutout";
import { sqlStr } from "./lib/seed-plan";
import { d1Exec, d1Query, label, parseArgs, r2Delete, r2Put, type Target } from "./lib/wrangler";

const { flags, positional, target } = parseArgs(process.argv.slice(2));
const slug = flags.get("contest");
const preview = flags.has("preview");
const keepBg = flags.has("keep-bg");
const numFlag = (name: string) => {
  const v = flags.get(name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 255) {
    console.error(`--${name} must be a whole number from 0 to 255.`);
    process.exit(1);
  }
  return n;
};
const cutOpts = { white: numFlag("white"), black: numFlag("black") };
if (typeof slug !== "string" && !preview) usage();

function usage(): never {
  console.error('Usage: npm run photo -- [--remote] --contest <slug> (--cookie "<name or key>" <file> | --dir <folder>) [--keep-bg] [--white 232] [--black 40]');
  console.error('       npm run photo -- [--remote] --contest <slug> --list | --clear "<name or key>" ["<name>" …]');
  console.error("       npm run photo -- --preview --dir <folder>   (saves cut-outs to <folder>/preview, uploads nothing)");
  process.exit(1);
}

interface CookieRow {
  id: string;
  key: string;
  name: string;
  photo_key: string | null;
}
const IMAGE = /\.(jpe?g|png|webp|heic|heif|avif|tiff?)$/i;

/** Resized photo, with the background cut out unless --keep-bg or there isn't a plain one. */
async function processPhoto(file: string): Promise<{ data: Buffer; ext: "webp" | "jpg"; type: string; note: string }> {
  const base = sharp(file).rotate().resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true });
  if (!keepBg) {
    const { data, info } = await base.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = new Uint8Array(data.buffer, data.byteOffset, data.length);
    const cut = cutOutBackground(px, info.width, info.height, cutOpts);
    if (cut.applied) {
      let img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
      try {
        // Crop away the now-empty margins so the cookie fills its tile.
        img = sharp(await img.trim({ threshold: 1 }).png().toBuffer());
      } catch {
        /* nothing to trim */
      }
      const webp = await img.webp({ quality: 82, alphaQuality: 90, effort: 5 }).toBuffer();
      return { data: webp, ext: "webp", type: "image/webp", note: `background removed (${Math.round(cut.removed * 100)}%)` };
    }
  }
  const jpeg = await base.jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  return { data: jpeg, ext: "jpg", type: "image/jpeg", note: keepBg ? "background kept" : "no plain background found, kept as is" };
}

if (preview) {
  const dir = flags.get("dir");
  if (typeof dir !== "string") usage();
  const out = path.join(dir, "preview");
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(dir).filter((x) => IMAGE.test(x))) {
    const r = await processPhoto(path.join(dir, f));
    const dest = path.join(out, `${path.parse(f).name}.${r.ext === "webp" ? "png" : "jpg"}`);
    // PNG so the preview opens in any photo viewer; the upload itself is WebP.
    await sharp(r.data).toFile(dest);
    console.log(`  ${f}: ${r.note} -> ${dest}`);
  }
  console.log("Preview only. Nothing was uploaded.");
  process.exit(0);
}

const cookies = d1Query<CookieRow>(
  target,
  `SELECT c.id AS id, c.key AS key, c.name AS name, c.photo_key AS photo_key FROM cookie AS c JOIN contest AS ct ON ct.id = c.contest_id WHERE ct.slug = ${sqlStr(slug as string)};`,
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
  const photo = await processPhoto(file);
  const hash = crypto.createHash("sha256").update(photo.data).digest("hex").slice(0, 16);
  const key = `${slug}/${hash}.${photo.ext}`;
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cookie-photo-")), `photo.${photo.ext}`);
  fs.writeFileSync(tmp, photo.data);
  r2Put(t, key, tmp, photo.type);
  d1Exec(t, [`UPDATE cookie SET photo_key = ${sqlStr(key)} WHERE id = ${sqlStr(cookie.id)};`]);
  console.log(`  ${cookie.name}: ${path.basename(file)} -> ${key} (${Math.round(photo.data.length / 1024)} KB, ${photo.note})`);
}

if (flags.has("list")) {
  console.log(`Photos in ${label(target)}:`);
  for (const c of [...cookies].sort((a, b) => a.name.localeCompare(b.name))) console.log(`  ${c.photo_key ? "✓" : "·"} ${c.name}${c.photo_key ? `  (${c.photo_key})` : "  (no photo)"}`);
  process.exit(0);
}

if (flags.has("clear")) {
  const first = flags.get("clear");
  const names = [...(typeof first === "string" ? [first] : []), ...positional];
  if (!names.length) usage();
  const unknown = names.filter((n) => !findCookie(n));
  if (unknown.length) {
    console.error(`No cookie called ${unknown.map((n) => `"${n}"`).join(", ")}. Cookies are:\n` + cookies.map((c) => `  - ${c.name}  (key: ${c.key})`).join("\n"));
    process.exit(1);
  }
  for (const n of names) {
    const c = findCookie(n)!;
    if (!c.photo_key) {
      console.log(`  ${c.name}: has no photo, nothing to do`);
      continue;
    }
    d1Exec(target, [`UPDATE cookie SET photo_key = NULL WHERE id = ${sqlStr(c.id)};`]);
    // Delete the file too, unless another cookie still points at the same one.
    if (!cookies.some((o) => o.id !== c.id && o.photo_key === c.photo_key)) r2Delete(target, c.photo_key);
    console.log(`  ${c.name}: photo removed (${c.photo_key})`);
  }
  console.log("Done. The card shows \"Photo coming\" until you upload a new one.");
  process.exit(0);
}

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
