import { load, save } from "./storage";

// Background music. Browsers block autoplay, so nothing plays until the first tap.
// One AudioContext lives for the whole single-page session, so music never restarts between screens.
//
// - "ballot" and "results": the host's MP3 from R2 if there is one, as a seamless loop;
//   otherwise (and if the MP3 fails) synthesized 8-bit public-domain carols, a different set of four per page.
// - "santa" (loading screen): no music, just an 8-bit "ho ho ho".
//
// Every melody below is a public-domain composition; the arrangements are our own.

type Mode = "ballot" | "results" | "santa" | "off";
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


const HARK_THE_HERALD: Song = {
  title: "Hark! The Herald Angels Sing (1840)",
  bpm: 132,
  notes: [
    [74, 1], [79, 1], [79, 1.5], [78, 0.5], [79, 1], [83, 1], [83, 1], [81, 1],
    [86, 1], [86, 1], [86, 1.5], [84, 0.5], [83, 1], [81, 1], [83, 2],
    [74, 1], [79, 1], [79, 1.5], [78, 0.5], [79, 1], [83, 1], [83, 1], [81, 1],
    [86, 1], [81, 1], [81, 1.5], [78, 0.5], [78, 1], [76, 1], [74, 2],
    [86, 1], [86, 1], [86, 1], [79, 1], [84, 1], [83, 1], [83, 2],
    [86, 1], [86, 1], [86, 1], [79, 1], [84, 1], [83, 1], [83, 2],
    [88, 1], [88, 1], [88, 1], [86, 1], [84, 1], [83, 1], [84, 2],
    [81, 1], [83, 0.5], [84, 0.5], [86, 1.5], [79, 0.5], [79, 1], [81, 1], [83, 2], [R, 2],
  ],
};

const JOLLY_OLD_ST_NICHOLAS: Song = {
  title: "Jolly Old Saint Nicholas (1865)",
  bpm: 132,
  notes: [
    [76, 1], [76, 1], [76, 1], [76, 1], [74, 1], [74, 1], [74, 2],
    [72, 1], [72, 1], [72, 1], [72, 1], [76, 4],
    [69, 1], [69, 1], [69, 1], [69, 1], [67, 1], [67, 1], [67, 2],
    [74, 1], [74, 1], [76, 1], [74, 1], [79, 4],
    [76, 1], [76, 1], [76, 1], [76, 1], [74, 1], [74, 1], [74, 2],
    [72, 1], [72, 1], [72, 1], [72, 1], [76, 4],
    [69, 1], [69, 1], [69, 1], [69, 1], [67, 1], [67, 1], [72, 1], [74, 1],
    [76, 1], [76, 1], [74, 1], [74, 1], [72, 4], [R, 2],
  ],
};

// Silent Night is in 6/8, so one "beat" here is an eighth note.
const SILENT_NIGHT: Song = {
  title: "Silent Night (1818)",
  bpm: 200,
  notes: [
    [79, 1.5], [81, 0.5], [79, 1], [76, 3],
    [79, 1.5], [81, 0.5], [79, 1], [76, 3],
    [86, 2], [86, 1], [83, 3],
    [84, 2], [84, 1], [79, 3],
    [81, 2], [81, 1], [84, 1.5], [83, 0.5], [81, 1],
    [79, 1.5], [81, 0.5], [79, 1], [76, 3],
    [81, 2], [81, 1], [84, 1.5], [83, 0.5], [81, 1],
    [79, 1.5], [81, 0.5], [79, 1], [76, 3],
    [86, 2], [86, 1], [89, 1.5], [86, 0.5], [83, 1],
    [84, 3], [88, 3],
    [84, 1], [79, 1], [76, 1], [79, 1.5], [77, 0.5], [74, 1],
    [72, 6], [R, 3],
  ],
};

const O_CHRISTMAS_TREE: Song = {
  title: "O Christmas Tree (1824)",
  bpm: 112,
  notes: [
    [74, 1], [79, 1.5], [79, 0.5], [79, 1], [81, 1.5], [83, 0.5], [83, 1.5],
    [83, 0.5], [83, 1], [81, 1], [83, 1], [84, 2], [78, 1], [81, 1], [79, 2],
    [74, 1], [79, 1.5], [79, 0.5], [79, 1], [81, 1.5], [83, 0.5], [83, 1.5],
    [83, 0.5], [83, 1], [81, 1], [83, 1], [84, 2], [78, 1], [81, 1], [79, 2],
    [86, 1], [86, 1], [83, 1], [88, 1.5], [86, 0.5], [86, 1], [84, 1], [84, 2],
    [84, 1], [84, 1], [81, 1], [86, 1.5], [84, 0.5], [84, 1], [83, 1], [83, 2],
    [74, 1], [79, 1.5], [79, 0.5], [79, 1], [81, 1.5], [83, 0.5], [83, 1.5],
    [83, 0.5], [83, 1], [81, 1], [83, 1], [84, 2], [78, 1], [81, 1], [79, 2], [R, 2],
  ],
};

// Voting and results each get their own four carols, so neither page loops the same songs.
const BALLOT_PLAYLIST = [JINGLE_BELLS, HARK_THE_HERALD, DECK_THE_HALLS, JOLLY_OLD_ST_NICHOLAS];
const RESULTS_PLAYLIST = [WE_WISH_YOU, SILENT_NIGHT, JOY_TO_THE_WORLD, O_CHRISTMAS_TREE];

// New key (was "cookieVote.music") so everyone starts with music on; turning it off is still remembered.
const STORE = "cookieVote.musicOn";
const GESTURES = ["pointerdown", "keydown", "touchend"] as const;
const GAP_MS = 1000; // quiet gap between songs when the page changes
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
  private mode: Mode = "ballot";
  private timer: number | null = null;
  private gapTimer: number | null = null;
  private songIndex = { ballot: 0, results: -1 }; // results starts at -1: the first visit bumps it to song 0
  private noteIndex = 0;
  private nextTime = 0;
  private song: Song = BALLOT_PLAYLIST[0]!;
  private listeners = new Set<() => void>();
  enabled: boolean;

  constructor() {
    this.enabled = load<boolean | null>(STORE, null) ?? true;
    // Music is on by default. Browsers block sound until the visitor interacts with the page, so
    // try straight away (some browsers allow it) and again on the very first tap, click or key.
    if (typeof window !== "undefined") {
      const first = () => {
        this.unlock();
        if (this.ctx?.state === "running") for (const t of GESTURES) window.removeEventListener(t, first, true);
      };
      for (const t of GESTURES) window.addEventListener(t, first, { capture: true, passive: true });
      window.setTimeout(() => this.enabled && this.unlock(), 0);
    }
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
    this.apply();
    this.emit();
  }

  setMode(mode: Mode) {
    if (this.mode === mode) return;
    const prev = this.mode;
    this.mode = mode;
    // Page change: stop what's playing, wait a beat, then start the new page's music.
    // Coming back to a page starts its next carol rather than replaying the same one.
    if ((mode === "ballot" || mode === "results") && prev !== "off") this.songIndex[mode]++;
    if (this.gapTimer !== null) window.clearTimeout(this.gapTimer);
    this.stopTrack();
    this.stopSynth();
    this.gapTimer = null;
    // Santa's "ho ho ho" starts right away (his screen is short); page music waits a beat.
    if (mode === "santa") this.apply();
    else
      this.gapTimer = window.setTimeout(() => {
        this.gapTimer = null;
        this.apply();
      }, GAP_MS);
  }

  private currentSong(): Song {
    if (this.mode === "ballot" || this.mode === "results") {
      const list = this.mode === "ballot" ? BALLOT_PLAYLIST : RESULTS_PLAYLIST;
      return list[this.songIndex[this.mode] % list.length]!;
    }
    return JINGLE_BELLS;
  }

  private useTrack() {
    return (this.mode === "ballot" || this.mode === "results") && !!this.trackUrl && !this.trackFailed;
  }

  private apply() {
    if (!this.ctx || !this.master || this.gapTimer !== null) return;
    const playing = this.enabled && this.mode !== "off";
    if (playing && this.useTrack()) {
      this.stopSynth();
      this.playTrack();
    } else if (playing && this.mode === "santa") {
      this.stopTrack();
      this.startHoHoHo();
    } else if (playing) {
      this.stopTrack();
      this.startSynth(this.currentSong());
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

  /**
   * Santa screen: no music, just an 8-bit "Ho, ho, ho!" on a loop. Each "ho" is a breathy
   * noise puff (the "h") into a low square-wave "oh" that slides down in pitch, like a chiptune laugh.
   */
  private startHoHoHo() {
    if (!this.ctx || !this.master) return;
    this.stopSynth();
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 2.2; // the master volume is set for quiet background music; Santa is the star here
    this.bus.connect(this.master);
    const laugh = () => {
      const t = this.ctx!.currentTime + 0.05;
      [0, 0.32, 0.64].forEach((d, i) => this.ho(t + d, i === 2 ? 0.42 : 0.24, 1 - i * 0.06));
    };
    laugh();
    this.timer = window.setInterval(laugh, 1700);
  }

  private ho(at: number, dur: number, pitch: number, out: AudioNode | null = this.bus) {
    const ctx = this.ctx!;
    if (!out) return;
    // "h": a tiny burst of filtered noise.
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 0.25);
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.25, at);
    ng.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
    n.connect(bp).connect(ng).connect(out);
    n.start(at);
    n.stop(at + 0.07);
    // "oh": square wave sliding down, through a low-pass so it sounds round, not buzzy.
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(220 * pitch, at + 0.03);
    osc.frequency.exponentialRampToValueAtTime(150 * pitch, at + 0.03 + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at + 0.03);
    g.gain.linearRampToValueAtTime(0.9, at + 0.05);
    g.gain.setValueAtTime(0.9, at + 0.03 + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, at + 0.03 + dur);
    osc.connect(lp).connect(g).connect(out);
    osc.start(at + 0.03);
    osc.stop(at + 0.04 + dur);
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
        // End of the song: next carol on this page's playlist, or loop (santa).
        if (this.mode === "ballot" || this.mode === "results") {
          this.songIndex[this.mode]++;
          this.song = this.currentSong();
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

  /**
   * Midnight on Christmas: the Jingle Bells chorus on bright bell tones, with a sleigh-bell shimmer.
   * Plays at its own level, only when sound is on.
   */
  jingleBells() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    if (ctx.state === "suspended") void ctx.resume();
    const out = ctx.createGain();
    out.gain.value = 0.16;
    out.connect(ctx.destination);
    const f = (n: string) => ({ C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, C6: 1046.5 })[n]!;
    // [note, beats]: the public-domain chorus, "Jingle bells, jingle bells, jingle all the way..."
    const tune: [string, number][] = [
      ["E5", 1], ["E5", 1], ["E5", 2], ["E5", 1], ["E5", 1], ["E5", 2], ["E5", 1], ["G5", 1], ["C5", 1.5], ["D5", 0.5], ["E5", 4],
      ["F5", 1], ["F5", 1], ["F5", 1.5], ["F5", 0.5], ["F5", 1], ["E5", 1], ["E5", 1], ["E5", 0.5], ["E5", 0.5], ["E5", 1], ["D5", 1], ["D5", 1], ["E5", 1], ["D5", 2], ["G5", 2],
    ];
    const beat = 0.24;
    let t = ctx.currentTime + 0.05;
    for (const [n, b] of tune) {
      for (const [mult, vol] of [[1, 0.6], [2, 0.2], [3.01, 0.08]] as const) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = f(n) * mult;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.3, b * beat * 1.6));
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + b * beat * 1.7 + 0.05);
      }
      // Sleigh bells: a tiny high noise tick on each note.
      const tick = ctx.createOscillator();
      tick.type = "square";
      tick.frequency.value = f("C6") * 4;
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.03, t);
      tg.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
      tick.connect(tg).connect(out);
      tick.start(t);
      tick.stop(t + 0.07);
      t += b * beat;
    }
    window.setTimeout(() => out.disconnect(), (t - ctx.currentTime + 1) * 1000);
  }

  /** One "Ho, ho, ho!" for the Santa flyover Easter egg. Only when sound is on. */
  hoHoHoOnce() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    if (ctx.state === "suspended") void ctx.resume();
    const out = ctx.createGain();
    out.gain.value = 0.25;
    out.connect(ctx.destination);
    const t = ctx.currentTime + 0.05;
    [0, 0.32, 0.64].forEach((d, i) => this.ho(t + d, i === 2 ? 0.42 : 0.24, 1 - i * 0.06, out));
    window.setTimeout(() => out.disconnect(), 2000);
  }

  /**
   * The snow burst after Send: a soft wind whoosh under a falling run of twinkly bells.
   * Plays at its own level (not the quiet music volume), and only when sound is on.
   */
  snowfall() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    if (ctx.state === "suspended") void ctx.resume();
    const out = ctx.createGain();
    out.gain.value = 0.18;
    out.connect(ctx.destination);
    window.setTimeout(() => out.disconnect(), 3000);
    const t = ctx.currentTime + 0.02;

    // Whoosh: two seconds of noise through a band-pass filter that sweeps up and back down.
    const len = Math.floor(ctx.sampleRate * 2.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.9);
    bp.frequency.exponentialRampToValueAtTime(600, t + 2.1);
    const wind = ctx.createGain();
    wind.gain.setValueAtTime(0, t);
    wind.gain.linearRampToValueAtTime(0.5, t + 0.5);
    wind.gain.linearRampToValueAtTime(0, t + 2.1);
    src.connect(bp).connect(wind).connect(out);
    src.start(t);
    src.stop(t + 2.2);

    // Twinkles: a falling C major run of soft bells, a little uneven like flakes.
    const run = [96, 91, 88, 93, 89, 86, 91, 84, 88, 81, 84, 79];
    run.forEach((midi, i) => {
      const at = t + 0.15 + i * 0.16 + (i % 3) * 0.02;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq(midi);
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(0.35, at + 0.005);
      env.gain.exponentialRampToValueAtTime(0.001, at + 0.6);
      osc.connect(env).connect(out);
      osc.start(at);
      osc.stop(at + 0.65);
    });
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
