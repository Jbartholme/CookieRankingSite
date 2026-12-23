// "Midnight Snacker": a ballot first sent, or last changed, between 11 PM and 3 AM Pacific.
const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" });

export function isLateNight(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return false;
  const h = Number(hourFmt.format(new Date(t)));
  return h >= 23 || h < 3;
}
export const lateNightBallot = (createdAt: string | null | undefined, updatedAt: string | null | undefined) => isLateNight(createdAt) || isLateNight(updatedAt);
