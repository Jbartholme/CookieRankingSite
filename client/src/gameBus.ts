// How the site menu (and /secrets) start games that live inside other components.
export const OPEN_RUN = "cookie:run";
const FLAG = "cookieVote.openRun";

/** True while the results page is on screen (that is where Reindeer Run lives). */
export const RUN_READY = { on: false };

/** Ask the results page to start the run; from any other page, go there first. */
export function startRun(): void {
  if (RUN_READY.on) {
    window.dispatchEvent(new Event(OPEN_RUN));
    return;
  }
  try {
    sessionStorage.setItem(FLAG, String(Date.now()));
  } catch {
    // storage blocked: the person just lands on the home page
  }
  location.assign("/");
}

/** The results page calls this when it opens: true once if a run was asked for. */
export function takeRunFlag(): boolean {
  try {
    const at = Number(sessionStorage.getItem(FLAG));
    sessionStorage.removeItem(FLAG);
    // Only if it was asked for a moment ago (someone without results never lands on the run).
    return at > 0 && Date.now() - at < 60_000;
  } catch {
    return false;
  }
}
