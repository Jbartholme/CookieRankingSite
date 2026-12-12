// Every date shown to people is in Pacific time, never UTC.
const TZ = "America/Los_Angeles";

export function pacificDateTime(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  return `${date} at ${time} Pacific`;
}

/** "Saturday, December 26" (the last day you can vote). */
export function pacificDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
}
