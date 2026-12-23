// Pure planning logic for `npm run seed`. No I/O here, so the Vitest suite can run it against
// a real (local) D1 and prove re-seeding is idempotent and renames keep ids, votes and photos.

export interface SeedCookie {
  key: string;
  grp: "classic" | "newcomer";
  name: string;
  /** Optional one-liner shown under the name. */
  description?: string;
  /** Not shipped to every household (shows a note; a limited newcomer is optional to rate). */
  limited?: boolean;
}
export interface SeedFile {
  slug: string;
  title: string;
  closes_at: string;
  cookies: SeedCookie[];
}
export interface CurrentState {
  contest: { id: string; title: string; closes_at: string; is_current: number } | null;
  cookies: { id: string; key: string; grp: string; name: string; description: string; limited?: number; vote_count: number }[];
  otherCurrentSlugs: string[];
}
export interface SeedPlan {
  statements: string[];
  changes: string[];
  blocked: string[];
}

/** SQL string literal. wrangler d1 execute has no bound parameters, so escape quotes by doubling them. */
export const sqlStr = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function validateSeed(raw: unknown): SeedFile {
  const s = raw as SeedFile;
  const problems: string[] = [];
  if (!s || typeof s !== "object") throw new Error("Seed file must be a JSON object.");
  if (!/^[a-z0-9-]+$/.test(s.slug ?? "")) problems.push("slug must be lowercase letters, digits and dashes");
  if (!s.title || typeof s.title !== "string") problems.push("title is required");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(s.closes_at ?? "") || Number.isNaN(Date.parse(s.closes_at)))
    problems.push("closes_at must be a UTC instant like 2026-12-27T07:59:59Z");
  if (!Array.isArray(s.cookies) || s.cookies.length === 0) problems.push("cookies must be a non-empty list");
  const keys = new Set<string>();
  const names = new Set<string>();
  for (const c of s.cookies ?? []) {
    if (!/^[a-z0-9-]+$/.test(c.key ?? "")) problems.push(`bad key "${c.key}" (lowercase letters, digits, dashes)`);
    if (c.grp !== "classic" && c.grp !== "newcomer") problems.push(`cookie "${c.key}": grp must be classic or newcomer`);
    if (!c.name || typeof c.name !== "string" || c.name.trim() !== c.name) problems.push(`cookie "${c.key}": name is missing or has extra spaces`);
    if (c.description !== undefined && (typeof c.description !== "string" || c.description.length > 80))
      problems.push(`cookie "${c.key}": description must be text, 80 characters at most`);
    if (c.limited !== undefined && typeof c.limited !== "boolean") problems.push(`cookie "${c.key}": limited must be true or false`);
    if (keys.has(c.key)) problems.push(`duplicate key "${c.key}"`);
    if (names.has(c.name?.toLowerCase())) problems.push(`duplicate name "${c.name}"`);
    keys.add(c.key);
    names.add(c.name?.toLowerCase());
  }
  if (problems.length) throw new Error("Seed file problems:\n  - " + problems.join("\n  - "));
  return s;
}

/**
 * Upserts by contest slug and cookie key (never by name), so a rename is a data edit:
 * the cookie id stays, and votes and photo stay attached to it.
 * Refuses to delete a cookie that has votes unless `force` is set.
 */
export function planSeed(seed: SeedFile, current: CurrentState, opts: { force?: boolean; newId?: () => string } = {}): SeedPlan {
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const statements: string[] = [];
  const changes: string[] = [];
  const blocked: string[] = [];

  let contestId: string;
  if (!current.contest) {
    contestId = newId();
    statements.push(
      `INSERT INTO contest (id, slug, title, closes_at, is_current) VALUES (${sqlStr(contestId)}, ${sqlStr(seed.slug)}, ${sqlStr(seed.title)}, ${sqlStr(seed.closes_at)}, 1);`,
    );
    changes.push(`create contest ${seed.slug} (closes ${seed.closes_at})`);
  } else {
    contestId = current.contest.id;
    if (current.contest.title !== seed.title) {
      statements.push(`UPDATE contest SET title = ${sqlStr(seed.title)} WHERE id = ${sqlStr(contestId)};`);
      changes.push(`contest title: "${current.contest.title}" -> "${seed.title}"`);
    }
    if (current.contest.closes_at !== seed.closes_at) {
      statements.push(`UPDATE contest SET closes_at = ${sqlStr(seed.closes_at)} WHERE id = ${sqlStr(contestId)};`);
      changes.push(`closes_at: ${current.contest.closes_at} -> ${seed.closes_at}`);
    }
    if (current.contest.is_current !== 1) {
      statements.push(`UPDATE contest SET is_current = 1 WHERE id = ${sqlStr(contestId)};`);
      changes.push(`mark ${seed.slug} as the current contest`);
    }
  }
  // Only one contest is current at a time.
  if (current.otherCurrentSlugs.length) {
    statements.push(`UPDATE contest SET is_current = 0 WHERE id <> ${sqlStr(contestId)} AND is_current = 1;`);
    changes.push(`no longer current: ${current.otherCurrentSlugs.join(", ")}`);
  }

  const existing = new Map(current.cookies.map((c) => [c.key, c]));
  const wanted = new Map(seed.cookies.map((c) => [c.key, c]));

  // Deletions first (so a removed cookie's name can be reused).
  for (const c of current.cookies) {
    if (wanted.has(c.key)) continue;
    if (c.vote_count > 0 && !opts.force) {
      blocked.push(`"${c.name}" (${c.key}) has ${c.vote_count} vote(s). Pass --force to delete it and its votes.`);
      continue;
    }
    statements.push(`DELETE FROM cookie WHERE id = ${sqlStr(c.id)};`);
    changes.push(`delete cookie "${c.name}" (${c.key})${c.vote_count ? ` and its ${c.vote_count} vote(s)` : ""}`);
  }

  // Renames go through a temporary name so swapping two names can't trip the unique(contest, name) index.
  const renames = seed.cookies.filter((c) => existing.has(c.key) && existing.get(c.key)!.name !== c.name);
  for (const c of renames) {
    const id = existing.get(c.key)!.id;
    statements.push(`UPDATE cookie SET name = ${sqlStr(`__renaming__${id}`)} WHERE id = ${sqlStr(id)};`);
  }
  for (const c of renames) {
    const old = existing.get(c.key)!;
    statements.push(`UPDATE cookie SET name = ${sqlStr(c.name)} WHERE id = ${sqlStr(old.id)};`);
    changes.push(`rename "${old.name}" -> "${c.name}" (${c.key})`);
  }

  for (const c of seed.cookies) {
    const old = existing.get(c.key);
    if (!old) {
      statements.push(
        `INSERT INTO cookie (id, contest_id, key, grp, name, description, limited) VALUES (${sqlStr(newId())}, ${sqlStr(contestId)}, ${sqlStr(c.key)}, ${sqlStr(c.grp)}, ${sqlStr(c.name)}, ${sqlStr(c.description ?? "")}, ${c.limited ? 1 : 0});`,
      );
      changes.push(`add ${c.grp} "${c.name}" (${c.key})`);
    } else {
      if (old.grp !== c.grp) {
        statements.push(`UPDATE cookie SET grp = ${sqlStr(c.grp)} WHERE id = ${sqlStr(old.id)};`);
        changes.push(`move "${c.name}" to ${c.grp}`);
      }
      if ((old.description ?? "") !== (c.description ?? "")) {
        statements.push(`UPDATE cookie SET description = ${sqlStr(c.description ?? "")} WHERE id = ${sqlStr(old.id)};`);
        changes.push(`description of "${c.name}": "${c.description ?? ""}"`);
      }
      if (!!old.limited !== !!c.limited) {
        statements.push(`UPDATE cookie SET limited = ${c.limited ? 1 : 0} WHERE id = ${sqlStr(old.id)};`);
        changes.push(`"${c.name}": ${c.limited ? "not shipped to everyone" : "shipped to everyone"}`);
      }
    }
  }

  return { statements, changes, blocked };
}

/** SQL that reads the current state for a slug. Run it, then hand the rows to planSeed. */
export const stateQueries = (slug: string) => ({
  contest: `SELECT id, title, closes_at, is_current FROM contest WHERE slug = ${sqlStr(slug)};`,
  cookies: `SELECT c.id AS id
     , c.key AS key
     , c.grp AS grp
     , c.name AS name
     , c.description AS description
     , c.limited AS limited
     , (SELECT COUNT(*) FROM vote AS v WHERE v.cookie_id = c.id) AS vote_count
  FROM cookie AS c
  JOIN contest AS ct ON ct.id = c.contest_id
 WHERE ct.slug = ${sqlStr(slug)};`,
  otherCurrent: `SELECT slug FROM contest WHERE is_current = 1 AND slug <> ${sqlStr(slug)};`,
});
