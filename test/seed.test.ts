import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { Browser, picksFor, resetDb, seed, seedFile } from "./helpers";
import { validateSeed } from "../scripts/lib/seed-plan";

beforeEach(resetDb);

describe("seed script", () => {
  it("re-seeding twice changes nothing", async () => {
    const first = await seed();
    expect(first.changes.length).toBe(28); // contest + 27 cookies
    const again = await seed();
    expect(again.statements).toEqual([]);
    expect(again.changes).toEqual([]);
  });

  it("renaming a cookie keeps its id, votes and photo", async () => {
    await seed();
    const c = await new Browser().contest();
    const n1 = c.cookies.find((x) => x.name === "Havreflarn")!;
    await env.DB.prepare("UPDATE cookie SET photo_key = 'p/abc.jpg' WHERE id = ?").bind(n1.id).run();
    await new Browser().vote("Mia", picksFor(c.cookies));
    const file = seedFile();
    file.cookies.find((x) => x.key === "havreflarn")!.name = "Peppermint Bark";
    const plan = await seed(file);
    expect(plan.changes).toEqual(['rename "Havreflarn" -> "Peppermint Bark" (havreflarn)']);
    const row = await env.DB.prepare("SELECT id, name, photo_key FROM cookie WHERE key = 'havreflarn'").first();
    expect(row).toEqual({ id: n1.id, name: "Peppermint Bark", photo_key: "p/abc.jpg" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM vote WHERE cookie_id = ?").bind(n1.id).first("n")).toBe(1);
  });

  it("changing a description updates it in place", async () => {
    await seed();
    const file = seedFile();
    file.cookies.find((x) => x.key === "krumkake")!.description = "Crisp cones";
    const plan = await seed(file);
    expect(plan.changes).toEqual(['description of "Krumkaka": "Crisp cones"']);
    expect(await env.DB.prepare("SELECT description FROM cookie WHERE key = 'krumkake'").first("description")).toBe("Crisp cones");
  });

  it("swapping two names works (no unique-index clash)", async () => {
    await seed();
    const file = seedFile();
    const a = file.cookies.find((x) => x.key === "havreflarn")!;
    const b = file.cookies.find((x) => x.key === "london-fog")!;
    [a.name, b.name] = [b.name, a.name];
    await seed(file);
    expect(await env.DB.prepare("SELECT name FROM cookie WHERE key = 'havreflarn'").first("name")).toBe("London Fog");
  });

  it("refuses to delete a cookie with votes unless --force", async () => {
    await seed();
    const c = await new Browser().contest();
    await new Browser().vote("Mia", picksFor(c.cookies));
    const file = seedFile();
    file.cookies = file.cookies.filter((x) => x.key !== "london-fog");
    const blocked = await seed(file);
    expect(blocked.blocked[0]).toContain("London Fog");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM cookie WHERE key = 'london-fog'").first("n")).toBe(1);
    const forced = await seed(file, { force: true });
    expect(forced.blocked).toEqual([]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM cookie WHERE key = 'london-fog'").first("n")).toBe(0);
  });

  it("validates the seed file", () => {
    expect(() => validateSeed({ slug: "Bad Slug", title: "", closes_at: "tomorrow", cookies: [] })).toThrow(/slug/);
    const dup = seedFile();
    dup.cookies.push({ ...dup.cookies[0]! });
    expect(() => validateSeed(dup)).toThrow(/duplicate/);
  });

  it("the 2026 file closes at the end of 12/31 Pacific (extended 12/19)", () => {
    const f = seedFile();
    expect(f.closes_at).toBe("2027-01-01T07:59:59Z");
    const pacific = new Date(f.closes_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
    expect(pacific).toBe("12/31/2026, 11:59:59 PM");
  });
});
