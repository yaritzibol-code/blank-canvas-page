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
 * con estática de fondo y squelch al abrir y cerrar. Con `degrade` (0-1) la
 * transmisión llega peor: más estática y chasquidos, banda más estrecha, algo
 * más de saturación y caídas breves de nivel, todo sembrado por transmisión
 * (repetirla suena igual) y sin tapar nunca un dato por completo.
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
  | "page_turn"
  | "mp_found"
  | "mp_vs_slam"
  | "mp_victory"
  | "mp_defeat"
  | "mp_send"
  | "mp_block"
  | "mp_earn"
  | "mp_power_niebla"
  | "mp_power_turbulencia"
  | "mp_power_escudo"
  | "mp_power_combustible"
  | "mp_power_falla"
  | "mp_power_tormenta"
  | "mp_power_descompresion"
  | "mp_power_cizalladura"
  | "mp_power_derribo";

export type MusicTrack = "hub" | "practice" | "exam" | "mp_search" | "mp_vs";

export interface AudioPrefs {
  muted: boolean;
  master: number;
  sfx: number;
  music: number;
  voice: number;
  /** Sonidos de interfaz de la app (clics, pestañas, ventanas). */
  ui: boolean;
}

const DEFAULT_PREFS: AudioPrefs = {
  muted: false,
  master: 0.9,
  sfx: 0.8,
  music: 0.35,
  voice: 1,
  ui: true,
};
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
  mp_found: 0.85,
  mp_vs_slam: 0.95,
  mp_victory: 0.9,
  mp_defeat: 0.85,
  mp_send: 0.7,
  mp_block: 0.8,
  mp_earn: 0.75,
  mp_power_niebla: 0.7,
  mp_power_turbulencia: 0.9,
  mp_power_escudo: 0.8,
  mp_power_combustible: 0.85,
  mp_power_falla: 0.9,
  mp_power_tormenta: 0.9,
  mp_power_descompresion: 0.8,
  mp_power_cizalladura: 0.9,
  mp_power_derribo: 0.9,
};

const MUSIC_LOOP: Partial<Record<MusicTrack, [number, number]>> = {
  mp_search: [0.5, 26.6786],
};
const MUSIC_ONCE: ReadonlySet<MusicTrack> = new Set<MusicTrack>(["mp_vs"]);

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

export interface RadioOptions {
  rate?: number;
  /** Degradación de la señal, 0 (limpia) a 1 (muy mala). */
  degrade?: number;
  /** Semilla del ruido y los cortes (misma semilla, mismo resultado). */
  seed?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

/** Caída breve de nivel (segundos de audio original). */
export interface RadioDropout {
  t: number;
  dur: number;
  gainDb: number;
}

/** Ráfaga de chasquidos bajo la voz. */
export interface RadioCrackle {
  t: number;
  dur: number;
  gain: number;
}

export interface RadioDegradePlan {
  amount: number;
  dropouts: RadioDropout[];
  crackles: RadioCrackle[];
  /** Ganancia del bucle de estática (1 = normal). */
  staticGain: number;
  /** Nivel del lecho de ruido con chasquidos dentro de la banda de radio. */
  bedGain: number;
  highpassHz: number;
  lowpassHz: number;
  /** Factor de la curva de saturación. */
  drive: number;
}

/** Reglas para que la transmisión siga siendo respondible. */
export const RADIO_DROPOUT_RULES = {
  /** Sin cortes al principio (el identificador). */
  leadSec: 0.4,
  /** Como mucho un corte cada 2 s (nunca dos sobre el mismo dato). */
  minGapSec: 2,
  minDurSec: 0.08,
  maxDurSec: 0.25,
  /** Atenuación máxima: baja el nivel, nunca silencia. */
  maxDepthDb: -18,
  /** Sin cortes en el último tramo. */
  tailSec: 0.3,
} as const;

function radioRng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Plan determinista de degradación para una transmisión de `durationSec`
 * segundos. Puro: se prueba en Node y se aplica en `playRadio`.
 */
export function planRadioDegrade(
  seed: number,
  durationSec: number,
  amount: number,
): RadioDegradePlan {
  const a = Math.max(0, Math.min(1, amount || 0));
  const R = RADIO_DROPOUT_RULES;
  const plan: RadioDegradePlan = {
    amount: a,
    dropouts: [],
    crackles: [],
    staticGain: 1 + 1.8 * a,
    bedGain: a > 0 ? 0.035 + 0.09 * a : 0,
    highpassHz: 320 + 260 * a,
    lowpassHz: 3300 - 900 * a,
    drive: 2.2 + 5 * a,
  };
  if (a <= 0 || !(durationSec > 0)) return plan;
  const rng = radioRng(seed);
  const end = durationSec - R.tailSec;
  let t = R.leadSec + rng() * 0.6;
  while (t < end) {
    if (rng() < 0.4 + 0.45 * a) {
      const dur = Math.min(
        R.maxDurSec,
        R.minDurSec + (0.06 + 0.11 * a) * rng(),
        Math.max(R.minDurSec, end - t),
      );
      const gainDb = Math.max(R.maxDepthDb, -(7 + 11 * a) - 2 * rng());
      plan.dropouts.push({ t: round3(t), dur: round3(dur), gainDb: Math.round(gainDb * 10) / 10 });
      t += R.minGapSec + rng() * (2.4 - 1.4 * a);
    } else {
      t += 0.5 + rng() * 0.9;
    }
  }
  const n = Math.round(durationSec * (0.2 + 0.7 * a) * (0.7 + 0.6 * rng()));
  for (let i = 0; i < n; i++) {
    plan.crackles.push({
      t: round3(0.1 + rng() * Math.max(0, durationSec - 0.2)),
      dur: round3(0.03 + 0.09 * rng()),
      gain: Math.round((0.25 + (0.15 + 0.35 * a) * rng()) * 1000) / 1000,
    });
  }
  plan.crackles.sort((x, y) => x.t - y.t);
  return plan;
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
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
    // Entornos sin DOM completo (pruebas, SSR parcial): sin listeners.
    if (this.unlockBound || typeof window.addEventListener !== "function") return;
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
      src.loop = !MUSIC_ONCE.has(track);
      const points = MUSIC_LOOP[track];
      if (points && src.loop) {
        src.loopStart = points[0];
        src.loopEnd = Math.min(points[1], buf.duration);
      }
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(1, ctx.currentTime, MUSIC_ONCE.has(track) ? 0.05 : 1.2);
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
  playRadio(url: string, opts: RadioOptions = {}): RadioHandle {
    const ctx = this.ensure();
    const amount = Math.max(0, Math.min(1, opts.degrade ?? 0));
    const rate = opts.rate ?? 1;
    const seed = opts.seed ?? 1;
    const el = new Audio();
    el.crossOrigin = "anonymous";
    el.preload = "auto";
    el.src = url;
    el.playbackRate = rate;
    (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    let staticLoop: LoopHandle | null = null;
    let chain: RadioChain | null = null;
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      staticLoop?.stop(0.15);
      chain?.stop();
      this.play("squelch_off", { volume: 0.7 });
      this.duckMusic(false);
      opts.onEnd?.();
    };
    if (ctx && this.buses.voice) {
      const src = ctx.createMediaElementSource(el);
      // Medidor del LCD: el analizador va en línea para que siempre se procese.
      if (!this.analyser) {
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.6;
        this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
        this.analyser.connect(this.buses.voice);
      }
      chain = buildRadioChain(ctx, src, this.analyser, amount, seed);
      // Al empezar a sonar se conocen la duración y el reloj: se programan los cortes.
      el.addEventListener(
        "playing",
        () => {
          const dur = Number.isFinite(el.duration) ? el.duration : 8;
          chain?.schedule(
            planRadioDegrade(seed, dur, amount),
            ctx.currentTime - el.currentTime / rate,
            rate,
          );
        },
        { once: true },
      );
    }
    el.addEventListener("ended", finish);
    el.addEventListener("error", () => {
      if (ended) return;
      ended = true;
      staticLoop?.stop(0.1);
      chain?.stop();
      this.duckMusic(false);
      opts.onError?.();
    });
    // Squelch de apertura, estática y luego la voz.
    this.duckMusic(true);
    this.play("squelch_on", { volume: 0.7 });
    staticLoop = ctx
      ? this.loop("radio_static", { volume: planRadioDegrade(seed, 0, amount).staticGain })
      : null;
    window.setTimeout(() => {
      if (ended) return;
      el.play()
        .then(() => opts.onStart?.())
        .catch(() => {
          if (ended) return;
          ended = true;
          staticLoop?.stop(0.1);
          chain?.stop();
          opts.onError?.();
        });
    }, 260);
    return {
      stop: () => {
        if (ended) return;
        ended = true;
        el.pause();
        staticLoop?.stop(0.1);
        chain?.stop();
        this.duckMusic(false);
      },
    };
  }
}

export interface RadioChain {
  /**
   * Programa los cortes y chasquidos del plan. `t0` es el instante del reloj
   * del contexto en que sonaría el segundo 0 del audio; `rate`, la velocidad.
   */
  schedule: (plan: RadioDegradePlan, t0: number, rate: number) => void;
  stop: () => void;
}

/**
 * Cadena de radio VHF: paso alto → paso bajo → presencia → saturación →
 * (caídas) → salida, más un lecho de ruido con chasquidos dentro de la banda
 * cuando hay degradación. Sirve igual para un AudioContext en vivo y para un
 * OfflineAudioContext (medición).
 */
export function buildRadioChain(
  ctx: BaseAudioContext,
  input: AudioNode,
  output: AudioNode,
  amount: number,
  seed: number,
): RadioChain {
  const base = planRadioDegrade(seed, 0, amount);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = base.highpassHz;
  hp.Q.value = 0.8;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = base.lowpassHz;
  lp.Q.value = 0.9;
  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 1900;
  presence.gain.value = 5 + 2 * base.amount;
  presence.Q.value = 1.1;
  const shaper = ctx.createWaveShaper();
  shaper.curve = radioCurve(base.drive);
  shaper.oversample = "2x";
  const out = ctx.createGain();
  // Compensa el volumen que añade la saturación extra.
  out.gain.value = 0.95 * (1 - 0.2 * base.amount);
  out.connect(output);
  input.connect(hp).connect(lp).connect(presence).connect(shaper);
  if (base.amount <= 0) {
    shaper.connect(out);
    return { schedule: () => {}, stop: () => {} };
  }
  // Las caídas van después de la saturación (si no, la curva las comprime).
  const drop = ctx.createGain();
  shaper.connect(drop).connect(out);
  // Lecho de ruido con chasquidos, limitado a la misma banda; no cae con la voz.
  const nhp = ctx.createBiquadFilter();
  nhp.type = "highpass";
  nhp.frequency.value = base.highpassHz;
  const nlp = ctx.createBiquadFilter();
  nlp.type = "lowpass";
  nlp.frequency.value = base.lowpassHz;
  const bed = ctx.createGain();
  bed.gain.value = base.bedGain;
  const noise = ctx.createBufferSource();
  noise.buffer = crackleBuffer(ctx, seed);
  noise.loop = true;
  noise.connect(nhp).connect(nlp).connect(bed).connect(out);
  noise.start();
  let stopped = false;
  return {
    schedule: (plan, t0, rate) => {
      if (stopped) return;
      const now = ctx.currentTime;
      const at = (t: number) => Math.max(now, t0 + t / rate);
      const lift = plan.bedGain * 1.8;
      for (const d of plan.dropouts) {
        const s0 = at(d.t);
        const s1 = s0 + d.dur / rate;
        const g = Math.pow(10, d.gainDb / 20);
        drop.gain.setValueAtTime(1, s0);
        drop.gain.linearRampToValueAtTime(g, s0 + 0.012);
        drop.gain.setValueAtTime(g, s1 - 0.018);
        drop.gain.linearRampToValueAtTime(1, s1);
        // Cuando la señal cae, sube el ruido (como un desvanecimiento real).
        bed.gain.setValueAtTime(plan.bedGain, s0);
        bed.gain.linearRampToValueAtTime(lift, s0 + 0.012);
        bed.gain.setValueAtTime(lift, s1 - 0.018);
        bed.gain.linearRampToValueAtTime(plan.bedGain, s1);
      }
      for (const c of plan.crackles) {
        const s0 = at(c.t);
        const near = plan.dropouts.some(
          (d) => s0 >= at(d.t) - 0.05 && s0 <= at(d.t + d.dur) + 0.05,
        );
        if (near) continue;
        bed.gain.setValueAtTime(plan.bedGain, s0);
        bed.gain.linearRampToValueAtTime(c.gain, s0 + 0.006);
        bed.gain.linearRampToValueAtTime(plan.bedGain, s0 + c.dur / rate);
      }
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      drop.gain.cancelScheduledValues(t);
      bed.gain.cancelScheduledValues(t);
      bed.gain.setTargetAtTime(0, t, 0.03);
      try {
        noise.stop(t + 0.2);
      } catch {
        /* ya detenido */
      }
    },
  };
}

/** Curva de saturación suave (carácter de radio); `k` más alto satura más. */
function radioCurve(k = 2.2): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

/**
 * Ruido de radio sembrado (2 s en bucle): soplido suave con chasquidos
 * dispersos. Pasa por el mismo filtro que la voz.
 */
function crackleBuffer(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(sr * 2), sr);
  const d = buf.getChannelData(0);
  const rng = radioRng(seed ^ 0x5eed);
  for (let i = 0; i < d.length; i++) d[i] = (rng() * 2 - 1) * 0.35;
  const pops = 90;
  for (let p = 0; p < pops; p++) {
    const at = Math.floor(rng() * (d.length - 64));
    const amp = (rng() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rng());
    const len = 4 + Math.floor(rng() * 40);
    for (let j = 0; j < len; j++) d[at + j] += amp * Math.exp(-j / (len / 4));
  }
  return buf;
}

/** Instancia única para toda la app. */
export const gameAudio = new GameAudio();
