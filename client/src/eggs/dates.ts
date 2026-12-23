// Pacific-time date jokes: the Christmas Eve / after-Christmas lines and the footer soup countdown.
// Add ?today=2026-12-24 to the address to preview a day (handy for checking the jokes).

const TZ = "America/Los_Angeles";

/** Year, month (1-12) and day of an instant, in Pacific time. */
export function pacificYmd(now: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** The line shown on the page for today, or null on an ordinary day. */
export function seasonalLine(now: Date): string | null {
  const { m, d } = pacificYmd(now);
  if (m === 12 && d === 24) return "French onion soup is on.";
  if (m === 12 && d === 25) return "Merry Christmas! Save room for cookies.";
  if ((m === 12 && d >= 26) || (m === 1 && d <= 6)) return "Cookie hangover? Same.";
  return null;
}

/** The instant Christmas Eve starts in Pacific time (midnight, Dec 24) for a given year. */
export function christmasEveStart(year: number): Date {
  // Dec 24 is always in PST (UTC-8): midnight Pacific = 08:00 UTC.
  return new Date(Date.UTC(year, 11, 24, 8, 0, 0));
}

export type Countdown = { kind: "counting"; days: number; hours: number; minutes: number; seconds: number } | { kind: "soup" };

/** Time left until French onion soup (Christmas Eve, Pacific). On Christmas Eve itself: soup. */
export function soupCountdown(now: Date): Countdown {
  const { y, m, d } = pacificYmd(now);
  if (m === 12 && d === 24) return { kind: "soup" };
  const year = m === 12 && d > 24 ? y + 1 : y;
  let left = Math.max(0, Math.floor((christmasEveStart(year).getTime() - now.getTime()) / 1000));
  const days = Math.floor(left / 86400);
  left -= days * 86400;
  const hours = Math.floor(left / 3600);
  left -= hours * 3600;
  const minutes = Math.floor(left / 60);
  return { kind: "counting", days, hours, minutes, seconds: left - minutes * 60 };
}

/** "Now", or the ?today=YYYY-MM-DD preview day at noon Pacific (keeps the clock ticking). */
export function eggNow(search = (globalThis as { location?: { search: string } }).location?.search ?? ""): Date {
  const want = new URLSearchParams(search).get("today");
  const now = new Date();
  if (!want || !/^\d{4}-\d{2}-\d{2}$/.test(want)) return now;
  const [y, m, d] = want.split("-").map(Number) as [number, number, number];
  // Same Pacific time of day as now, on the preview day.
  const p = pacificYmd(now);
  const shift = Date.UTC(y, m - 1, d) - Date.UTC(p.y, p.m - 1, p.d);
  return new Date(now.getTime() + shift);
}
