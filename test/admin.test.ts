import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { AdminRowDto } from "../src/shared/track";
import { Browser, picksFor, resetDb, seed } from "./helpers";

beforeEach(async () => {
  await resetDb();
  await seed();
});

type Err = { error?: string };

describe("private admin table", () => {
  it("does not exist until ADMIN_KEY is set, and rejects a wrong key", async () => {
    const b = new Browser();
    expect((await b.json<Err>("GET", "/api/admin/table")).status).toBe(404);
    (env as unknown as { ADMIN_KEY?: string }).ADMIN_KEY = "correct-horse-battery";
    try {
      expect((await b.req("GET", "/api/admin/table", undefined, { "X-Admin-Key": "nope" })).status).toBe(403);
      expect((await b.req("GET", "/api/admin/table")).status).toBe(403);
    } finally {
      delete (env as unknown as { ADMIN_KEY?: string }).ADMIN_KEY;
    }
  });

  it("lists each voter with picks and what their device clicked", async () => {
    (env as unknown as { ADMIN_KEY?: string }).ADMIN_KEY = "correct-horse-battery";
    try {
      const b = new Browser();
      const c = await b.contest();
      expect((await b.vote("Ann", picksFor(c.cookies, { top: [0, 1, 2], bottom: [3, 4, 5] }))).status).toBe(200);
      const other = new Browser(undefined, "203.0.113.9");
      await other.vote("Bo", picksFor(c.cookies, { top: [6, 7, 8], bottom: [9, 10, 11] }));
      expect((await b.json("POST", "/api/track", { event: "egg_konami" })).status).toBe(200);
      await b.json("POST", "/api/track", { event: "egg_konami" });
      await b.json("POST", "/api/track", { event: "page_results" });
      expect((await b.json("POST", "/api/track", { event: "made_up" })).status).toBe(400);
      // A device with no ballot cookie is not counted.
      const stranger = new Browser();
      expect((await stranger.json<{ counted: boolean }>("POST", "/api/track", { event: "page_home" })).body.counted).toBe(false);

      expect((await b.req("GET", "/api/admin/table")).status).toBe(403); // no key header
      const res = await b.req("GET", "/api/admin/table", undefined, { "X-Admin-Key": "correct-horse-battery" });
      expect(res.status).toBe(200);
      const rows = (await res.json()) as AdminRowDto[];
      expect(rows.map((x) => x.name)).toEqual(["Ann", "Bo"]);
      const ann = rows[0]!;
      expect(ann.top).toHaveLength(3);
      expect(ann.activity.find((a) => a.event === "egg_konami")?.count).toBe(2);
      expect(ann.activity.map((a) => a.event).sort()).toEqual(["egg_konami", "page_results"]);
      expect(rows[1]!.activity).toEqual([]);
    } finally {
      delete (env as unknown as { ADMIN_KEY?: string }).ADMIN_KEY;
    }
  });
});

describe("admin extras: pick order and FMK rounds", () => {
  it("keeps pick order for unedited ballots only, and lists FMK rounds by typed name", async () => {
    (env as unknown as { ADMIN_KEY?: string }).ADMIN_KEY = "correct-horse-battery";
    try {
      const b = new Browser();
      const c = await b.contest();
      // Tap order is deliberately not A to Z and not the cookie list order.
      const picks = picksFor(c.cookies, { top: [5, 2, 9], bottom: [7, 1, 3] });
      const asked = Object.keys(picks);
      expect((await b.vote("Ann", picks)).status).toBe(200);
      const key = { "X-Admin-Key": "correct-horse-battery" };
      const rows = (await (await b.req("GET", "/api/admin/table", undefined, key)).json()) as AdminRowDto[];
      const byId = new Map(c.cookies.map((k) => [k.id, k.name]));
      expect(rows[0]!.pickOrder!.map((p) => p.name)).toEqual(asked.map((id) => byId.get(id)));

      const ids = c.cookies.slice(0, 3).map((k) => k.id);
      expect((await b.json("POST", "/api/fmk", { name: "Ann", fuck: ids[0], marry: ids[1], kill: ids[2] })).status).toBe(200);
      expect((await b.json("POST", "/api/fmk", { name: "", fuck: ids[1], marry: ids[1] === ids[0] ? ids[2] : ids[0], kill: ids[2] })).status).toBe(200);
      expect((await b.req("GET", "/api/admin/fmk")).status).toBe(403);
      const fmk = (await (await b.req("GET", "/api/admin/fmk", undefined, key)).json()) as { name: string | null; marry: string }[];
      expect(fmk).toHaveLength(2);
      expect(fmk.map((p) => p.name).sort()).toEqual([null, "Ann"].sort());
    } finally {
      delete (env as unknown as { ADMIN_KEY?: string }).ADMIN_KEY;
    }
  });
});
