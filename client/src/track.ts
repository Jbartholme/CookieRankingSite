import type { TrackEvent } from "../../src/shared/track";

// Tells the Worker "this device just looked at X" (a page or an Easter egg), for the private /admin table.
// Fire and forget: it never blocks the page and never shows an error. Each event is sent at most once
// per page load, and hot events (sprinkle trail, tooltips) are naturally limited by that.
const sent = new Set<TrackEvent>();

export function track(event: TrackEvent): void {
  if (sent.has(event)) return;
  sent.add(event);
  try {
    void fetch("/api/track", {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event }),
    }).catch(() => undefined);
  } catch {
    // ignore
  }
}
