import { beforeEach, describe, expect, it } from "vitest";
import { Browser, picksFor, resetDb, seed } from "./helpers";

beforeEach(async () => {
  await resetDb();
  await seed();
});

function nextMessage(ws: WebSocket, pred: (d: { results: { version: number } }) => boolean, ms = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no message")), ms);
    ws.addEventListener("message", (e) => {
      const data = String(e.data);
      if (pred(JSON.parse(data))) {
        clearTimeout(timer);
        resolve(data);
      }
    });
  });
}

describe("live results socket", () => {
  it("refuses a socket without a ballot or view cookie", async () => {
    const b = new Browser();
    const res = await b.req("GET", "/api/live", undefined, { Upgrade: "websocket" });
    expect(res.status).toBe(403);
    expect(res.webSocket).toBeNull();
  });

  it("sends results on connect and pushes a newer version after a ballot write, with no names", async () => {
    const a = new Browser();
    const c = await a.contest();
    await a.vote("Mia Walker", picksFor(c.cookies));
    const res = await a.req("GET", "/api/live", undefined, { Upgrade: "websocket" });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    const first = nextMessage(ws, () => true);
    ws.accept();
    const initial = JSON.parse(await first);
    expect(initial.type).toBe("results");
    expect(initial.results.ballots).toBe(1);
    const v1 = initial.results.version;

    const pushed = nextMessage(ws, (d) => d.results.version > v1);
    await new Browser(undefined, "198.51.100.20").vote("Second Voter", picksFor(c.cookies, { top: [5, 6, 7, 8, 9] }));
    const msg = await pushed;
    const data = JSON.parse(msg);
    expect(data.results.ballots).toBe(2);
    expect(msg).not.toContain("Mia");
    expect(msg).not.toContain("Second Voter");
    ws.close(1000, "done");
  });
});
