/**
 * Motor de audio de los juegos (AON e INGLÉS).
 *
 * WebAudio con tres buses (efectos, música y voces) bajo un volumen maestro.
 * Los sonidos se decodifican bajo demanda y se cachean. Las preferencias de
 * volumen se guardan en el navegador (comodidad por usuario; si el
 * almacenamiento no está disponible, viven en memoria).
 *
 * Política de autoplay: el AudioContext se crea/reanuda en el primer gesto del
 * usuario. Antes de eso, `play` no hace nada y la música pendiente arranca al
 * desbloquearse.
 *
 * Voz de radio (ATC Listening): `playRadio` reproduce una transmisión grabada
 * a través de una cadena de filtro VHF (banda 300-3400 Hz, leve saturación),
 * con estática de fondo y squelch al abrir y cerrar.
 */

export type SfxName =
  | "ui_click"
  | "ui_select"
  | "ui_confirm"
  | "ui_back"
  | "ui_open"
  | "correct"
  | "wrong"
  | "timeout"
  | "streak"
  | "level_up"
  | "exam_start"
  | "exam_end"
  | "count_tick"
  | "count_go"
  | "timer_warning"
  | "radar_ping"
  | "freeze"
  | "shape_blip"
  | "arrow_blip"
  | "pickup"
  | "drop"
  | "collision"
  | "whoosh"
  | "gate_pass"
  | "engine_loop"
  | "airliner_loop"
  | "alert"
  | "dot_light"
  | "tap"
  | "sequence_ok"
  | "place"
  | "solved"
  | "squelch_on"
  | "squelch_off"
  | "radio_static"
  | "score_tick"
  | "result_good"
  | "result_ok"
  | "result_low"
  | "page_turn";

export type MusicTrack = "hub" | "practice" | "exam";

export interface AudioPrefs {
  muted: boolean;
  master: number;
  sfx: number;
  music: number;
  voice: number;
}

const DEFAULT_PREFS: AudioPrefs = { muted: false, master: 0.9, sfx: 0.8, music: 0.35, voice: 1 };
const PREFS_KEY = "fp.audio.prefs";
const SFX_BASE = "/audio/sfx/";
const MUSIC_BASE = "/audio/music/";

/** Ganancia relativa por efecto (mezcla): normaliza lo que se percibe más fuerte. */
const SFX_GAIN: Partial<Record<SfxName, number>> = {
  shape_blip: 0.45,
  arrow_blip: 0.6,
  score_tick: 0.35,
  tap: 0.6,
  ui_click: 0.6,
  engine_loop: 0.35,
  airliner_loop: 0.3,
  radio_static: 0.22,
  collision: 0.85,
  timer_warning: 0.55,
  count_tick: 0.7,
};

type Listener = () => void;

function loadPrefs(): AudioPrefs {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(PREFS_KEY) : null;
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<AudioPrefs>) };
  } catch {
    /* almacenamiento bloqueado: usa valores por defecto */
  }
  return { ...DEFAULT_PREFS };
}

export interface LoopHandle {
  stop: (fadeSec?: number) => void;
  setRate: (rate: number) => void;
  setVolume: (v: number) => void;
}

export interface RadioHandle {
  stop: () => void;
}

class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buses: Partial<Record<"sfx" | "music" | "voice", GainNode>> = {};
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private prefs: AudioPrefs = DEFAULT_PREFS;
  private listeners = new Set<Listener>();
  private musicNow: { track: MusicTrack; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private musicWanted: MusicTrack | null = null;
  private unlockBound = false;
  private lastPlayed = new Map<string, number>();
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;

  constructor() {
    if (typeof window === "undefined") return;
    this.prefs = loadPrefs();
    this.bindUnlock();
  }

  /* ── Estado / preferencias ─────────────────────────────────────────── */

  getPrefs(): AudioPrefs {
    return this.prefs;
  }

  setPrefs(patch: Partial<AudioPrefs>): void {
    this.prefs = { ...this.prefs, ...patch };
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      /* sin almacenamiento: se queda en memoria */
    }
    this.applyGains();
    this.listeners.forEach((l) => l());
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  get unlocked(): boolean {
    return !!this.ctx && this.ctx.state === "running";
  }

  /* ── Contexto ──────────────────────────────────────────────────────── */

  private bindUnlock() {
    if (this.unlockBound) return;
    this.unlockBound = true;
    const unlock = () => {
      this.ensure();
      if (this.ctx?.state === "suspended") void this.ctx.resume();
      if (this.musicWanted && !this.musicNow) this.music(this.musicWanted);
    };
    ["pointerdown", "keydown", "touchstart"].forEach((ev) =>
      window.addEventListener(ev, unlock, { capture: true, passive: true }),
    );
  }

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (this.ctx) return this.ctx;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    (["sfx", "music", "voice"] as const).forEach((b) => {
      const g = this.ctx!.createGain();
      g.connect(this.master!);
      this.buses[b] = g;
    });
    this.applyGains();
    return this.ctx;
  }

  private applyGains() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const m = this.prefs.muted ? 0 : this.prefs.master;
    this.master.gain.setTargetAtTime(m, t, 0.03);
    this.buses.sfx?.gain.setTargetAtTime(this.prefs.sfx, t, 0.03);
    this.buses.music?.gain.setTargetAtTime(this.prefs.music, t, 0.03);
    this.buses.voice?.gain.setTargetAtTime(this.prefs.voice, t, 0.03);
  }

  private load(url: string): Promise<AudioBuffer | null> {
    const ctx = this.ensure();
    if (!ctx) return Promise.resolve(null);
    let p = this.buffers.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((ab) => ctx.decodeAudioData(ab))
        .catch(() => null);
      this.buffers.set(url, p);
    }
    return p;
  }

  /** Precarga efectos (por ejemplo, al abrir un ejercicio). */
  preload(names: SfxName[]): void {
    if (typeof window === "undefined") return;
    // Sin contexto aún, la decodificación espera al primer gesto.
    if (!this.ctx) return;
    names.forEach((n) => void this.load(SFX_BASE + n + ".mp3"));
  }

  /* ── Efectos ───────────────────────────────────────────────────────── */

  play(name: SfxName, opts: { volume?: number; rate?: number; pan?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || this.prefs.muted) return;
    // Evita apilar el mismo sonido en el mismo instante (ráfagas de eventos).
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? 0) < 35) return;
    this.lastPlayed.set(name, now);
    void this.load(SFX_BASE + name + ".mp3").then((buf) => {
      if (!buf || !this.buses.sfx) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opts.rate ?? 1;
      const g = ctx.createGain();
      g.gain.value = (opts.volume ?? 1) * (SFX_GAIN[name] ?? 1);
      let node: AudioNode = g;
      if (opts.pan !== undefined && "createStereoPanner" in ctx) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, opts.pan));
        g.connect(p);
        node = p;
      }
      src.connect(g);
      node.connect(this.buses.sfx);
      src.start();
    });
  }

  /** Bucle continuo (motor, estática). Devuelve un control para detenerlo. */
  loop(name: SfxName, opts: { volume?: number; rate?: number } = {}): LoopHandle {
    const state: { src: AudioBufferSourceNode | null; gain: GainNode | null; stopped: boolean } = {
      src: null,
      gain: null,
      stopped: false,
    };
    const ctx = this.ensure();
    if (ctx) {
      void this.load(SFX_BASE + name + ".mp3").then((buf) => {
        if (!buf || state.stopped || !this.buses.sfx) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        // Evita el clic del borde: recorta 40 ms de cada extremo del bucle.
        src.loopStart = Math.min(0.04, buf.duration / 4);
        src.loopEnd = Math.max(src.loopStart + 0.1, buf.duration - 0.04);
        src.playbackRate.value = opts.rate ?? 1;
        const g = ctx.createGain();
        g.gain.value = 0;
        g.gain.setTargetAtTime((opts.volume ?? 1) * (SFX_GAIN[name] ?? 1), ctx.currentTime, 0.25);
        src.connect(g).connect(this.buses.sfx);
        src.start(0, src.loopStart);
        state.src = src;
        state.gain = g;
      });
    }
    return {
      stop: (fade = 0.3) => {
        state.stopped = true;
        if (state.src && state.gain && this.ctx) {
          const t = this.ctx.currentTime;
          state.gain.gain.setTargetAtTime(0, t, fade / 3);
          state.src.stop(t + fade + 0.05);
        }
      },
      setRate: (r) => {
        if (state.src && this.ctx)
          state.src.playbackRate.setTargetAtTime(r, this.ctx.currentTime, 0.1);
      },
      setVolume: (v) => {
        if (state.gain && this.ctx)
          state.gain.gain.setTargetAtTime(v * (SFX_GAIN[name] ?? 1), this.ctx.currentTime, 0.1);
      },
    };
  }

  /* ── Música ────────────────────────────────────────────────────────── */

  /** Cambia la pista con fundido cruzado; null la detiene. */
  music(track: MusicTrack | null): void {
    this.musicWanted = track;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    if (this.musicNow?.track === track) return;
    const old = this.musicNow;
    if (old) {
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.6);
      old.src.stop(ctx.currentTime + 2.5);
      this.musicNow = null;
    }
    if (!track) return;
    void this.load(MUSIC_BASE + track + ".mp3").then((buf) => {
      if (!buf || this.musicWanted !== track || this.musicNow || !this.buses.music) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(1, ctx.currentTime, 1.2);
      src.connect(g).connect(this.buses.music);
      src.start();
      this.musicNow = { track, src, gain: g };
    });
  }

  /** Baja la música mientras suena una transmisión (ducking). */
  duckMusic(on: boolean): void {
    if (!this.ctx || !this.buses.music) return;
    const target = on ? this.prefs.music * 0.15 : this.prefs.music;
    this.buses.music.gain.setTargetAtTime(target, this.ctx.currentTime, on ? 0.08 : 0.6);
  }

  /** Nivel instantáneo (0-1) de la voz de radio, para medidores y ondas. */
  radioLevel(): number {
    if (!this.analyser || !this.analyserData) return 0;
    this.analyser.getByteTimeDomainData(this.analyserData);
    let sum = 0;
    for (let i = 0; i < this.analyserData.length; i++) {
      const v = (this.analyserData[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / this.analyserData.length) * 3.2);
  }

  /* ── Radio VHF (ATC Listening) ─────────────────────────────────────── */

  /**
   * Reproduce una transmisión grabada con filtro de radio. `rate` cambia la
   * velocidad sin alterar el tono. Llama `onStart`/`onEnd`; si el archivo no
   * carga, llama `onError` para usar la voz sintética de respaldo.
   */
  playRadio(
    url: string,
    opts: { rate?: number; onStart?: () => void; onEnd?: () => void; onError?: () => void } = {},
  ): RadioHandle {
    const ctx = this.ensure();
    const el = new Audio();
    el.crossOrigin = "anonymous";
    el.preload = "auto";
    el.src = url;
    el.playbackRate = opts.rate ?? 1;
    (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    let staticLoop: LoopHandle | null = null;
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      staticLoop?.stop(0.15);
      this.play("squelch_off", { volume: 0.7 });
      this.duckMusic(false);
      opts.onEnd?.();
    };
    if (ctx && this.buses.voice) {
      const src = ctx.createMediaElementSource(el);
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 320;
      hp.Q.value = 0.8;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3300;
      lp.Q.value = 0.9;
      const presence = ctx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 1900;
      presence.gain.value = 5;
      presence.Q.value = 1.1;
      const shaper = ctx.createWaveShaper();
      shaper.curve = radioCurve();
      shaper.oversample = "2x";
      const out = ctx.createGain();
      out.gain.value = 0.95;
      // Medidor del LCD: el analizador va en línea para que siempre se procese.
      if (!this.analyser) {
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.6;
        this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
        this.analyser.connect(this.buses.voice);
      }
      src
        .connect(hp)
        .connect(lp)
        .connect(presence)
        .connect(shaper)
        .connect(out)
        .connect(this.analyser);
    }
    el.addEventListener("ended", finish);
    el.addEventListener("error", () => {
      if (ended) return;
      ended = true;
      staticLoop?.stop(0.1);
      this.duckMusic(false);
      opts.onError?.();
    });
    // Squelch de apertura, estática y luego la voz.
    this.duckMusic(true);
    this.play("squelch_on", { volume: 0.7 });
    staticLoop = ctx ? this.loop("radio_static", { volume: 1 }) : null;
    window.setTimeout(() => {
      if (ended) return;
      el.play()
        .then(() => opts.onStart?.())
        .catch(() => {
          if (ended) return;
          ended = true;
          staticLoop?.stop(0.1);
          opts.onError?.();
        });
    }, 260);
    return {
      stop: () => {
        if (ended) return;
        ended = true;
        el.pause();
        staticLoop?.stop(0.1);
        this.duckMusic(false);
      },
    };
  }
}

/** Curva de saturación suave (carácter de radio). */
function radioCurve(): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 2.2;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

/** Instancia única para toda la app. */
export const gameAudio = new GameAudio();
