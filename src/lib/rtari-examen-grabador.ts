import { extensionDe, type ExtensionAudio } from "@/modules/rtari/rutas";

const MIMES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
const UMBRAL_VOZ_MIN = 0.012;
const UMBRAL_VOZ_MAX = 0.035;
const VOZ_MINIMA_SEG = 1.2;

export interface ClipGrabado {
  blob: Blob | null;
  ext: ExtensionAudio;
  seg: number;
  voz: boolean;
}

export function umbralDeVoz(ruido: number): number {
  return Math.min(UMBRAL_VOZ_MAX, Math.max(UMBRAL_VOZ_MIN, ruido * 2.5));
}

export function soportaGrabacion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

export class GrabadorExamen {
  private mic: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private umbral = UMBRAL_VOZ_MIN;
  private clip: MediaRecorder | null = null;
  private clipFin: Promise<Blob | null> | null = null;
  private clipT0 = 0;
  private vozMs = 0;
  private continuo: MediaRecorder | null = null;
  private continuoFin: Promise<Blob | null> | null = null;
  private oyente: ((nivel: number, hayVoz: boolean) => void) | null = null;
  private alPerderMic: (() => void) | null = null;
  nivel = 0;

  onNivel(fn: ((nivel: number, hayVoz: boolean) => void) | null) {
    this.oyente = fn;
  }

  onMicPerdido(fn: (() => void) | null) {
    this.alPerderMic = fn;
  }

  get vivo(): boolean {
    return this.mic?.getAudioTracks()[0]?.readyState === "live";
  }

  async reconectar(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    await this.abrir();
  }

  async abrir(): Promise<void> {
    if (this.mic) return;
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.mic = mic;
    mic.getAudioTracks()[0]?.addEventListener("ended", () => this.alPerderMic?.());
    const Ctx: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    void ctx.resume().catch(() => {});
    const analizador = ctx.createAnalyser();
    analizador.fftSize = 1024;
    ctx.createMediaStreamSource(mic).connect(analizador);
    const buf = new Float32Array(analizador.fftSize);
    let previo = performance.now();
    this.timer = setInterval(() => {
      analizador.getFloatTimeDomainData(buf);
      let suma = 0;
      for (const x of buf) suma += x * x;
      const rms = Math.sqrt(suma / buf.length);
      const ahora = performance.now();
      const hayVoz = rms > this.umbral;
      if (hayVoz && this.clip) this.vozMs += ahora - previo;
      previo = ahora;
      this.nivel = rms;
      this.oyente?.(Math.min(1, rms * 9), hayVoz);
    }, 60);
  }

  async medirRuido(ms = 1200): Promise<number> {
    const t0 = performance.now();
    const muestras: number[] = [];
    while (performance.now() - t0 < ms) {
      await new Promise((r) => setTimeout(r, 80));
      muestras.push(this.nivel);
    }
    muestras.sort((a, b) => a - b);
    const ruido = muestras[Math.floor(muestras.length * 0.6)] ?? 0;
    this.umbral = umbralDeVoz(ruido);
    return ruido;
  }

  private crear(bits: number): { rec: MediaRecorder; fin: Promise<Blob | null> } | null {
    if (!this.mic) return null;
    const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(this.mic, {
      ...(mime ? { mimeType: mime } : {}),
      audioBitsPerSecond: bits,
    });
    const trozos: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) trozos.push(e.data);
    };
    const fin = new Promise<Blob | null>((resolve) => {
      rec.onstop = () =>
        resolve(trozos.length ? new Blob(trozos, { type: rec.mimeType || "audio/webm" }) : null);
    });
    return { rec, fin };
  }

  empezar(paraExamen = true): void {
    const c = this.crear(48_000);
    if (!c) return;
    this.vozMs = 0;
    this.clip = c.rec;
    this.clipFin = c.fin;
    this.clipT0 = performance.now();
    c.rec.start();
    if (!paraExamen) return;
    if (!this.continuo) {
      const k = this.crear(32_000);
      if (k) {
        this.continuo = k.rec;
        this.continuoFin = k.fin;
        k.rec.start(2000);
      }
    } else if (this.continuo.state === "paused") this.continuo.resume();
  }

  async terminar(): Promise<ClipGrabado> {
    const rec = this.clip;
    const fin = this.clipFin;
    const seg = Math.max(0, (performance.now() - this.clipT0) / 1000);
    this.clip = null;
    this.clipFin = null;
    if (this.continuo?.state === "recording") this.continuo.pause();
    if (!rec || !fin) return { blob: null, ext: "webm", seg: 0, voz: false };
    if (rec.state !== "inactive") rec.stop();
    const blob = await Promise.race([
      fin,
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    return {
      blob,
      ext: extensionDe(blob?.type ?? rec.mimeType),
      seg: Math.round(seg * 10) / 10,
      voz: this.vozMs / 1000 >= VOZ_MINIMA_SEG,
    };
  }

  async cerrar(): Promise<Blob | null> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.oyente = null;
    this.alPerderMic = null;
    if (this.clip && this.clip.state !== "inactive") this.clip.stop();
    this.clip = null;
    const fin = this.continuoFin;
    if (this.continuo && this.continuo.state !== "inactive") this.continuo.stop();
    this.continuo = null;
    this.continuoFin = null;
    const blob = fin
      ? await Promise.race([fin, new Promise<null>((r) => setTimeout(() => r(null), 6000))])
      : null;
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    return blob;
  }
}
