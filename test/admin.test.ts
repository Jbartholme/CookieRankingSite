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
