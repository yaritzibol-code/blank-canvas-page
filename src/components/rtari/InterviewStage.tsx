/**
 * La entrevista en vivo.
 *
 * Aquí sólo hay conversación: el alumno habla y el sinodal responde por voz.
 * La pantalla existe para que sepa dónde está parado —qué pregunta va, cuánto
 * lleva, si su micrófono está entrando— y para que pueda salir cuando quiera.
 * Nada de esto corrige ni ayuda: la retroalimentación llega hasta el debrief,
 * como en el examen real.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Microphone, MicrophoneSlash } from "@phosphor-icons/react";
import { MotionLayer } from "@/components/mp/motion/MotionLayer";
import { Icon } from "@/components/ui/fp-icon";
import {
  RtariRealtimeSession,
  type RtariCierre,
  type RtariError,
  type RtariEstado,
  type RtariTurn,
} from "@/lib/rtari-realtime";
import { settleSession } from "@/lib/rtari-client";
import { RTARI_MAX_MINUTOS, type RtariNivel, type RtariVoice } from "@/modules/rtari/config";
import type { RtariQuestion } from "@/modules/rtari/questions";
import { Aproximacion } from "./vox/Aproximacion";
import { contacto, type Turno } from "./vox/contacto";
import "./vox/vox.css";

/** Palabras vacías que no ayudan a reconocer de qué pregunta se trata. */
const STOP = new Set([
  "the",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "for",
  "and",
  "or",
  "is",
  "are",
  "was",
  "were",
  "do",
  "did",
  "does",
  "you",
  "your",
  "me",
  "my",
  "i",
  "it",
  "that",
  "this",
  "what",
  "how",
  "tell",
  "about",
  "have",
  "has",
  "would",
  "can",
  "be",
  "as",
  "at",
  "with",
  "when",
  "where",
]);

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/**
 * ¿A qué pregunta del guion corresponde lo que acaba de decir el sinodal?
 *
 * Se compara por palabras clave: el sinodal tiene instrucción de usar la
 * redacción del guion, así que con la mitad de coincidencia basta. Si no
 * alcanza, devuelve -1 y la pantalla simplemente no marca nada.
 */
function matchQuestion(texto: string, questions: RtariQuestion[]): number {
  const dichas = new Set(keywords(texto));
  let mejor = -1;
  let mejorScore = 0;
  questions.forEach((q, i) => {
    const claves = keywords(q.en);
    if (claves.length === 0) return;
    const hits = claves.filter((k) => dichas.has(k)).length;
    const score = hits / claves.length;
    if (score > mejorScore) {
      mejorScore = score;
      mejor = i;
    }
  });
  return mejorScore >= 0.5 ? mejor : -1;
}

function reloj(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export interface InterviewResult {
  turns: RtariTurn[];
  durationSec: number;
  /** Audio mezclado de la entrevista, para la auditoría. `null` si no se grabó. */
  audio: Blob | null;
  /** Sólo el micrófono del alumno: es lo que oye quien califica. */
  audioAlumno: Blob | null;
  /** Turnos descartados por ser eco del sinodal o texto inventado por ruido. */
  ecos: number;
  /** Duración y consumo reportado, para liquidar los minutos reservados. */
  cierre: RtariCierre;
  /**
   * La entrevista se colgó sola: se acabó el tiempo reservado o se cayó la
   * conexión. Ausente si el alumno la terminó con el botón.
   */
  motivo?: "tiempo" | "conexion";
}

export function InterviewStage({
  questions,
  voice,
  nivel,
  onFinish,
  onError,
  onCancel,
}: {
  questions: RtariQuestion[];
  voice: RtariVoice;
  nivel: RtariNivel;
  onFinish: (r: InterviewResult) => void;
  onError: (err: RtariError) => void;
  onCancel: () => void;
}) {
  const [estado, setEstado] = useState<RtariEstado>("conectando");
  const [turns, setTurns] = useState<RtariTurn[]>([]);
  const [parcial, setParcial] = useState("");
  const [hablando, setHablando] = useState(false);
  const [alumno, setAlumno] = useState<"escuchando" | "procesando" | null>(null);
  const [muted, setMuted] = useState(false);
  const [nivelMic, setNivelMic] = useState(0);
  const [transcurrido, setTranscurrido] = useState(0);
  const [actual, setActual] = useState(-1);
  const [cerrando, setCerrando] = useState(false);

  const sesionRef = useRef<RtariRealtimeSession | null>(null);
  const finishingRef = useRef(false);
  const turnsRef = useRef<RtariTurn[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Las props llegan del padre y no cambian durante la entrevista; se guardan
  // en refs para que el efecto de arranque corra UNA sola vez.
  const cfg = useRef({ questions, voice, nivel, onFinish, onError, onCancel });
  cfg.current = { questions, voice, nivel, onFinish, onError, onCancel };

  useEffect(() => {
    // Una sesión ya descartada (un montaje anterior, que se sigue cerrando en
    // segundo plano) no escribe en la pantalla: su "terminada" tardía se
    // confundía con la de la sesión vigente.
    const vigente = () => sesionRef.current === sesion;
    const sesion: RtariRealtimeSession = new RtariRealtimeSession({
      onEstado: (e) => {
        if (vigente()) setEstado(e);
      },
      onSpeaking: (v) => {
        if (vigente()) setHablando(v);
      },
      onAlumno: (f) => {
        if (vigente()) setAlumno(f);
      },
      onExaminerPartial: (t) => {
        if (vigente()) setParcial(t);
      },
      onError: (err) => {
        if (!vigente()) return;
        // Una caída a media entrevista no la tira: el efecto de abajo la cierra
        // como el botón y se evalúa lo que alcanzó a contestar. Antes se volvía
        // a la preparación y se perdía la transcripción ya pagada.
        if (!err.fatal && err.code === "red" && sesion.motivoCierre === "conexion") return;
        cfg.current.onError(err);
      },
      onTurn: (t) => {
        if (!vigente()) return;
        turnsRef.current = [...turnsRef.current, t];
        setTurns(turnsRef.current);
        if (t.role === "examiner") {
          const idx = matchQuestion(t.text, cfg.current.questions);
          if (idx !== -1) setActual(idx);
        }
      },
    });
    sesion.onLevel((n) => {
      if (vigente()) setNivelMic(n);
    });
    sesionRef.current = sesion;

    void sesion
      .start({
        questionIds: cfg.current.questions.map((q) => q.id),
        voice: cfg.current.voice,
        nivel: cfg.current.nivel,
      })
      .catch(() => {
        // `onError` ya avisó al padre; aquí sólo evitamos el rechazo suelto.
      });

    return () => {
      // Red de seguridad: si se sale sin pasar por el botón de terminar
      // —cancelando o por un error— aquí se liquidan los minutos reservados.
      // `tomarCierre` devuelve null cuando la pantalla ya se encargó, así que
      // el consumo nunca se bitacoriza dos veces.
      const cierre = sesion.tomarCierre();
      sesion.stop();
      if (sesionRef.current === sesion) sesionRef.current = null;
      if (cierre) void settleSession(cierre);
    };
  }, []);

  // Cronómetro de la entrevista.
  useEffect(() => {
    if (estado !== "en_curso") return;
    const t = setInterval(() => setTranscurrido(sesionRef.current?.elapsed() ?? 0), 500);
    return () => clearInterval(t);
  }, [estado]);

  // La transcripción sigue creciendo: la vista se queda abajo.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, parcial]);

  const terminar = useCallback(() => {
    const sesion = sesionRef.current;
    if (!sesion || finishingRef.current) return;
    finishingRef.current = true;
    setCerrando(true);
    const motivo = sesion.motivoCierre ?? undefined;
    // El cierre se toma ANTES de colgar: `finish()` detiene el cronómetro.
    // Tomarlo aquí también le quita el turno a la limpieza al desmontar: la
    // liquidación la hace la pantalla, que sí puede usar el saldo devuelto.
    const cierre = sesion.tomarCierre() ?? sesion.cierre();
    sesion.finish();
    // La grabación se cierra en cuanto se cuelga; se espera a que el navegador
    // entregue el último trozo antes de mandar el resultado.
    void Promise.all([sesion.takeRecording(), sesion.takeCandidateRecording()]).then(
      ([audio, audioAlumno]) => {
        cfg.current.onFinish({
          turns: turnsRef.current,
          durationSec: cierre.durationSec,
          cierre,
          audio,
          audioAlumno,
          ecos: sesion.ecosDescartados(),
          ...(motivo ? { motivo } : {}),
        });
      },
    );
  }, []);

  // La sesión se colgó sola (tope de minutos, caída de red o la pestaña se
  // ocultó): se cierra igual que con el botón. Sin esto, al llegar al tope la
  // pantalla seguía diciendo "Tu turno" con el sinodal ya colgado.
  useEffect(() => {
    if (estado !== "terminada" || finishingRef.current) return;
    const sesion = sesionRef.current;
    if (!sesion || sesion.getEstado() !== "terminada") return;
    if (sesion.elapsed() > 0) terminar();
    else cfg.current.onCancel();
  }, [estado, terminar]);

  const sinSubtitulos = nivel === "exigente";
  const ahora = Math.max(
    0,
    Math.min(questions.length, actual + (turns.at(-1)?.role === "candidate" ? 1 : 0)),
  );
  const [respuestas, setRespuestas] = useState(0);
  if (ahora > respuestas) setRespuestas(ahora);
  const conectando = estado === "conectando";
  const colgada = cerrando || estado === "terminando" || estado === "terminada";
  // El tope real es el que el servidor reservó con el saldo del alumno, que
  // puede ser menor que el máximo del módulo si le quedan pocos minutos.
  const topeMin = sesionRef.current?.maxMinutos || RTARI_MAX_MINUTOS;
  const restanteMin = Math.max(0, topeMin - Math.floor(transcurrido / 60000));

  const turno: Turno = conectando
    ? "conectando"
    : colgada
      ? "cerrando"
      : hablando
        ? "sinodal"
        : alumno === "escuchando"
          ? "alumno"
          : alumno === "procesando"
            ? "procesando"
            : "espera";
  return (
    <div className="ri-escena">
      <section className="ri-radio" data-turno={turno} aria-label="Entrevista en curso">
        <div className="ri-cielo" aria-hidden="true">
          <Aproximacion
            item={0}
            total={1}
            seccion={0}
            abierta={false}
            vista="torre"
            aviones={questions.length}
            lado={0.6}
          />
          <MotionLayer
            fija
            nitida
            scene={contacto}
            params={{ turno, nivel: muted ? 0 : nivelMic }}
          />
        </div>
        <div className="ri-estado">
          <p role="status">
            <strong>{ESTADO[turno].titulo}</strong>
            <span>{ESTADO[turno].texto}</span>
          </p>
          <time>{reloj(transcurrido)}</time>
        </div>

        <div ref={scrollRef} className="ri-bitacora">
          {turns.length === 0 && !parcial && (
            <p className="ri-vacio">
              {conectando
                ? "Dale permiso al micrófono y espera unos segundos."
                : "El sinodal está por saludarte. Responde en voz alta, en inglés."}
            </p>
          )}
          {turns.map((t, i) => (
            <div key={i} className="ri-turno" data-rol={t.role}>
              <b>{t.role === "examiner" ? "Sinodal" : "Tú"}</b>
              <p>
                {t.role === "examiner" && sinSubtitulos ? "Sólo audio, como en un examen." : t.text}
              </p>
            </div>
          ))}
          {parcial && !sinSubtitulos && (
            <div className="ri-turno is-parcial" data-rol="examiner">
              <b>Sinodal</b>
              <p>{parcial}</p>
            </div>
          )}
        </div>

        <div className="ri-controles">
          <span className="ri-mic" data-mudo={muted} aria-hidden="true">
            {muted ? <MicrophoneSlash size={20} /> : <Microphone size={20} weight="fill" />}
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} className={!muted && nivelMic * 12 > i ? "is-on" : undefined} />
            ))}
          </span>
          <button
            type="button"
            className="ri-boton"
            onClick={() => sesionRef.current?.repetir()}
            disabled={estado !== "en_curso"}
          >
            <Icon n="refresh" size={16} /> Repetir pregunta
          </button>
          <button
            type="button"
            className="ri-boton"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              sesionRef.current?.setMuted(next);
            }}
            disabled={estado !== "en_curso"}
          >
            {muted ? "Reactivar micrófono" : "Silenciar"}
          </button>
          <button
            type="button"
            className="ri-boton is-oro"
            onClick={conectando ? onCancel : terminar}
            disabled={colgada}
          >
            {conectando ? "Cancelar" : "Terminar y evaluar"}
          </button>
        </div>
      </section>

      <aside className="ri-guion">
        <h2>
          {respuestas} de {questions.length} contestadas
        </h2>
        <ol>
          {questions.slice(0, actual + 1).map((q, i) => (
            <li
              key={q.id}
              data-estado={i === actual ? "actual" : "pasada"}
              aria-current={i === actual ? "step" : undefined}
            >
              <b>{i + 1}</b>
              <span>{sinSubtitulos && i === actual ? "Sólo audio, como en un examen" : q.en}</span>
            </li>
          ))}
        </ol>
        {actual + 1 < questions.length && (
          <div className="ri-faltan">
            <span>{actual < 0 ? "Las oirás del sinodal" : "Faltan"}</span>
            {questions.slice(actual + 1).map((q, i) => (
              <b key={q.id}>{actual + 2 + i}</b>
            ))}
          </div>
        )}
        <p>
          La sesión se corta sola a los {topeMin} min
          {estado === "en_curso" && restanteMin < topeMin
            ? ` (te quedan ~${restanteMin}).`
            : "."}{" "}
          Sólo se te cobran los minutos que uses. El sinodal no te corrige durante la entrevista: la
          retroalimentación llega al final.
        </p>
      </aside>
    </div>
  );
}

const ESTADO: Record<Turno, { titulo: string; texto: string }> = {
  conectando: { titulo: "Conectando", texto: "Llamando al sinodal." },
  sinodal: { titulo: "Habla el sinodal", texto: "Si necesitas, habla para interrumpirlo." },
  alumno: { titulo: "Te escucho", texto: "Sigue, en inglés." },
  procesando: { titulo: "Un momento", texto: "Procesando tu respuesta." },
  espera: { titulo: "Tu turno", texto: "Habla en inglés, tómate tu tiempo." },
  cerrando: { titulo: "Cerrando la entrevista", texto: "Guardando lo que contestaste." },
};
