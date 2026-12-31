# Cookie Vote runbook

Everything the host needs to deploy and run the site. All times you see on the site are Pacific.
Commands run from the repo folder. Anything with `--remote` changes the **live** site.

## 0. One-time setup on your computer

```
npm install
npx wrangler login          # opens a browser to sign in to Cloudflare
```

## 1. Before deploying (Cloudflare dashboard)

1. **Turnstile:** create a widget for `thecookiething.com` (Invisible or Managed). Copy the
   **site key** into `wrangler.jsonc` under `vars.TURNSTILE_SITE_KEY`. Keep the **secret key** for step 2.
2. **Web Analytics:** turn it on for the `thecookiething.com` hostname. If the dashboard asks for a
   JS beacon instead, follow the comment in `client/index.html` and set `WEB_ANALYTICS_BEACON` to `"1"`.
3. **Confirm on Cloudflare's pricing pages** (not stated here as facts): Turnstile is free at this volume,
   how far back D1 Time Travel reaches on your plan, cron triggers are on your plan, Durable Objects
   (SQLite-backed) are covered, and the Workers AI free daily allowance and the model
   `@cf/meta/llama-3.2-3b-instruct` are available.

## 2. Deploy

**Easy way:** after step 1's Turnstile widget exists, run one command and answer its questions:

```
npm run setup
```

It signs you in, creates the database and bucket (and saves the database id in `wrangler.jsonc`),
asks for the Turnstile site and secret keys, makes the two random secrets for you, loads the tables
and cookies, and deploys. Safe to run again: it skips anything already done. Commit `wrangler.jsonc`
afterwards (the database id and site key are not secrets).

**By hand,** if you'd rather run each step yourself:

```
npx wrangler d1 create cookie-vote
#   -> paste the printed database_id into wrangler.jsonc (d1_databases[0].database_id)
npx wrangler r2 bucket create cookie-vote-photos
npx wrangler secret put COOKIE_SECRET       # paste a long random string (e.g. from a password manager)
npx wrangler secret put IP_SALT             # another long random string
npx wrangler secret put TURNSTILE_SECRET    # the Turnstile secret key from step 1
npx wrangler d1 migrations apply cookie-vote --remote
npm run seed -- --remote contests/2026-christmas.json
npm run deploy
```

`npm run deploy` builds the client and creates the Durable Object, the AI binding, the hourly cron
and the `thecookiething.com` custom domain from `wrangler.jsonc`. The `*.workers.dev` address it
prints is the fallback.

**Never commit secrets.** This repo is public. Secrets live only in Cloudflare (`wrangler secret put`)
and in your local `.dev.vars`, which git ignores.

## 2b. Preview the results page with pretend votes

Results only show to people who have voted. To see the page before anyone has:

```
npm run demo -- --remote            # adds 18 pretend ballots named Demo Elf 1, Demo Elf 2, ...
```

Open the site, tap **I already voted**, enter `Demo Elf 1`. **Before you share the link with family:**

```
npm run demo -- --remote --clear    # removes only the pretend ballots; real ones are never touched
```

## 2c. Start fresh (wipe all test ballots)

```
npm run reset-votes -- --remote          # shows how many ballots there are and who voted; changes nothing
npm run reset-votes -- --remote --yes    # deletes EVERY ballot, real and pretend. No undo.
```

Contest, cookies, photos and music stay. Then, on every phone or computer that voted before, open
`https://thecookiething.com/reset`. It forgets that device's ballots and saved draft, so the site
treats it as a brand-new voter. (`/reset` never deletes anything from the database.)

## 2d. Wipe Reindeer Run scores

```
npm run reset-scores -- --remote                         # lists every score; changes nothing
npm run reset-scores -- --remote --name "Mia" --yes      # deletes only Mia's scores (both modes)
npm run reset-scores -- --remote --mode beginner --yes   # deletes everyone's Beginner scores (or --mode normal)
npm run reset-scores -- --remote --yes                   # deletes EVERY score. No undo.
```

Leave off `--yes` to see exactly what would go. Ballots and votes are never touched. (`reset-votes --yes` also clears all scores.)

## 3. Rename a cookie or change its description

Edit its `"name"` or `"description"` (one short line, 80 characters max) in `contests/2026-christmas.json` (leave `"key"` alone), then:

```
npm run seed -- --remote contests/2026-christmas.json
```

It prints what changed. No redeploy. Votes and photos stay attached. Running it twice changes nothing.
Don't add or remove newcomers after voting opens (earlier ballots would be missing a pick); renames are fine.
The seed refuses to delete a cookie that has votes unless you add `--force`. Add `--dry-run` to preview.

## 4. Add or swap a photo

```
npm run photo -- --remote --contest 2026-christmas --cookie "Krumkaka" ./krumkaka.jpg
npm run photo -- --remote --contest 2026-christmas --dir ./photos     # files named like Krumkaka.jpg or havreflarn.jpg
```

Photos are resized to 900 px, stripped of location data, and given a new address each time, so the
new image shows right away on the ballot (the results page can take up to 5 minutes). No redeploy.

## 5. Music

Until you add a track, the site plays 8-bit public-domain carols it synthesizes itself.
To use your MP3 (license must allow a public website; ~128 kbps, under 5 MB, trimmed to loop cleanly):

1. Fill in the track's title, artist, source URL and license in `client/public/audio/CREDITS.md`
   (commit and deploy that file change).
2. `npm run music -- --remote ./track.mp3`

`npm run music -- --remote --clear` goes back to the 8-bit carols. Never use a commercial recording.

## 6. Closing and cleanup (automatic)

Voting closes at the end of 12/31/2026 Pacific (`2027-01-01T07:59:59Z`). The server refuses votes
after that on its own. The hourly job then freezes the final results, forgets IP hashes, and
30 days later blanks names. Check it ran:

```
npx wrangler d1 execute cookie-vote --remote --command "SELECT slug, closed_at, purged_at FROM contest"
```

`closed_at` should be filled within an hour after close; `purged_at` around 1/26/2027.

## 7. D1 Time Travel (undo a real accident)

```
npx wrangler d1 time-travel info cookie-vote
npx wrangler d1 time-travel restore cookie-vote --timestamp=2026-12-20T18:00:00Z
```

A restore **overwrites everything after that moment** (including newer votes). Real accidents only.
The timestamp is UTC: 10:00 AM Pacific on 12/20 is `2026-12-20T18:00:00Z`.

## 8. Print the QR page

Open `https://thecookiething.com/print`, press **Print this page** (US Letter). The QR code points at
`vars.PUBLIC_URL` in `wrangler.jsonc`; if the custom domain isn't ready, set it to the workers.dev
address and redeploy.

## 9. Santa's verdict

Generated by Workers AI from the cookie names on each list only (no voter names). Set
`VERDICTS_ENABLED` to `"0"` in `wrangler.jsonc` and redeploy to turn it off.

## 10. Local development

```
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply cookie-vote --local
npm run seed -- contests/2026-christmas.json
npm run dev:offline        # http://localhost:8787, no Cloudflare login needed, verdicts off
npm test                   # Vitest inside the Workers runtime
```

`npm run dev` also works after `wrangler login` (it connects the AI binding remotely; `.dev.vars`
keeps verdicts off so it makes no model calls). Trigger the closing job locally with
`curl "http://localhost:8787/__scheduled?cron=0+*+*+*+*"`.

## Private results table (/admin)

`/admin` shows one row per voter: achievements, Cookie Twin, Cookie Grinch, picks, Reindeer Run, and which pages
and Easter eggs that phone opened. It only exists once you set a key (pick any long password):

```
npx wrangler secret put ADMIN_KEY
```

Then open `https://thecookiething.com/admin` and type the key. It is never linked anywhere and is kept out of search
engines. Clicks are only counted for phones that already hold a ballot, are counted per phone (a shared phone shows the
same clicks on each of its ballots), and start counting after this is deployed. They are deleted with the other
personal data 30 days after voting closes.
