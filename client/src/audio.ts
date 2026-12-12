import { load, prefersReducedMotion, save } from "./storage";

// Background music. Browsers block autoplay, so nothing plays until the first tap.
// One AudioContext lives for the whole single-page session, so music never restarts between screens.
//
// - "main" (ballot and results): the host's MP3 from R2 if there is one, as a seamless loop;
//   otherwise (and if the MP3 fails) synthesized 8-bit public-domain carols.
// - "santa" (loading screen): always the 8-bit tune.
//
// Every melody below is a public-domain composition; the arrangements are our own.

type Note = [midi: number | null, beats: number];
interface Song {
  title: string;
  bpm: number;
  notes: Note[];
}

const R = null; // rest

const JINGLE_BELLS: Song = {
  title: "Jingle Bells (1857)",
  bpm: 168,
  notes: [
    [76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2],
    [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4],
    [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5],
    [76, 1], [74, 1], [74, 1], [76, 1], [74, 2], [79, 2],
    [76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2],
    [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4],
    [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5],
    [79, 1], [79, 1], [77, 1], [74, 1], [72, 4], [R, 2],
  ],
};

const DECK_THE_HALLS: Song = {
  title: "Deck the Halls (traditional)",
  bpm: 132,
  notes: [
    [79, 1.5], [77, 0.5], [76, 1], [74, 1], [72, 1], [74, 1], [76, 1], [72, 1],
    [74, 0.5], [76, 0.5], [77, 0.5], [74, 0.5], [76, 1.5], [74, 0.5], [72, 1], [71, 1], [72, 2],
    [79, 1.5], [77, 0.5], [76, 1], [74, 1], [72, 1], [74, 1], [76, 1], [72, 1],
    [74, 0.5], [76, 0.5], [77, 0.5], [74, 0.5], [76, 1.5], [74, 0.5], [72, 1], [71, 1], [72, 2],
    [74, 1.5], [76, 0.5], [77, 1], [74, 1], [76, 1.5], [77, 0.5], [79, 1], [74, 1],
    [76, 0.5], [78, 0.5], [79, 1], [81, 0.5], [83, 0.5], [84, 1], [83, 1], [81, 1], [79, 2],
    [79, 1.5], [77, 0.5], [76, 1], [74, 1], [72, 1], [74, 1], [76, 1], [72, 1],
    [81, 0.5], [81, 0.5], [81, 0.5], [81, 0.5], [79, 1.5], [77, 0.5], [76, 1], [74, 1], [72, 2], [R, 2],
  ],
};

const WE_WISH_YOU: Song = {
  title: "We Wish You a Merry Christmas (traditional)",
  bpm: 150,
  notes: [
    [74, 1],
    [79, 1], [79, 0.5], [81, 0.5], [79, 0.5], [78, 0.5], [76, 1], [76, 1], [76, 1],
    [81, 1], [81, 0.5], [83, 0.5], [81, 0.5], [79, 0.5], [78, 1], [74, 1], [74, 1],
    [83, 1], [83, 0.5], [84, 0.5], [83, 0.5], [81, 0.5], [79, 1], [76, 1], [74, 0.5], [74, 0.5],
    [76, 1], [81, 1], [78, 1], [79, 2], [R, 1],
  ],
};

const JOY_TO_THE_WORLD: Song = {
  title: "Joy to the World (1839)",
  bpm: 120,
  notes: [
    [84, 2], [83, 1.5], [81, 0.5], [79, 3], [77, 1], [76, 2], [74, 2], [72, 3],
    [79, 1], [81, 3], [81, 1], [83, 3], [83, 1], [84, 3], [R, 1],
    [84, 1], [84, 1], [83, 1], [81, 1], [79, 1], [79, 1.5], [77, 0.5], [76, 1],
    [84, 1], [84, 1], [83, 1], [81, 1], [79, 1], [79, 1.5], [77, 0.5], [76, 1], [R, 2],
  ],
};

const MAIN_PLAYLIST = [JINGLE_BELLS, DECK_THE_HALLS, WE_WISH_YOU, JOY_TO_THE_WORLD];
const SANTA_SONG: Song = { ...JINGLE_BELLS, bpm: 200 };

const STORE = "cookieVote.music";
const VOLUME = 0.05; // keep it low: background only

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  // Each synth run plays through its own bus, so stopping it silences notes already queued
  // ahead (the scheduler looks 300 ms ahead). Without this, the old tune bled into the new one.
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private beatCount = 0;
  private trackEl: HTMLAudioElement | null = null;
  private trackUrl: string | null = null;
  private trackFailed = false;
  private mode: "main" | "santa" | "off" = "main";
  private timer: number | null = null;
  private songIndex = 0;
  private noteIndex = 0;
  private nextTime = 0;
  private song: Song = MAIN_PLAYLIST[0]!;
  private listeners = new Set<() => void>();
  enabled: boolean;

  constructor() {
    this.enabled = load<boolean | null>(STORE, null) ?? !prefersReducedMotion();
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  setTrack(url: string | null) {
    this.trackUrl = url;
  }

  /** Call from any user gesture. Creates the one AudioContext and starts playing if enabled. */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? VOLUME : 0;
      this.master.connect(this.ctx.destination);
      this.apply();
    } else if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    save(STORE, this.enabled);
    this.unlock();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.enabled ? VOLUME : 0, this.ctx.currentTime, 0.05);
    if (this.trackEl) this.trackEl.muted = !this.enabled;
    if (!this.enabled) window.speechSynthesis?.cancel();
    this.apply();
    this.emit();
  }

  setMode(mode: "main" | "santa" | "off") {
    if (this.mode === mode) return;
    this.mode = mode;
    this.apply();
    if (mode === "santa") this.hoHoHo();
    else window.speechSynthesis?.cancel();
  }

  /**
   * Santa says "Ho ho ho!" when his screen opens, then again a few seconds in.
   * Uses the browser's built-in voice (deep and slow); quietly does nothing where speech isn't available.
   */
  private hoHoHo() {
    if (!this.enabled || !this.ctx) return;
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const voices = synth.getVoices();
    const male = voices.find((v) => /en/i.test(v.lang) && /male|david|daniel|alex|fred|guy|george/i.test(v.name) && !/female/i.test(v.name));
    for (const delay of [300, 4500]) {
      window.setTimeout(() => {
        if (this.mode !== "santa" || !this.enabled) return;
        const u = new SpeechSynthesisUtterance("Ho, ho, ho! Merry Christmas!");
        if (male) u.voice = male;
        u.pitch = 0.1;
        u.rate = 0.75;
        u.volume = 1;
        synth.speak(u);
      }, delay);
    }
  }

  private useTrack() {
    return this.mode === "main" && !!this.trackUrl && !this.trackFailed;
  }

  private apply() {
    if (!this.ctx || !this.master) return;
    const playing = this.enabled && this.mode !== "off";
    if (playing && this.useTrack()) {
      this.stopSynth();
      this.playTrack();
    } else if (playing) {
      this.stopTrack();
      this.startSynth(this.mode === "santa" ? SANTA_SONG : MAIN_PLAYLIST[this.songIndex % MAIN_PLAYLIST.length]!);
    } else {
      this.stopTrack();
      this.stopSynth();
    }
  }

  /** Stop the MP3 and rewind it, so the site music starts over after the Santa screen. */
  private stopTrack() {
    if (!this.trackEl) return;
    this.trackEl.pause();
    this.trackEl.currentTime = 0;
  }

  private playTrack() {
    if (!this.ctx || !this.master || !this.trackUrl) return;
    if (!this.trackEl) {
      const el = new Audio(this.trackUrl);
      el.loop = true; // the host trims the file so the loop has no gap
      el.preload = "auto";
      el.addEventListener("error", () => {
        // Fall back to the 8-bit carols if the MP3 can't load.
        this.trackFailed = true;
        this.apply();
      });
      // Route through the same AudioContext so one volume control covers both.
      try {
        this.ctx.createMediaElementSource(el).connect(this.master);
        el.volume = 1;
      } catch {
        el.volume = 0.25;
      }
      this.trackEl = el;
    }
    this.trackEl.muted = !this.enabled;
    void this.trackEl.play().catch(() => undefined);
  }

  private startSynth(song: Song) {
    if (!this.ctx || !this.master) return;
    if (this.timer !== null && this.song === song) return;
    this.stopSynth();
    this.bus = this.ctx.createGain();
    this.bus.connect(this.master);
    this.song = song;
    this.noteIndex = 0;
    this.beatCount = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    // Lookahead scheduler: every 100 ms, queue the notes due in the next 300 ms.
    this.timer = window.setInterval(() => this.schedule(), 100);
    this.schedule();
  }

  private stopSynth() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const bus = this.bus;
    this.bus = null;
    if (bus && this.ctx) {
      // Quick fade, then cut: kills every note already queued on this run.
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      window.setTimeout(() => bus.disconnect(), 120);
    }
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const beat = 60 / this.song.bpm;
    while (this.nextTime < ctx.currentTime + 0.3) {
      const note = this.song.notes[this.noteIndex];
      if (!note) {
        // End of the song: move on (main) or loop (santa).
        if (this.mode === "main") {
          this.songIndex++;
          this.song = MAIN_PLAYLIST[this.songIndex % MAIN_PLAYLIST.length]!;
        }
        this.noteIndex = 0;
        continue;
      }
      const [midi, beats] = note;
      const dur = beats * beat;
      if (midi !== null) {
        this.blip(midi, this.nextTime, dur, "square", 0.6);
        // A soft triangle an octave and a fifth below on strong notes gives a little bass.
        if (beats >= 1) this.blip(midi - 24, this.nextTime, dur, "triangle", 0.8);
      }
      // Sleigh bells: on every beat of the Santa tune, every other beat of Jingle Bells.
      const jingly = this.mode === "santa" || this.song === JINGLE_BELLS;
      for (let b = 0; b < beats && jingly; b += this.mode === "santa" ? 0.5 : 2) {
        const loud = this.mode === "santa" ? (this.beatCount % 2 === 0 ? 0.9 : 0.55) : 0.4;
        this.jingle(this.nextTime + b * beat, loud);
        this.beatCount++;
      }
      this.nextTime += dur;
      this.noteIndex++;
    }
  }

  /** A sleigh-bell shake: a short burst of bright, filtered noise. */
  private jingle(at: number, level: number) {
    const ctx = this.ctx!;
    if (!this.bus) return;
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 0.25);
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6500;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level, at + 0.005);
    env.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
    src.connect(hp).connect(env).connect(this.bus);
    src.start(at);
    src.stop(at + 0.2);
  }

  private blip(midi: number, at: number, dur: number, type: OscillatorType, level: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq(midi);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level, at + 0.01);
    env.gain.setValueAtTime(level, at + Math.max(0.02, dur * 0.7));
    env.gain.linearRampToValueAtTime(0, at + dur * 0.95);
    if (!this.bus) return;
    osc.connect(env).connect(this.bus);
    osc.start(at);
    osc.stop(at + dur);
  }
}

export const music = new Music();
