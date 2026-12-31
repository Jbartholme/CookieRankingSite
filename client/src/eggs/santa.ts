// Tap the page title 5 times (within a few seconds) and Santa's sleigh flies across the page.
export const SANTA_EVENT = "cookievote:santa-flyover";
let taps: number[] = [];

export function tapForSanta() {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 3000), now];
  if (taps.length >= 5) {
    taps = [];
    window.dispatchEvent(new Event(SANTA_EVENT));
  }
}
