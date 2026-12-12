import { DurableObject } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import * as schema from "./db/schema";
import type { Env } from "./env";
import { getDb } from "./lib/data";
import { currentResults } from "./lib/service";
import { refreshVerdicts } from "./lib/verdict";

// One room per contest (id from the contest slug). Holds the live-results WebSockets using the
// Hibernation API, so idle sockets cost almost nothing. Gating happens in the Worker before a
// socket is forwarded here; the room only ever sends totals and verdicts, never names.

const DEBOUNCE_MS = 500;

export class ResultsRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answer client heartbeats without waking the object from hibernation.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const contestId = request.headers.get("X-Contest-Id");
    if (contestId) await this.ctx.storage.put("contestId", contestId);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    // New sockets get the current results straight away.
    try {
      const payload = await this.payload();
      if (payload) server.send(payload);
    } catch (err) {
      console.error("initial results failed", err);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** "Results changed" ping from the Worker after a ballot write. Debounced so a burst costs one recompute. */
  async changed(contestId: string): Promise<void> {
    await this.ctx.storage.put("contestId", contestId);
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null) await this.ctx.storage.setAlarm(Date.now() + DEBOUNCE_MS);
  }

  /** Immediate broadcast, used by the closing job to push the frozen final results. */
  async pushNow(contestId: string): Promise<void> {
    await this.ctx.storage.put("contestId", contestId);
    await this.broadcast();
  }

  async alarm(): Promise<void> {
    const sent = await this.broadcast();
    // Refresh Santa's lines after the numbers are out, then push again if a line changed.
    if (sent) {
      const contest = await this.contest();
      if (contest) {
        const changed = await refreshVerdicts(this.env, this.env.AI as never, contest.id, sent, new Date()).catch(() => false);
        if (changed) await this.broadcast();
      }
    }
  }

  async webSocketMessage(): Promise<void> {
    // Clients only send "ping", which the auto-response answers. Ignore anything else.
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, "bye");
    } catch {
      // already closed
    }
  }

  private async contest() {
    const id = await this.ctx.storage.get<string>("contestId");
    if (!id) return null;
    return (await getDb(this.env.DB).select().from(schema.contest).where(eq(schema.contest.id, id)).get()) ?? null;
  }

  private async payload(): Promise<string | null> {
    const contest = await this.contest();
    if (!contest) return null;
    return JSON.stringify({ type: "results", results: await currentResults(this.env, contest, new Date()) });
  }

  private async broadcast() {
    const contest = await this.contest();
    if (!contest) return null;
    const results = await currentResults(this.env, contest, new Date());
    const msg = JSON.stringify({ type: "results", results });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // a dead socket; the runtime will close it
      }
    }
    return results;
  }
}
