// Tiny square-wave synth for the FMK game. No audio files: everything is a few beeps.

let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem("cookieVote.fmkMute") === "1";
} catch {
  // storage blocked: sound stays on
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem("cookieVote.fmkMute", m ? "1" : "0");
  } catch {
    // ignore
  }
}

type Wave = "square" | "triangle" | "sawtooth";
function tone(freq: number, start: number, dur: number, wave: Wave = "square", vol = 0.06, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  const t0 = a.currentTime + start;
  o.type = wave;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(start: number, dur: number, vol = 0.12) {
  const a = ac();
  if (!a) return;
  const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = a.createBufferSource();
  const g = a.createGain();
  s.buffer = buf;
  g.gain.value = vol;
  s.connect(g).connect(a.destination);
  s.start(a.currentTime + start);
}

// note helper: semitones above A4
const n = (semi: number) => 440 * 2 ** (semi / 12);

export const sfx = {
  start() {
    [0, 4, 7, 12].forEach((s, i) => tone(n(s), i * 0.09, 0.12));
  },
  door() {
    tone(n(-12), 0, 0.14, "square", 0.07, n(0));
    tone(n(7), 0.12, 0.2);
  },
  pick() {
    tone(n(12), 0, 0.06);
    tone(n(16), 0.05, 0.08);
  },
  nope() {
    tone(n(-5), 0, 0.12, "square", 0.05);
  },
  lock() {
    [0, 4, 7, 12, 16].forEach((s, i) => tone(n(s), i * 0.07, 0.1));
    tone(n(19), 0.4, 0.3);
  },
  /** Wedding bells and a little march. */
  marry() {
    [7, 7, 7, 12, 14, 12, 7, 12, 16].forEach((s, i) => tone(n(s), i * 0.18, 0.16, "triangle", 0.12));
    tone(n(19), 1.7, 0.5, "triangle", 0.1);
  },
  /** Knock, knock, knock, then a slam and giggly bounces. */
  fuck() {
    for (let i = 0; i < 3; i++) noise(0.15 + i * 0.22, 0.08, 0.1);
    noise(1.25, 0.18, 0.2);
    tone(n(-24), 1.25, 0.2, "square", 0.1, n(-30));
    for (let i = 0; i < 8; i++) tone(n(12 + (i % 2) * 4), 1.6 + i * 0.11, 0.07, "square", 0.04);
  },
  /** Whoosh, smash, sad trombone. */
  kill() {
    tone(n(10), 0.2, 0.55, "sawtooth", 0.05, n(-14));
    noise(0.95, 0.35, 0.25);
    tone(n(-30), 0.95, 0.3, "square", 0.1);
    [0, -1, -2, -3].forEach((s, i) => tone(n(s - 12), 1.7 + i * 0.3, i === 3 ? 0.6 : 0.26, "sawtooth", 0.05));
  },
  done() {
    [0, 7, 12, 16, 19].forEach((s, i) => tone(n(s), i * 0.1, 0.14));
  },
};
