import { sha256Hex } from "./crypto";

// Households share Wi-Fi, so limits are generous. Only SHA-256(ip + IP_SALT) is stored, never the raw IP.
export const LIMITS = {
  ballot: 12, // ballot writes and personal-link claims, per hour
  lookup: 20, // "I already voted" name lookups, per hour
  fmk: 200, // secret FMK game rounds, per hour
  track: 600, // page visits and egg finds, per hour (a whole family on one Wi-Fi clicks a lot)
  admin: 20, // wrong /admin keys, per hour
  run: 300, // Reindeer Run starts, per hour (a family on one Wi-Fi plays a lot)
} as const;
export type LimitKind = keyof typeof LIMITS;

export async function ipHash(request: Request, salt: string): Promise<string> {
  // CF-Connecting-IP is set by Cloudflare's edge; locally it is missing, so fall back to a constant.
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  return sha256Hex(ip + salt);
}

/**
 * Counts one hit in the current fixed one-hour window and reports whether it is allowed.
 * The upsert is a single statement, so two simultaneous requests can't both read a stale count.
 */
export async function hit(d1: D1Database, kind: LimitKind, hash: string, now: Date): Promise<boolean> {
  const window = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000).toISOString();
  const row = await d1
    .prepare(
      `INSERT INTO rate_limit (kind, ip_hash, window_start, count)
       VALUES (?, ?, ?, 1)
       ON CONFLICT (kind, ip_hash, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(kind, hash, window)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= LIMITS[kind];
}
