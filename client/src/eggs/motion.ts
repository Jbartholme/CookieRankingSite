import { load, save } from "../storage";

// Shake and tilt for phones. iPhone asks once for motion permission, and only after a tap, so the
// footer has a small "Shake & tilt" switch. Other phones need no permission, so it starts on.

const KEY = "cookieVote.motionOn";
type Perm = { requestPermission?: () => Promise<"granted" | "denied"> };

export const motionSupported = () =>
  typeof window !== "undefined" && "DeviceMotionEvent" in window && window.matchMedia?.("(pointer: coarse)").matches === true;
export const needsPermission = () => typeof (window.DeviceMotionEvent as unknown as Perm | undefined)?.requestPermission === "function";

type Listener = () => void;
const listeners = new Set<Listener>();
let on = false;
export const motionOn = () => on;
export function onMotionChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function set(v: boolean) {
  on = v;
  listeners.forEach((fn) => fn());
}

/** Ask (iPhone) and turn on. Call from a tap. */
export async function enableMotion(): Promise<boolean> {
  try {
    const M = window.DeviceMotionEvent as unknown as Perm;
    const O = window.DeviceOrientationEvent as unknown as Perm;
    if (typeof M?.requestPermission === "function") {
      if ((await M.requestPermission()) !== "granted") return false;
      if (typeof O?.requestPermission === "function") await O.requestPermission().catch(() => "denied");
    }
  } catch {
    return false;
  }
  save(KEY, true);
  set(true);
  return true;
}
export function disableMotion() {
  save(KEY, false);
  set(false);
}

/** At start-up: on by default where no permission is needed; on iPhone, re-ask on the first tap if they said yes before. */
let started = false;
export function initMotion() {
  if (started || !motionSupported()) return;
  started = true;
  const pref = load<boolean | null>(KEY, null);
  if (!needsPermission()) {
    if (pref !== false) set(true);
    return;
  }
  if (pref === true) {
    const first = () => {
      window.removeEventListener("touchend", first, true);
      void enableMotion();
    };
    window.addEventListener("touchend", first, true);
  }
}

/** Calls back on a good shake (a few hard jolts in under a second). */
export function watchShake(cb: () => void): () => void {
  let last: { x: number; y: number; z: number } | null = null;
  let jolts: number[] = [];
  let cooldown = 0;
  const onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    const cur = { x: a.x, y: a.y, z: a.z };
    if (last) {
      const delta = Math.abs(cur.x - last.x) + Math.abs(cur.y - last.y) + Math.abs(cur.z - last.z);
      const now = Date.now();
      if (delta > 28 && now > cooldown) {
        jolts = [...jolts.filter((t) => now - t < 900), now];
        if (jolts.length >= 3) {
          jolts = [];
          cooldown = now + 4000;
          cb();
        }
      }
    }
    last = cur;
  };
  window.addEventListener("devicemotion", onMotion);
  return () => window.removeEventListener("devicemotion", onMotion);
}

/** Calls back with which way is "down" on screen: x and y from -1 to 1. */
export function watchTilt(cb: (gx: number, gy: number) => void): () => void {
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    const angle = (screen.orientation?.angle ?? 0) % 360;
    const rad = (d: number) => (d * Math.PI) / 180;
    let gx = Math.sin(rad(Math.max(-90, Math.min(90, e.gamma))));
    let gy = Math.sin(rad(Math.max(-90, Math.min(90, e.beta))));
    if (angle === 90) [gx, gy] = [gy, -gx];
    else if (angle === 270) [gx, gy] = [-gy, gx];
    else if (angle === 180) [gx, gy] = [-gx, -gy];
    cb(gx, gy);
  };
  window.addEventListener("deviceorientation", onOrient);
  return () => window.removeEventListener("deviceorientation", onOrient);
}
