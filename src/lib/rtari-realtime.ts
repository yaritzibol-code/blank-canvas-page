/**
 * Sesión de voz de la entrevista RTARI (WebRTC contra la API Realtime).
 *
 * Cómo funciona:
 *  1. `/api/rtari/session` acuña una credencial efímera con las instrucciones
 *     del sinodal ya dentro (el navegador nunca ve la llave del proyecto);
 *  2. se pide el micrófono y se abre una conexión WebRTC directa con OpenAI:
 *     el audio va y viene por el canal de medios, sin pasar por el servidor;
 *  3. los eventos (transcripciones, turnos, errores) viajan por el canal de
 *     datos `oai-events`, y de ahí sale la transcripción que después se evalúa.
 *
 * La transcripción se arma con dos fuentes distintas: lo que dice el sinodal
 * llega como texto del propio modelo, y lo que dice el alumno lo transcribe el
 * reconocimiento de voz configurado en la sesión.
 */
import { supabase } from "@/integrations/supabase/client";
import { markPracticeSession } from "@/lib/fp/practice.functions";
import { EMPTY_REALTIME_USAGE, type RealtimeUsage } from "@/lib/ai-cost";
import { esEco, palabras, quedoAMedias, textoImposible } from "@/modules/rtari/calidad";
import { RTARI_MAX_MINUTOS, type RtariNivel, type RtariVoice } from "@/modules/rtari/config";

/** Cuánto se espera la transcripción del alumno antes de seguir sin ella. */
const ESPERA_TRANSCRIPCION_MS = 12_000;
const ESPERA_CONEXION_MS = 30_000;
/**
 * Cuánto tiene que hablar el alumno ENCIMA del sinodal para cortarlo. Un
 * ruido (tos, silla, teclado, el eco de la bocina) dura menos; alguien que de
 * verdad quiere interrumpir, más.
 */
const INTERRUPCION_MS = 1_500;
/** Si la transcripción del alumno no llega, el sinodal contesta igual. */
const ESPERA_PARA_CONTESTAR_MS = 6_000;
/** La frase quedó a medias ("because…"): se le da aire antes de contestar. */
const ESPERA_FRASE_A_MEDIAS_MS = 4_500;
/** Voz que empieza sobre el sinodal, o pegada a su final, puede ser su propio eco. */
const COLA_ECO_MS = 800;
const PALABRAS_ECO_TARDIO = 5;
/**
 * Entrada suave de cada turno del sinodal: tapa el chasquido con el que a veces
 * arranca el audio. Espera un instante, sube en una rampa corta, y si el aviso
 * de audio no llega, el volumen vuelve solo.
 */
const ENTRADA_RETRASO_MS = 40;
const ENTRADA_RAMPA_MS = 160;
const ENTRADA_RESPALDO_MS = 600;

/**
 * Lo que el reconocedor "oye" en un ruido o silencio: muletillas y las
 * alucinaciones clásicas de los modelos de voz. Un turno así no es respuesta.
 */
const RUIDO = new Set([
  "",
  "uh",
  "um",
  "umm",
  "uhm",
  "hmm",
  "hm",
  "mm",
  "mmm",
  "ah",
  "eh",
  "oh",
  "er",
  "erm",
  "you",
  "bye",
  "thank you",
  "thanks",
  "thank you very much",
  "thanks for watching",
  "thank you for watching",
  "subtitles by the amaraorg community",
  "so",
  "okay so",
]);

/** `true` si lo transcrito es ruido o muletilla y no una respuesta. */
export function esRuidoTranscrito(texto: string): boolean {
  const limpio = texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (RUIDO.has(limpio)) return true;
  // Sólo signos o una letra suelta.
  return limpio.replace(/[^a-z0-9]/g, "").length < 2;
}

export type RtariEstado =
  "inactiva" | "conectando" | "en_curso" | "terminando" | "terminada" | "error";

export interface RtariTurn {
  role: "examiner" | "candidate";
  text: string;
  /** ms desde el inicio de la entrevista. */
  at: number;
}

export type RtariErrorCode =
  "sin_sesion" | "requiere_pro" | "sin_minutos" | "sin_configurar" | "micro" | "red" | "openai";

export class RtariError extends Error {
  code: RtariErrorCode;
  /** Datos extra del servidor (p. ej. cuántas sesiones lleva hoy). */
  detail?: Record<string, unknown>;
  /**
   * La sesión ya se cerró por este error (no se pudo arrancar).
   *
   * Un error `openai` puede ser un evento suelto de la charla, que no tumba la
   * entrevista, o el rechazo al prepararla/conectarla, que sí. Sin esta marca
   * la pantalla trataba los dos igual y se quedaba en la entrevista con una
   * sesión muerta diciendo "Tu turno".
   */
  fatal = false;

  constructor(code: RtariErrorCode, message: string, detail?: Record<string, unknown>) {
    super(message);
    this.name = "RtariError";
    this.code = code;
    if (detail) this.detail = detail;
  }
}

export interface RtariCallbacks {
  /** Un turno completo (del sinodal o del alumno) entró a la transcripción. */
  onTurn: (turn: RtariTurn) => void;
  /** Texto parcial del sinodal, para que la UI muestre lo que va diciendo. */
  onExaminerPartial?: (text: string) => void;
  /** El sinodal empezó o dejó de hablar. */
  onSpeaking?: (speaking: boolean) => void;
  /**
   * Qué pasa con la voz del alumno: lo estamos escuchando, terminó y se está
   * procesando, o nada (`null`). Para que la pantalla no se sienta muerta.
   */
  onAlumno?: (fase: "escuchando" | "procesando" | null) => void;
  onEstado?: (estado: RtariEstado) => void;
  onError?: (err: RtariError) => void;
}

export interface RtariStartOptions {
  questionIds: string[];
  voice: RtariVoice;
  nivel: RtariNivel;
}

/** Nivel de voz del micrófono (0-1) para pintar el indicador. */
export type LevelListener = (level: number) => void;

/**
 * La entrevista en curso en esta pestaña, si la hay.
 *
 * Vive en el módulo y no en la clase porque lo que se quiere impedir es que
 * dos INSTANCIAS distintas estén sonando a la vez.
 */
let sesionViva: RtariRealtimeSession | null = null;

/** Deja a `sesion` como la única entrevista viva, cerrando la anterior. */
function tomarElTurno(sesion: RtariRealtimeSession) {
  if (sesionViva && sesionViva !== sesion) sesionViva.stop();
  sesionViva = sesion;
}

function soltarElTurno(sesion: RtariRealtimeSession) {
  if (sesionViva === sesion) sesionViva = null;
}

interface SessionResponse {
  value: string;
  expiresAt: number | null;
  model: string;
  /** Id con el que el servidor reservó los minutos; vuelve en la liquidación. */
  sessionId: string;
  /** Cuánto puede durar ESTA entrevista según el saldo del alumno. */
  maxMinutos: number;
  /** El navegador decide cuándo contesta el sinodal (ver `rtari.server.ts`). */
  turnosManuales?: boolean;
}

/** Lo que hay que liquidar al colgar: duración real y consumo reportado. */
export interface RtariCierre {
  sessionId: string;
  model: string;
  durationSec: number;
  usage: RealtimeUsage;
}

export class RtariRealtimeSession {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private mic: MediaStream | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private rafId: number | null = null;
  /* ── Entrada suave de la voz del sinodal ── */
  private fundidoRaf: number | null = null;
  private fundidoTimer: ReturnType<typeof setTimeout> | null = null;
  /* ── Grabación de la entrevista (para auditoría) ── */
  private recCtx: AudioContext | null = null;
  private recorder: MediaRecorder | null = null;
  private recChunks: Blob[] = [];
  private recDone: Promise<Blob | null> | null = null;
  private cutoffTimer: ReturnType<typeof setTimeout> | null = null;
  private startedAt = 0;
  private endedAt = 0;
  private cancelConnectionWait: (() => void) | null = null;
  private estado: RtariEstado = "inactiva";
  private parciales = new Map<string, string>();
  private cb: RtariCallbacks;
  private levelListener: LevelListener | null = null;
  /** Consumo acumulado que reporta la API en cada `response.done`. */
  private usage: RealtimeUsage = { ...EMPTY_REALTIME_USAGE };
  private sessionId = "";
  private model = "";
  /** Token del alumno, para poder liquidar al cerrar la pestaña sin esperas. */
  private token = "";
  /** Ya se entregó el cierre a quien va a liquidar esta sesión. */
  private liquidada = false;
  /**
   * El sinodal tiene una respuesta en curso.
   *
   * La API Realtime no serializa las respuestas: si se le pide una segunda
   * mientras la primera sigue, genera las dos y el alumno oye dos voces
   * encimadas. Esta bandera es lo que garantiza que sólo haya una.
   */
  private respuestaEnCurso = false;
  /**
   * Cola de turnos para que la transcripción salga en el orden real.
   *
   * Lo que dice el sinodal llega casi al instante, pero lo que dijo el alumno
   * tarda: Whisper transcribe cuando el turno ya se cerró. Si cada turno se
   * pinta al llegar, la pantalla muestra "sinodal, sinodal, alumno" y parece
   * que el examinador habló dos veces. Aquí se aparta el lugar del alumno en
   * cuanto se corta su audio y los turnos posteriores esperan a que llegue su
   * texto (o a que se agote la espera).
   */
  private cola: Array<{ itemId?: string; turn: RtariTurn | null; desde: number }> = [];
  private colaTimer: ReturnType<typeof setTimeout> | null = null;
  /** Se pidió repetir mientras hablaba: se dispara al confirmarse el corte. */
  private repeticionPendiente = false;
  /**
   * Entró un `stop()` mientras `start()` seguía trabajando.
   *
   * `start()` tiene cuatro esperas (credencial, micrófono, oferta, respuesta
   * SDP) y cerrar la sesión durante cualquiera de ellas no detenía nada: al
   * volver de la espera seguía conectándose. Así es como acababan dos
   * sinodales hablando encima, cada uno con su propia transcripción.
   */
  private cancelada = false;
  /* ── Turnos manuales: el navegador decide cuándo contesta el sinodal ── */
  private turnosManuales = false;
  /** El audio del sinodal está sonando en la bocina. */
  private sinodalSonando = false;
  /** El alumno está hablando ahora; `sobreSinodal` si empezó encima de él. */
  private hablaAlumno: { sobreSinodal: boolean } | null = null;
  private interrupcionTimer: ReturnType<typeof setTimeout> | null = null;
  /** Turnos de audio que eran ruido encima del sinodal: no cuentan. */
  private descartados = new Set<string>();
  /** Turnos del alumno esperando su texto para decidir si se contesta. */
  private esperas = new Map<string, ReturnType<typeof setTimeout>>();
  /** Turnos a los que el sinodal ya contestó sin esperar su texto. */
  private contestadosSinTexto = new Set<string>();
  /** Hay que contestar en cuanto termine la respuesta en curso. */
  private contestarAlTerminar = false;
  /** Lo último que dijo el sinodal, para reconocer su eco en el micrófono. */
  private ultimoSinodal = "";
  private inicioVoz = new Map<string, number>();
  private duracionVoz = new Map<string, number>();
  private pegadoAlSinodal = new Set<string>();
  private finSinodal = 0;
  private continuacionTimer: ReturnType<typeof setTimeout> | null = null;
  /** Turnos descartados por ser eco del sinodal o texto inventado por ruido. */
  private ecos = 0;
  private recAlumno: MediaRecorder | null = null;
  private recAlumnoDone: Promise<Blob | null> | null = null;
  /** Minutos que el servidor reservó para esta entrevista. */
  maxMinutos = 0;
  /**
   * Por qué se colgó sola una entrevista que ya estaba en curso: se acabó el
   * tiempo reservado o se cayó la conexión. `null` si la colgó quien la usa.
   */
  motivoCierre: "tiempo" | "conexion" | null = null;

  constructor(cb: RtariCallbacks) {
    this.cb = cb;
  }

  /**
   * Datos para liquidar la sesión: cuánto duró y cuánto consumió.
   *
   * El consumo lo reporta la propia API por el canal de datos, así que sirve
   * para saber el costo real —no para cobrar—: quien cobra es el servidor, con
   * los minutos que reservó por adelantado.
   */
  cierre(): RtariCierre {
    return {
      sessionId: this.sessionId,
      model: this.model,
      // Acotado al máximo del módulo: si el equipo se durmió a media
      // entrevista el reloj de pared salta, y una duración fuera de rango hacía
      // que el servidor rechazara la liquidación entera (y el costo no se
      // bitacorizaba). El servidor de todos modos cobra como mucho lo reservado.
      durationSec: Math.min(Math.round(this.elapsed() / 1000), RTARI_MAX_MINUTOS * 60),
      usage: { ...this.usage },
    };
  }

  /**
   * Igual que `cierre()`, pero sólo la PRIMERA vez; después devuelve `null`.
   *
   * La entrevista puede terminar por dos caminos —el botón de terminar y la
   * limpieza al desmontar— y ambos quieren liquidar. Que el permiso lo dé la
   * sesión, y una sola vez, evita que el mismo consumo se bitacorice dos veces
   * y que se devuelvan minutos por duplicado.
   */
  tomarCierre(): RtariCierre | null {
    if (this.liquidada || !this.sessionId) return null;
    this.liquidada = true;
    return this.cierre();
  }

  getEstado(): RtariEstado {
    return this.estado;
  }

  ecosDescartados(): number {
    return this.ecos;
  }

  /** ms transcurridos desde que arrancó la entrevista. */
  elapsed(): number {
    return this.startedAt === 0 ? 0 : (this.endedAt || Date.now()) - this.startedAt;
  }

  onLevel(fn: LevelListener | null) {
    this.levelListener = fn;
    // Si la UI se suscribe con la entrevista ya andando, el medidor arranca
    // aquí: así el orden de las llamadas deja de importar.
    if (fn && this.mic && this.rafId === null) this.watchLevel(this.mic);
  }

  private setEstado(e: RtariEstado) {
    if (this.estado === e) return;
    this.estado = e;
    this.cb.onEstado?.(e);
  }

  private fail(err: RtariError): never {
    err.fatal = true;
    this.setEstado("error");
    this.cb.onError?.(err);
    this.stop();
    throw err;
  }

  /** Abre la entrevista. Resuelve cuando el sinodal ya puede oír al alumno. */
  async start(opts: RtariStartOptions): Promise<void> {
    if (this.estado === "conectando" || this.estado === "en_curso") return;
    this.cancelada = false;
    this.setEstado("conectando");

    // Sólo puede haber una entrevista a la vez. Si quedó una viva —una pestaña
    // que no terminó de limpiar, un montaje repetido del componente— se cierra
    // aquí: dos sesiones abiertas significan dos sinodales hablando encima y el
    // doble de minutos consumidos.
    tomarElTurno(this);

    const secret = await this.mintSecret(opts);
    this.sessionId = secret.sessionId;
    this.model = secret.model;
    this.maxMinutos = secret.maxMinutos;
    this.turnosManuales = secret.turnosManuales === true;
    // Cerrar o recargar la pestaña no desmonta nada: sin esto la reserva
    // completa se quedaba cobrada aunque la entrevista hubiera durado segundos.
    if (typeof window !== "undefined") window.addEventListener("pagehide", this.alOcultarPagina);
    // A partir de aquí ya hay minutos reservados: si la sesión se canceló
    // durante la espera hay que soltarlos, no sólo dejar de conectarse.
    if (this.cancelada) return this.abortar();

    // El micrófono se pide después de la credencial: si el usuario no es Pro o
    // se quedó sin minutos, no tiene sentido molestarlo con el permiso.
    let mic: MediaStream;
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      this.fail(
        new RtariError(
          "micro",
          "No pude usar tu micrófono. Revisa el permiso del navegador y vuelve a intentarlo.",
        ),
      );
    }
    if (this.cancelada) {
      mic.getTracks().forEach((t) => t.stop());
      return this.abortar();
    }
    this.mic = mic;
    this.watchLevel(mic);

    const pc = new RTCPeerConnection();
    this.pc = pc;

    // Voz del sinodal.
    //
    // El elemento va colgado del DOM, aunque no se vea: un `<audio>` suelto
    // reproduce, pero queda fuera de lo que el navegador considera su salida
    // de audio, y la cancelación de eco del micrófono deja de reconocer esa
    // voz como propia. Resultado: el micro se oye a sí mismo y el detector de
    // silencios cree que el alumno habló.
    const audioEl = document.createElement("audio");
    audioEl.autoplay = true;
    audioEl.setAttribute("playsinline", "");
    audioEl.style.display = "none";
    document.body.appendChild(audioEl);
    this.audioEl = audioEl;
    pc.ontrack = (e) => {
      const remoto = e.streams[0] ?? null;
      audioEl.srcObject = remoto;
      // `autoplay` no siempre basta (Safari en iOS, pestañas sin gesto
      // reciente): se pide la reproducción explícitamente.
      if (remoto) void audioEl.play().catch(() => {});
      // Se graba la mezcla (alumno + sinodal) para que la entrevista pueda
      // escucharse después en la auditoría del panel.
      if (remoto) this.startRecording(mic, remoto);
    };
    this.grabarAlumno(mic);

    const track = mic.getAudioTracks()[0];
    if (track) pc.addTrack(track, mic);

    const dc = pc.createDataChannel("oai-events");
    this.dc = dc;
    dc.addEventListener("message", (e) => this.onEvent(e.data as string));

    const disconnected = () => {
      if (this.cancelada || this.estado !== "en_curso") return;
      this.motivoCierre = "conexion";
      // Lo que ya estaba en la fila se entrega: la pantalla evalúa lo que se
      // alcanzó a decir en vez de tirar la entrevista.
      this.vaciarCola(true);
      this.stop();
      this.setEstado("terminada");
      this.cb.onError?.(new RtariError("red", "Se cortó la conexión con el sinodal."));
    };
    dc.addEventListener("close", disconnected);
    dc.addEventListener("error", disconnected);
    pc.addEventListener("connectionstatechange", () => {
      if (["failed", "disconnected", "closed"].includes(pc.connectionState)) disconnected();
    });

    try {
      const offer = await pc.createOffer();
      if (this.cancelada) return this.abortar();
      await pc.setLocalDescription(offer);
      if (this.cancelada) return this.abortar();

      const res = await fetch(
        `https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(secret.model)}`,
        {
          method: "POST",
          body: offer.sdp ?? "",
          headers: {
            Authorization: `Bearer ${secret.value}`,
            "Content-Type": "application/sdp",
          },
        },
      );
      if (!res.ok) {
        this.fail(new RtariError("openai", `OpenAI rechazó la conexión (${res.status}).`));
      }
      const answer = await res.text();
      // Última oportunidad de no conectar: pasado este punto ya hay audio.
      if (this.cancelada) return this.abortar();
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
      if (this.cancelada) return this.abortar();
      await this.waitForChannel(pc, dc);
    } catch (err) {
      if (err instanceof RtariError) throw err;
      if (this.cancelada) return this.abortar();
      this.fail(new RtariError("red", "No pude abrir la sesión de voz. Revisa tu conexión."));
    }

    if (this.cancelada) return this.abortar();

    this.startedAt = Date.now();
    this.endedAt = 0;
    this.setEstado("en_curso");
    void markPracticeSession({ data: { id: this.sessionId, action: "connected" } }).catch(() => {});

    // Corte duro a los minutos que el servidor reservó: pasado ese punto el
    // alumno ya no tiene saldo y la sesión sólo seguiría generando costo.
    const tope = Math.min(this.maxMinutos || RTARI_MAX_MINUTOS, RTARI_MAX_MINUTOS);
    this.cutoffTimer = setTimeout(() => {
      if (this.estado !== "en_curso") return;
      this.motivoCierre = "tiempo";
      this.finish();
    }, tope * 60_000);

    // El sinodal abre la entrevista en cuanto el canal está listo.
    this.pedirRespuesta();
  }

  /** SDP acceptance is not proof that ICE/DTLS and the data channel connected. */
  private waitForChannel(pc: RTCPeerConnection, dc: RTCDataChannel): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        dc.removeEventListener("open", opened);
        dc.removeEventListener("close", failed);
        dc.removeEventListener("error", failed);
        pc.removeEventListener("connectionstatechange", changed);
        this.cancelConnectionWait = null;
        if (error) reject(error);
        else resolve();
      };
      const opened = () => finish();
      const failed = () => finish(new Error("Voice channel unavailable"));
      const changed = () => {
        if (["failed", "closed", "disconnected"].includes(pc.connectionState)) failed();
      };
      const timer = setTimeout(failed, ESPERA_CONEXION_MS);
      this.cancelConnectionWait = opened;
      dc.addEventListener("open", opened);
      dc.addEventListener("close", failed);
      dc.addEventListener("error", failed);
      pc.addEventListener("connectionstatechange", changed);
      if (this.cancelada || dc.readyState === "open") opened();
      else if (dc.readyState === "closed") failed();
      else changed();
    });
  }

  /**
   * Deshace un arranque que se canceló a media conexión.
   *
   * Cierra lo que se haya alcanzado a abrir y, sobre todo, devuelve los
   * minutos que el servidor ya había reservado: la sesión nunca llegó a sonar,
   * así que no debe costarle nada al alumno.
   */
  private async abortar(): Promise<void> {
    const sessionId = this.sessionId;
    const model = this.model;
    this.stop();
    this.setEstado("terminada");
    if (!sessionId || this.liquidada) return;
    this.liquidada = true;

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      await fetch("/api/rtari/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          sessionId,
          model,
          durationSec: 0,
          usage: {},
        }),
      });
    } catch {
      // Si no se pudo avisar, los minutos quedan apartados hasta que el alumno
      // vuelva a entrar: preferible eso a dejar la sesión conectada.
    }
  }

  /** Pide la credencial efímera a nuestro servidor. */
  private async mintSecret(opts: RtariStartOptions): Promise<SessionResponse> {
    let token: string | undefined;
    try {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token;
    } catch {
      token = undefined;
    }
    if (!token) {
      this.fail(
        new RtariError("sin_sesion", "Vuelve a iniciar sesión para practicar la entrevista."),
      );
    }
    this.token = token;

    let res: Response;
    try {
      res = await fetch("/api/rtari/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(opts),
      });
    } catch {
      this.fail(new RtariError("red", "No pude contactar al servidor. Revisa tu conexión."));
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const code = String(body.error ?? "");
      if (res.status === 402 || code === "requiere_pro") {
        this.fail(
          new RtariError("requiere_pro", "La entrevista por voz es parte de FlightPath Pro."),
        );
      }
      if (res.status === 429 || code === "sin_minutos") {
        this.fail(
          new RtariError(
            "sin_minutos",
            "Te quedaste sin minutos de entrevista. Compra más o espera a tu siguiente ciclo.",
            body,
          ),
        );
      }
      if (res.status === 503 || code === "sin_configurar") {
        this.fail(
          new RtariError(
            "sin_configurar",
            "La entrevista por voz aún no está configurada en el servidor.",
          ),
        );
      }
      this.fail(new RtariError("openai", "No pude preparar la entrevista. Inténtalo de nuevo."));
    }

    return (await res.json()) as SessionResponse;
  }

  private send(payload: Record<string, unknown>) {
    if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(payload));
  }

  /** Pide al sinodal que repita la pregunta (sin sacarlo de su guion). */
  repetir() {
    if (this.estado !== "en_curso") return;
    this.send({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: "Could you repeat the question, please?" }],
      },
    });

    // Si el sinodal está hablando hay que CORTARLO antes de pedirle otra cosa.
    // La API acepta respuestas concurrentes: pedir una segunda sin cancelar la
    // primera no la reemplaza, la encima, y se oyen las dos voces a la vez.
    if (this.respuestaEnCurso) {
      this.repeticionPendiente = true;
      this.send({ type: "response.cancel" });
      return;
    }
    this.pedirRespuesta();
  }

  /**
   * Pide una respuesta al sinodal, y sólo si no hay otra en curso.
   *
   * Es el único lugar del que sale un `response.create`. La bandera se levanta
   * aquí mismo, sin esperar la confirmación del servidor, porque dos clics
   * seguidos son más rápidos que el viaje de ida y vuelta.
   */
  private pedirRespuesta() {
    if (this.cancelada || this.dc?.readyState !== "open" || this.respuestaEnCurso) return;
    this.respuestaEnCurso = true;
    this.send({ type: "response.create" });
  }

  /** Silencia o reactiva el micrófono sin cerrar la sesión. */
  setMuted(muted: boolean) {
    this.mic?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
  }

  /* ── Orden de la transcripción ── */

  /**
   * Entrega los turnos que ya están listos, sin adelantarse a los que faltan.
   *
   * Si el primero de la fila es un hueco del alumno todavía sin texto, todo
   * espera: así nunca se ven dos turnos del sinodal seguidos con la respuesta
   * del alumno colada después. Pasada la espera máxima el hueco se descarta y
   * la conversación sigue.
   */
  private vaciarCola(forzar = false) {
    while (this.cola.length > 0) {
      const primero = this.cola[0]!;
      if (primero.turn) {
        this.cola.shift();
        this.cb.onTurn(primero.turn);
        continue;
      }
      if (forzar || Date.now() - primero.desde > ESPERA_TRANSCRIPCION_MS) {
        this.cola.shift();
        continue;
      }
      break;
    }
    if (this.cola.length > 0 && !forzar) this.programarVaciado();
    else if (this.colaTimer) {
      clearTimeout(this.colaTimer);
      this.colaTimer = null;
    }
  }

  private programarVaciado() {
    if (this.colaTimer) return;
    this.colaTimer = setTimeout(() => {
      this.colaTimer = null;
      this.vaciarCola();
    }, 400);
  }

  /** Cierra la entrevista de forma ordenada (el debrief lo pide la UI). */
  finish() {
    if (this.estado !== "en_curso") return;
    this.setEstado("terminando");
    // Lo que quedó en la fila se entrega antes de colgar: si no, el último
    // turno del sinodal nunca llegaría a la transcripción que se evalúa.
    this.vaciarCola(true);
    this.stop();
    this.setEstado("terminada");
  }

  /** Libera micrófono, conexión y temporizadores. Es idempotente. */
  stop() {
    soltarElTurno(this);
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.alOcultarPagina);
    }
    this.cancelada = true;
    if (this.startedAt && !this.endedAt) this.endedAt = Date.now();
    this.cancelConnectionWait?.();
    this.respuestaEnCurso = false;
    this.repeticionPendiente = false;
    this.contestarAlTerminar = false;
    if (this.interrupcionTimer) {
      clearTimeout(this.interrupcionTimer);
      this.interrupcionTimer = null;
    }
    this.cancelarContinuacion();
    this.esperas.forEach((t) => clearTimeout(t));
    this.esperas.clear();
    this.contestadosSinTexto.clear();
    this.descartados.clear();
    if (this.cutoffTimer) {
      clearTimeout(this.cutoffTimer);
      this.cutoffTimer = null;
    }
    if (this.colaTimer) {
      clearTimeout(this.colaTimer);
      this.colaTimer = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.levelListener?.(0);
    try {
      this.dc?.close();
    } catch {
      /* el canal ya estaba cerrado */
    }
    this.dc = null;
    try {
      this.pc?.close();
    } catch {
      /* la conexión ya estaba cerrada */
    }
    this.pc = null;
    this.stopRecorder();
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.cancelarFundido();
    if (this.audioEl) {
      // Pausar antes de soltar la fuente: si no, el elemento puede seguir
      // sonando con lo que ya tenía en el búfer.
      this.audioEl.pause();
      this.audioEl.srcObject = null;
      this.audioEl.remove();
      this.audioEl = null;
    }
    void this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
  }

  /**
   * La pestaña se cierra, recarga o navega fuera con la entrevista abierta.
   *
   * Ahí ya no corre la limpieza de React, así que se cuelga y se liquida aquí
   * mismo con `keepalive`, que el navegador entrega aunque la página se vaya.
   * Si la liquidación ya la tomó otro camino, `liquidada` lo impide.
   */
  private alOcultarPagina = () => {
    this.stop();
    const cierre = this.tomarCierre();
    if (cierre && this.token) {
      try {
        void fetch("/api/rtari/settle", {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.token}` },
          body: JSON.stringify(cierre),
        }).catch(() => {});
      } catch {
        /* sin red: la reserva queda cobrada, como antes */
      }
    }
    // Lo que la pantalla tenga que hacer (evaluar lo que haya) sigue su curso
    // si la página vuelve del bfcache.
    this.setEstado("terminada");
  };

  /* ── Turnos manuales ── */

  /**
   * Decide qué hacer con la voz del alumno cuando el navegador lleva los
   * turnos. Devuelve `true` si el evento ya quedó atendido.
   *
   * - Si habla ENCIMA del sinodal, sólo lo corta tras `INTERRUPCION_MS` de voz
   *   seguida; algo más corto (tos, ruido, eco) se descarta sin tocarlo.
   * - Cuando termina de hablar se espera su texto: si es ruido o muletilla el
   *   sinodal sigue esperando; si es una respuesta, contesta.
   */
  private manejarTurnoAlumno(type: string, evt: Record<string, unknown>): boolean {
    const id = String(evt.item_id ?? "");

    if (type === "input_audio_buffer.speech_started") {
      this.cancelarContinuacion();
      if (id) this.inicioVoz.set(id, Number(evt.audio_start_ms));
      const sobreSinodal = this.respuestaEnCurso || this.sinodalSonando;
      if (id && (sobreSinodal || Date.now() - this.finSinodal < COLA_ECO_MS))
        this.pegadoAlSinodal.add(id);
      this.hablaAlumno = { sobreSinodal };
      if (sobreSinodal) {
        if (this.interrupcionTimer) clearTimeout(this.interrupcionTimer);
        this.interrupcionTimer = setTimeout(() => {
          this.interrupcionTimer = null;
          // Lleva rato hablando encima: es intencional, se corta al sinodal.
          if (this.hablaAlumno) this.hablaAlumno.sobreSinodal = false;
          this.cortarSinodal();
          this.cb.onAlumno?.("escuchando");
        }, INTERRUPCION_MS);
      }
      return true;
    }

    if (type === "input_audio_buffer.speech_stopped") {
      const inicio = this.inicioVoz.get(id);
      if (inicio !== undefined) {
        this.inicioVoz.delete(id);
        this.duracionVoz.set(id, Number(evt.audio_end_ms) - inicio);
      }
      if (this.interrupcionTimer) {
        clearTimeout(this.interrupcionTimer);
        this.interrupcionTimer = null;
      }
      const fueRuido = this.hablaAlumno?.sobreSinodal === true;
      this.hablaAlumno = null;
      if (fueRuido && id) {
        this.descartados.add(id);
        return true;
      }
      return false; // aparta su lugar en la transcripción (manejo normal)
    }

    if (type === "input_audio_buffer.committed") {
      if (id && this.descartados.has(id)) {
        // Se borra de la conversación para que el sinodal no lo "oiga".
        this.send({ type: "conversation.item.delete", item_id: id });
        return true;
      }
      if (id && !this.esperas.has(id)) {
        this.esperas.set(
          id,
          setTimeout(() => {
            this.esperas.delete(id);
            this.contestadosSinTexto.add(id);
            this.contestar();
          }, ESPERA_PARA_CONTESTAR_MS),
        );
      }
      return false;
    }

    if (type === "conversation.item.input_audio_transcription.completed") {
      if (id && this.descartados.has(id)) {
        this.descartados.delete(id);
        return true;
      }
      const espera = this.esperas.get(id);
      if (espera) clearTimeout(espera);
      this.esperas.delete(id);
      const yaContestado = this.contestadosSinTexto.delete(id);
      const texto = String(evt.transcript ?? "");
      const duracion = this.duracionVoz.get(id) ?? NaN;
      this.duracionVoz.delete(id);
      const pegado = this.pegadoAlSinodal.delete(id);
      const eco =
        esEco(texto, this.ultimoSinodal) &&
        (pegado || palabras(texto).length >= PALABRAS_ECO_TARDIO);
      const falso = eco || textoImposible(texto, duracion);
      if (falso) this.ecos++;
      if (falso || esRuidoTranscrito(texto)) {
        // No era una respuesta: fuera de la conversación y de la transcripción.
        if (id) this.send({ type: "conversation.item.delete", item_id: id });
        const hueco = this.cola.findIndex((e) => e.itemId === id && e.turn === null);
        if (hueco >= 0) this.cola.splice(hueco, 1);
        this.vaciarCola();
        return true;
      }
      if (!yaContestado) {
        if (quedoAMedias(texto)) this.esperarContinuacion();
        else this.contestar();
      }
      return false; // entra a la transcripción (manejo normal)
    }

    if (type === "conversation.item.input_audio_transcription.failed") {
      const espera = this.esperas.get(id);
      if (espera) {
        clearTimeout(espera);
        this.esperas.delete(id);
        this.contestar();
      }
      return true;
    }

    return false;
  }

  /** El alumno se quedó pensando a media frase: si no sigue, contesta. */
  private esperarContinuacion() {
    this.cancelarContinuacion();
    if (this.hablaAlumno) return;
    this.cb.onAlumno?.("escuchando");
    this.continuacionTimer = setTimeout(() => {
      this.continuacionTimer = null;
      this.cb.onAlumno?.("procesando");
      this.contestar();
    }, ESPERA_FRASE_A_MEDIAS_MS);
  }

  private cancelarContinuacion() {
    if (this.continuacionTimer) clearTimeout(this.continuacionTimer);
    this.continuacionTimer = null;
  }

  /** Que el sinodal conteste; si está hablando, en cuanto termine. */
  private contestar() {
    this.cancelarContinuacion();
    if (this.respuestaEnCurso) {
      this.contestarAlTerminar = true;
      return;
    }
    this.pedirRespuesta();
  }

  /* ── Entrada suave de la voz ── */

  /**
   * Al empezar cada turno del sinodal, el audio en tiempo real a veces trae un
   * chasquido o ruido en el primer instante (la voz arranca tras un silencio).
   * Se baja el volumen en cuanto el servidor crea la respuesta y se sube con
   * una rampa corta cuando empieza el audio: el chasquido queda tapado y la
   * voz entra limpia.
   *
   * Si el aviso de "empezó el audio" no llegara, el volumen regresa solo: el
   * sinodal nunca se queda mudo.
   */
  private silenciarEntrada() {
    const el = this.audioEl;
    if (!el) return;
    this.cancelarFundido();
    el.volume = 0;
    this.fundidoTimer = setTimeout(() => this.subirVoz(0), ENTRADA_RESPALDO_MS);
  }

  private subirVoz(retraso: number) {
    const el = this.audioEl;
    if (!el) return;
    this.cancelarFundido();
    const arrancar = () => {
      this.fundidoTimer = null;
      const desde = el.volume;
      if (desde >= 1) return;
      const t0 = performance.now();
      const paso = () => {
        const k = Math.min(1, (performance.now() - t0) / ENTRADA_RAMPA_MS);
        el.volume = desde + (1 - desde) * k * k;
        this.fundidoRaf = k < 1 ? requestAnimationFrame(paso) : null;
      };
      this.fundidoRaf = requestAnimationFrame(paso);
    };
    if (retraso > 0) this.fundidoTimer = setTimeout(arrancar, retraso);
    else arrancar();
  }

  private cancelarFundido() {
    if (this.fundidoTimer) clearTimeout(this.fundidoTimer);
    this.fundidoTimer = null;
    if (this.fundidoRaf !== null) cancelAnimationFrame(this.fundidoRaf);
    this.fundidoRaf = null;
  }

  /** Corta al sinodal (respuesta y audio que ya iba en la bocina). */
  private cortarSinodal() {
    if (this.respuestaEnCurso) this.send({ type: "response.cancel" });
    if (this.sinodalSonando) this.send({ type: "output_audio_buffer.clear" });
  }

  /* ── Eventos del canal de datos ── */

  private onEvent(raw: string) {
    // Una sesión cancelada ya no aporta a la transcripción: si dos llegaran a
    // convivir un instante, sólo la vigente escribe.
    if (this.cancelada) return;

    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(evt.type ?? "");

    // Texto del sinodal, según se genera. El nombre del evento cambió entre
    // versiones de la API; se aceptan los dos para no depender de eso.
    if (
      type === "response.output_audio_transcript.delta" ||
      type === "response.audio_transcript.delta"
    ) {
      const id = String(evt.item_id ?? evt.response_id ?? "actual");
      const next = (this.parciales.get(id) ?? "") + String(evt.delta ?? "");
      this.parciales.set(id, next);
      this.cb.onExaminerPartial?.(next);
      this.cb.onSpeaking?.(true);
      return;
    }

    if (
      type === "response.output_audio_transcript.done" ||
      type === "response.audio_transcript.done"
    ) {
      const id = String(evt.item_id ?? evt.response_id ?? "actual");
      const text = String(evt.transcript ?? this.parciales.get(id) ?? "").trim();
      this.parciales.delete(id);
      if (text) {
        this.ultimoSinodal = text;
        this.cola.push({
          turn: { role: "examiner", text, at: this.elapsed() },
          desde: Date.now(),
        });
        this.vaciarCola();
      }
      this.cb.onExaminerPartial?.("");
      return;
    }

    if (type === "response.created" && !this.sinodalSonando) {
      this.silenciarEntrada();
    }
    if (type === "output_audio_buffer.started") {
      this.sinodalSonando = true;
      this.subirVoz(ENTRADA_RETRASO_MS);
    } else if (type === "output_audio_buffer.stopped" || type === "output_audio_buffer.cleared") {
      this.sinodalSonando = false;
      this.finSinodal = Date.now();
    }

    if (type === "input_audio_buffer.speech_started") {
      if (!(this.respuestaEnCurso || this.sinodalSonando)) this.cb.onAlumno?.("escuchando");
    } else if (type === "input_audio_buffer.speech_stopped") {
      this.cb.onAlumno?.(this.respuestaEnCurso || this.sinodalSonando ? null : "procesando");
    } else if (type === "response.created" || type === "output_audio_buffer.started") {
      this.cb.onAlumno?.(null);
    } else if (
      type === "conversation.item.input_audio_transcription.completed" &&
      !this.respuestaEnCurso
    ) {
      // Si era ruido no habrá respuesta: se suelta el "procesando".
      if (esRuidoTranscrito(String(evt.transcript ?? ""))) this.cb.onAlumno?.(null);
    }

    if (this.turnosManuales && this.manejarTurnoAlumno(type, evt)) return;

    // El servidor confirma que empezó una respuesta. Puede nacer de nuestro
    // `response.create` o del detector de silencios cuando el alumno termina
    // de hablar; en los dos casos ocupa el turno del sinodal.
    if (type === "response.created") {
      this.respuestaEnCurso = true;
      return;
    }

    if (type === "response.done" || type === "output_audio_buffer.stopped") {
      this.cb.onSpeaking?.(false);
      if (type === "response.done") {
        this.respuestaEnCurso = false;
        this.acumulaUso((evt.response as { usage?: unknown } | undefined)?.usage);
        // La repetición esperaba a que se cortara la respuesta anterior.
        if (this.repeticionPendiente) {
          this.repeticionPendiente = false;
          this.contestarAlTerminar = false;
          this.pedirRespuesta();
        } else if (this.contestarAlTerminar) {
          this.contestarAlTerminar = false;
          this.pedirRespuesta();
        }
      }
      return;
    }

    // El alumno terminó de hablar: se le aparta su lugar en la transcripción
    // aunque el texto tarde en llegar.
    if (type === "input_audio_buffer.committed" || type === "input_audio_buffer.speech_stopped") {
      const id = String(evt.item_id ?? "");
      if (id && !this.cola.some((e) => e.itemId === id)) {
        this.cola.push({ itemId: id, turn: null, desde: Date.now() });
        this.programarVaciado();
      }
      return;
    }

    // Lo que dijo el alumno, ya transcrito.
    if (type === "conversation.item.input_audio_transcription.completed") {
      const text = String(evt.transcript ?? "").trim();
      const id = String(evt.item_id ?? "");
      const turn: RtariTurn | null = text ? { role: "candidate", text, at: this.elapsed() } : null;
      const hueco = this.cola.find((e) => e.itemId === id && e.turn === null);
      if (hueco) {
        if (turn) hueco.turn = turn;
        else this.cola.splice(this.cola.indexOf(hueco), 1);
      } else if (turn) {
        this.cola.push({ itemId: id, turn, desde: Date.now() });
      }
      this.vaciarCola();
      return;
    }

    if (type === "error") {
      // Si la respuesta murió a medias, soltar la bandera: si no, el sinodal
      // se quedaría mudo el resto de la entrevista esperando un `response.done`
      // que ya no va a llegar.
      this.respuestaEnCurso = false;
      this.repeticionPendiente = false;
      const err = (evt.error ?? {}) as { message?: string };
      this.cb.onError?.(
        new RtariError("openai", err.message ?? "El sinodal reportó un error de sesión."),
      );
    }
  }

  /**
   * Suma el consumo que la API reporta al cerrar cada respuesta.
   *
   * Es la única forma de saber lo que costó de verdad una entrevista: el audio
   * no pasa por nuestro servidor, así que sin estos eventos sólo tendríamos la
   * duración en el reloj. Se lee a la defensiva porque el desglose por tipo de
   * token es opcional en la respuesta.
   */
  private acumulaUso(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const u = raw as {
      input_tokens?: number;
      output_tokens?: number;
      input_token_details?: {
        audio_tokens?: number;
        text_tokens?: number;
        cached_tokens?: number;
        cached_tokens_details?: { audio_tokens?: number; text_tokens?: number };
      };
      output_token_details?: { audio_tokens?: number; text_tokens?: number };
    };

    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
    const inDet = u.input_token_details ?? {};
    const outDet = u.output_token_details ?? {};

    const cacheAudio = num(inDet.cached_tokens_details?.audio_tokens);
    const cacheText = num(inDet.cached_tokens_details?.text_tokens);
    // Sin desglose de la caché, se reparte todo a audio: es la tarifa más
    // cara de las dos y preferimos sobrestimar el costo, no esconderlo.
    const cacheTotal = num(inDet.cached_tokens);
    const cachedAudio = cacheAudio || (cacheText ? 0 : cacheTotal);
    const cachedText = cacheText;

    // Los `*_token_details` ya incluyen lo servido por caché, así que se resta
    // para no cobrar dos veces el mismo token.
    const audioIn = Math.max(0, num(inDet.audio_tokens) - cachedAudio);
    const textIn = Math.max(0, num(inDet.text_tokens) - cachedText);

    this.usage = {
      audioIn: this.usage.audioIn + audioIn,
      audioCached: this.usage.audioCached + cachedAudio,
      audioOut: this.usage.audioOut + num(outDet.audio_tokens),
      textIn: this.usage.textIn + textIn,
      textCached: this.usage.textCached + cachedText,
      textOut: this.usage.textOut + num(outDet.text_tokens),
    };
  }

  /* ── Grabación ── */

  /**
   * Mezcla el micrófono y la voz del sinodal en una sola pista y la graba.
   *
   * Es para auditoría: la administradora necesita poder escuchar la entrevista
   * completa, no sólo leer la transcripción. Si el navegador no soporta
   * `MediaRecorder`, la entrevista sigue igual y simplemente no hay audio.
   */
  private startRecording(mic: MediaStream, remoto: MediaStream) {
    if (this.recorder || typeof MediaRecorder === "undefined") return;
    try {
      const Ctx: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.recCtx = ctx;
      // Safari (iOS) crea el contexto suspendido fuera de un gesto: sin esto
      // la grabación de auditoría sale en silencio.
      void ctx.resume().catch(() => {});
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(mic).connect(dest);
      ctx.createMediaStreamSource(remoto).connect(dest);

      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      const rec = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
      this.recChunks = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.recChunks.push(e.data);
      };
      this.recDone = new Promise<Blob | null>((resolve) => {
        rec.onstop = () => {
          const blob =
            this.recChunks.length > 0
              ? new Blob(this.recChunks, { type: rec.mimeType || "audio/webm" })
              : null;
          resolve(blob);
        };
      });
      rec.start(2000);
      this.recorder = rec;
    } catch {
      /* sin grabación: la entrevista funciona igual */
    }
  }

  /** Pista limpia del alumno: es la que oye quien califica. */
  private grabarAlumno(mic: MediaStream) {
    if (this.recAlumno || typeof MediaRecorder === "undefined") return;
    try {
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      const rec = new MediaRecorder(mic, {
        ...(mime ? { mimeType: mime } : {}),
        audioBitsPerSecond: 48_000,
      });
      const trozos: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) trozos.push(e.data);
      };
      this.recAlumnoDone = new Promise((resolve) => {
        rec.onstop = () =>
          resolve(trozos.length ? new Blob(trozos, { type: rec.mimeType || "audio/webm" }) : null);
      });
      rec.start(2000);
      this.recAlumno = rec;
    } catch {
      this.recAlumno = null;
    }
  }

  private stopRecorder() {
    const alumno = this.recAlumno;
    this.recAlumno = null;
    try {
      if (alumno && alumno.state !== "inactive") alumno.stop();
    } catch {
      /* ya estaba detenido */
    }
    const rec = this.recorder;
    this.recorder = null;
    try {
      if (rec && rec.state !== "inactive") rec.stop();
    } catch {
      /* ya estaba detenido */
    }
    // El contexto se cierra hasta que el grabador entregó su último trozo:
    // cerrarlo antes corta el final de la entrevista.
    const ctx = this.recCtx;
    this.recCtx = null;
    void (this.recDone ?? Promise.resolve()).finally(() => {
      void ctx?.close().catch(() => {});
    });
  }

  /** Audio de la entrevista, una vez colgada. `null` si no se pudo grabar. */
  async takeRecording(): Promise<Blob | null> {
    if (!this.recDone) return null;
    const blob = await Promise.race([
      this.recDone,
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ]);
    this.recDone = null;
    return blob;
  }

  /** Sólo la voz del alumno, una vez colgada. */
  async takeCandidateRecording(): Promise<Blob | null> {
    if (!this.recAlumnoDone) return null;
    const blob = await Promise.race([
      this.recAlumnoDone,
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ]);
    this.recAlumnoDone = null;
    return blob;
  }

  /* ── Indicador de nivel de micrófono ── */

  private watchLevel(stream: MediaStream) {
    if (!this.levelListener) return;
    try {
      const Ctx: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.audioCtx = ctx;
      void ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const x = ((buf[i] ?? 128) - 128) / 128;
          sum += x * x;
        }
        // RMS escalado: con voz normal el indicador llega cerca del tope.
        this.levelListener?.(Math.min(1, Math.sqrt(sum / buf.length) * 4));
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch {
      /* sin medidor: la entrevista funciona igual */
    }
  }
}

/** ¿El navegador puede sostener la entrevista por voz? */
export function soportaEntrevista(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof RTCPeerConnection !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}
