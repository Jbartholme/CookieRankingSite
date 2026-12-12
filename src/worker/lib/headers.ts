import type { MiddlewareHandler } from "hono";
import type { Env } from "../env";

/**
 * Builds the Content-Security-Policy. Self plus Google Fonts, plus what the extras need:
 * Turnstile (script + frame), the live socket (some browsers don't treat 'self' as covering wss:),
 * and the Web Analytics beacon only if it is switched on.
 */
export function buildCsp(env: Pick<Env, "PUBLIC_URL" | "WEB_ANALYTICS_BEACON">): string {
  const beacon = env.WEB_ANALYTICS_BEACON === "1";
  let wss = "";
  try {
    const u = new URL(env.PUBLIC_URL);
    if (u.protocol === "https:") wss = ` wss://${u.host}`;
  } catch {
    // bad PUBLIC_URL: fall back to 'self' only
  }
  return [
    "default-src 'self'",
    `script-src 'self' https://challenges.cloudflare.com${beacon ? " https://static.cloudflareinsights.com" : ""}`,
    "style-src 'self' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    `connect-src 'self'${wss}${beacon ? " https://cloudflareinsights.com" : ""}`,
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function securityHeaders(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    await next();
    // A WebSocket upgrade response can't carry extra headers.
    if (c.res.status === 101) return;
    const h = c.res.headers;
    h.set("Content-Security-Policy", buildCsp(c.env));
    h.set("X-Content-Type-Options", "nosniff");
    h.set("Referrer-Policy", "no-referrer");
    h.set("X-Frame-Options", "DENY");
    h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  };
}
