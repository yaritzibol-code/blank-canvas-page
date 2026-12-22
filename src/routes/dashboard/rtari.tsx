/**
 * Módulo INGLÉS (antes RTARI). Dos secciones en la misma ruta:
 *  - INTERVIEW: la entrevista personal por voz (RTARI), sin cambios.
 *  - EXERCISES: cinco ejercicios con Practice y Exam (ver
 *    `components/ingles/EnglishExercises.tsx`).
 * La ruta conserva `/dashboard/rtari` porque Stripe regresa aquí tras comprar
 * minutos (`?compra=`) y otros módulos ya enlazan a ella.
 *
 * Entrevista RTARI:
 *
 * Tres pantallas en una ruta: la preparación (con qué sinodal y qué guion),
 * la entrevista por voz y el debrief con la escala OACI. Abajo vive siempre el
 * banco de práctica y el historial, que se pueden estudiar sin gastar minutos
 * de voz.
 *
 * Aviso permanente (ver `COMPLIANCE.md`): esto es práctica independiente. Ni
 * el banco ni la calificación provienen de ninguna autoridad, y FlightPath no
 * está afiliada a la AFAC.
 */
import { createFileRoute, useBlocker, useNavigate } from "@tanstack/react-router";
import { Microphone } from "@phosphor-icons/react";
import { LaunchButton } from "@/components/flightdeck/FlightDeck";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { ModuleHeader } from "@/components/shared/ModuleHeader";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { PlanLockNote } from "@/components/shared/PlanLockNote";
import { InterviewStage, type InterviewResult } from "@/components/rtari/InterviewStage";
import { ExamenStage, type ResultadoExamen } from "@/components/rtari/ExamenStage";
import { EnglishExercises } from "@/components/ingles/EnglishExercises";
import { DebriefPanel } from "@/components/rtari/DebriefPanel";
import "@/components/rtari/rtari.css";
import { SaldoPanel } from "@/components/rtari/SaldoPanel";
import {
  esExamenRtari,
  getRtariSessions,
  isPaid,
  logActivity,
  rtariStats,
  saveRtariSession,
  setRtariDebrief,
  useSessionUser,
  useStore,
  type RtariSessionRecord,
} from "@/lib/store";
import { createCheckoutSession } from "@/lib/payments.functions";
import { rewardRtari } from "@/lib/fp/practice-client";
import { getStripe, getStripeEnvironment, isPaymentsConfigured } from "@/lib/stripe";
import {
  fetchSaldo,
  fetchSaldoCompra,
  requestDebrief,
  settleSessionDetallado,
  type RtariSaldoInfo,
} from "@/lib/rtari-client";
import { actualizarNivelGrabacion, registrarGrabacion } from "@/lib/rtari-grabaciones";
import { evaluarExamen, iniciarExamen, type FalloExamen } from "@/lib/rtari-examen-cliente";
import { soportaGrabacion } from "@/lib/rtari-examen-grabador";
import { pausarLiveData } from "@/hooks/use-live-data";
import { soportaEntrevista, type RtariError } from "@/lib/rtari-realtime";
import {
  RTARI_MAX_MINUTOS,
  RTARI_MINUTOS_INCLUIDOS_PRO,
  RTARI_NIVEL_DEFS,
  RTARI_PRESETS_PREGUNTAS,
  RTARI_VOICE_DEFS,
  type RtariModo,
  type RtariNivel,
  type RtariPaqueteDef,
  type RtariVoice,
} from "@/modules/rtari/config";
import { ICAO_NIVEL_OPERACIONAL, icaoLevel } from "@/modules/rtari/icao";
import { evaluarMuestra } from "@/modules/rtari/calidad";
import { nivelGlobalDe, rubricaAnterior, type RtariDebrief } from "@/modules/rtari/debrief";
import {
  bloqueDe,
  EXAMEN_RESERVA_SEG,
  EXAMEN_SECCIONES,
  EXAMEN_TOTAL,
  type ExamenPublico,
} from "@/modules/rtari/examen-formato";
import {
  RTARI_BLOQUES,
  RTARI_TOTAL,
  pickQuestions,
  type RtariBloque,
  type RtariQuestion,
} from "@/modules/rtari/questions";

export const Route = createFileRoute("/dashboard/rtari")({
  // `compra` es el id de la sesión de checkout con la que Stripe nos devuelve
  // tras pagar un paquete de minutos.
  // `seccion` elige INTERVIEW (por defecto) o EXERCISES.
  validateSearch: (
    search: Record<string, unknown>,
  ): { compra?: string; seccion?: "interview" | "exercises" } => ({
    compra: typeof search.compra === "string" ? search.compra : undefined,
    seccion:
      search.seccion === "exercises" || search.seccion === "interview" ? search.seccion : undefined,
  }),
  component: InglesPage,
});

/** Contenedor del módulo INGLÉS: selector INTERVIEW / EXERCISES. */
function InglesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const seccion = search.compra ? "interview" : (search.seccion ?? "interview");
  const go = (s: "interview" | "exercises") =>
    void navigate({ to: "/dashboard/rtari", search: s === "interview" ? {} : { seccion: s } });
  return (
    <>
      {!busy && (
        <nav className="en-switch" aria-label="Secciones de Inglés">
          <button
            type="button"
            aria-pressed={seccion === "interview"}
            onClick={() => go("interview")}
          >
            <strong>RTARI</strong>
            <small>Examen y entrevista por voz</small>
          </button>
          <button
            type="button"
            aria-pressed={seccion === "exercises"}
            onClick={() => go("exercises")}
          >
            <strong>Exercises</strong>
            <small>ATC Listening · Grammar · Vocabulary</small>
          </button>
        </nav>
      )}
      {seccion === "exercises" ? (
        <EnglishExercises onBusyChange={setBusy} />
      ) : (
        <RtariPage onBusyChange={setBusy} />
      )}
    </>
  );
}

const NAVY = "#081A35";
const CORAL = "#7A5C1E";
const CREAM = "#F5F5F7";
const HAZE = "#4A5872";
const ROSE = "#C7A052";
const SALMON = "#EEE1C5";
const SERIF = "'Instrument Serif', serif";
const MONO = "'JetBrains Mono', monospace";

type Fase = "setup" | "entrevista" | "examen" | "evaluando" | "debrief";

const EXAMENES_SIN_REPETIR = 4;
const CLIPS_PERDIDOS_MAX = 5;

const AVISO_EXAMEN: Record<FalloExamen, string> = {
  sin_sesion: "Tu sesión expiró. Vuelve a entrar para hacer el examen.",
  requiere_pro: "El examen de práctica es parte de FlightPath Pro.",
  sin_minutos: `El examen necesita ${Math.ceil(EXAMEN_RESERVA_SEG / 60)} minutos disponibles. Sólo se descuentan los que hables.`,
  sin_banco:
    "El examen no está disponible por ahora. Mientras tanto puedes practicar la entrevista.",
  limite: "Alcanzaste tu límite de evaluaciones por hoy. Tus respuestas quedaron guardadas.",
  red: "No hay conexión. Revisa tu internet y vuelve a intentarlo.",
  servidor: "No pude completar la solicitud. Vuelve a intentarlo en un momento.",
};

/* ── Piezas de UI ── */

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: "var(--fd-panel, white)",
        border: `1px solid ${NAVY}14`,
        borderRadius: "var(--fd-radius, 22px)",
        padding: "22px 24px",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontFamily: MONO,
        fontSize: "0.6rem",
        letterSpacing: "0.22em",
        textTransform: "uppercase",
        fontWeight: 700,
        color: "var(--fd-muted, #081A3566)",
        marginBottom: 10,
      }}
    >
      {children}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card style={{ padding: "18px 20px" }}>
      <div
        style={{
          fontFamily: MONO,
          fontSize: "0.58rem",
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          fontWeight: 700,
          color: "var(--fd-muted, #081A3580)",
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "2.4rem",
          lineHeight: 1.1,
          color: "var(--fd-text, #081A35)",
        }}
      >
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: "0.76rem", color: "var(--fd-muted, #4A5872)", marginTop: 2 }}>
          {sub}
        </div>
      )}
    </Card>
  );
}

/** Grupo de opciones tipo "pastilla". */
function Opciones<T extends string | number>({
  titulo,
  valor,
  opciones,
  onChange,
}: {
  titulo: string;
  valor: T;
  opciones: Array<{ key: T; label: string; sub?: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <Eyebrow>{titulo}</Eyebrow>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {opciones.map((o) => {
          const activo = o.key === valor;
          return (
            <button
              key={String(o.key)}
              onClick={() => onChange(o.key)}
              style={{
                textAlign: "left",
                padding: o.sub ? "10px 14px" : "8px 16px",
                borderRadius: "var(--fd-radius, 12px)",
                border: `1px solid ${activo ? "transparent" : `${NAVY}18`}`,
                background: activo ? NAVY : "transparent",
                color: activo ? "white" : "var(--fd-text, #081A35)",
                cursor: "pointer",
                fontFamily: "inherit",
                minWidth: o.sub ? 190 : 0,
              }}
            >
              <div style={{ fontSize: "0.85rem", fontWeight: 700 }}>{o.label}</div>
              {o.sub && (
                <div
                  style={{
                    fontSize: "0.72rem",
                    marginTop: 2,
                    lineHeight: 1.35,
                    color: activo ? "rgba(255,255,255,0.7)" : "var(--fd-muted, #4A5872)",
                  }}
                >
                  {o.sub}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function HistorialRow({
  s,
  calificando,
  bloqueado,
  onVer,
  onCalificar,
}: {
  s: RtariSessionRecord;
  calificando: boolean;
  bloqueado: boolean;
  onVer: () => void;
  onCalificar: () => void;
}) {
  const anterior = rubricaAnterior(s.debrief);
  const def = s.nivelGlobal && !anterior ? icaoLevel(s.nivelGlobal) : null;
  const examen = esExamenRtari(s);
  const fecha = new Date(s.date).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const dur = `${Math.floor(s.durationSec / 60)}:${String(s.durationSec % 60).padStart(2, "0")}`;
  const estado = !s.debrief
    ? "Sin calificar"
    : s.debrief.noEvaluable
      ? "No evaluable"
      : anterior
        ? "Rúbrica anterior"
        : def
          ? `Nivel ${s.nivelGlobal} · ${def.nombre}`
          : "Sin nivel global";
  const calificable = !!s.serverSessionId && (!s.debrief || anterior);

  return (
    <div className="rt-fila">
      <button type="button" className="rt-fila-ver" onClick={onVer} disabled={!s.debrief}>
        <span
          className="rt-fila-nivel"
          data-pasa={def ? s.nivelGlobal! >= ICAO_NIVEL_OPERACIONAL : undefined}
        >
          {def ? s.nivelGlobal : "—"}
        </span>
        <span className="rt-fila-texto">
          <strong>
            {examen ? "Examen" : "Entrevista"} · {estado}
          </strong>
          <small>
            {fecha} · {dur} hablados ·{" "}
            {examen
              ? `${s.questionIds.length} ítems`
              : `${s.questionIds.length} preguntas · sinodal ${s.nivel === "exigente" ? "exigente" : "estándar"}`}
          </small>
        </span>
      </button>
      {calificable && (
        <button
          type="button"
          className="rt-fila-accion"
          onClick={onCalificar}
          disabled={calificando || bloqueado}
        >
          {calificando ? "Calificando" : s.debrief ? "Recalificar" : "Calificar"}
        </button>
      )}
      {s.debrief && (
        <span className="rt-fila-flecha" aria-hidden="true">
          <Icon n="chevR" size={16} />
        </span>
      )}
    </div>
  );
}

function ModoSwitch({ modo, onChange }: { modo: RtariModo; onChange: (m: RtariModo) => void }) {
  return (
    <div className="rt-modos" role="radiogroup" aria-label="Qué quieres practicar">
      {(
        [
          ["examen", "Examen de práctica", "20 ítems, 3 secciones, sin sinodal en vivo"],
          ["entrevista", "Entrevista", "Conversación con un sinodal por voz"],
        ] as const
      ).map(([id, nombre, sub]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={modo === id}
          onClick={() => onChange(id)}
        >
          <strong>{nombre}</strong>
          <small>{sub}</small>
        </button>
      ))}
    </div>
  );
}

/* ── Página ── */

function RtariPage({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const user = useSessionUser();
  const navigate = useNavigate();
  const pro = isPaid(user);
  const [modo, setModo] = useState<RtariModo>("examen");
  const soportado = useMemo(
    () => (modo === "examen" ? soportaGrabacion() : soportaEntrevista()),
    [modo],
  );

  const sesiones = useStore(() => (user ? getRtariSessions(user.id) : []));
  const stats = useStore(() =>
    user
      ? rtariStats(user.id)
      : {
          sesiones: 0,
          examenes: 0,
          minutos: 0,
          mejorNivel: null,
          ultimoNivel: null,
          preguntasVistas: 0,
        },
  );
  const [fase, setFase] = useState<Fase>("setup");

  // Mientras la entrevista corre (o se evalúa) se congela el refresco de la
  // nube: cada relectura re-renderizaba la pantalla y parecía recarga sola.
  useEffect(() => {
    if (fase !== "entrevista" && fase !== "examen" && fase !== "evaluando") return;
    return pausarLiveData();
  }, [fase]);
  // Durante la entrevista se oculta el selector de secciones (no se puede salir a medias).
  useEffect(() => {
    onBusyChange?.(fase === "entrevista" || fase === "examen" || fase === "evaluando");
    return () => onBusyChange?.(false);
  }, [fase, onBusyChange]);
  // Salir de la ruta a media entrevista la cuelga y tira la transcripción. Los
  // atajos de la cabina (Esc = hub, Q/E = otra sección) lo hacían con una sola
  // tecla suelta; aquí se apagan mientras se habla, y cualquier otra salida
  // (pestañas, hub, cerrar la pestaña) pide confirmación.
  useEffect(() => {
    if (fase !== "entrevista" && fase !== "examen") return;
    const guard = (event: KeyboardEvent) => {
      const k = event.key.toLowerCase();
      if (k === "escape" || k === "q" || k === "e") event.preventDefault();
    };
    window.addEventListener("keydown", guard, true);
    return () => window.removeEventListener("keydown", guard, true);
  }, [fase]);
  const enVivo = fase === "entrevista" || fase === "examen";
  useBlocker({
    shouldBlockFn: () =>
      enVivo &&
      !window.confirm(
        fase === "examen"
          ? "Tu examen sigue en curso. Si sales ahora no se califica. ¿Salir de todos modos?"
          : "Tu entrevista sigue en curso. Si sales ahora se cuelga y no se evalúa. ¿Salir de todos modos?",
      ),
    enableBeforeUnload: () => enVivo,
    disabled: !enVivo,
  });
  useEffect(() => {
    if (fase === "examen" || fase === "debrief") window.scrollTo({ top: 0 });
  }, [fase]);
  const [numPreguntas, setNumPreguntas] = useState<number>(RTARI_PRESETS_PREGUNTAS[1]);
  const [bloque, setBloque] = useState<RtariBloque | "todos">("todos");
  const [voice, setVoice] = useState<RtariVoice>("marin");
  const [nivel, setNivel] = useState<RtariNivel>("estandar");

  const [guion, setGuion] = useState<RtariQuestion[]>([]);
  const [examen, setExamen] = useState<{ sessionId: string; examen: ExamenPublico } | null>(null);
  const [iniciando, setIniciando] = useState(false);
  const [calificando, setCalificando] = useState<string | null>(null);
  const [resultado, setResultado] = useState<RtariSessionRecord | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);

  const [saldo, setSaldo] = useState<RtariSaldoInfo | null>(null);
  const [saldoCargando, setSaldoCargando] = useState(true);
  const [sinMinutos, setSinMinutos] = useState(false);
  const [comprando, setComprando] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);

  const recargarSaldo = useCallback(async () => {
    const s = await fetchSaldo();
    setSaldo(s);
    setSaldoCargando(false);
    return s;
  }, []);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    void recargarSaldo();
  }, [userId, recargarSaldo]);

  // Vuelta del checkout de un paquete: el webhook acredita en un par de
  // segundos, así que se relee el saldo hasta verlo crecer.
  //
  // Se pregunta por ESA compra (el webhook la registra con el id del checkout).
  // Antes se comparaba contra el saldo previo, que al aterrizar aún no se había
  // cargado (cero): a quien ya tenía minutos comprados se le decía "listo" al
  // primer intento aunque el webhook no hubiera acreditado nada.
  const { compra } = Route.useSearch();
  useEffect(() => {
    if (!compra || !userId) return;

    let cancelado = false;
    let base: number | null = null;
    (async () => {
      for (let i = 0; i < 10 && !cancelado; i++) {
        const { saldo: s, compraAcreditada } = await fetchSaldoCompra(compra);
        if (cancelado) return;
        if (s) {
          setSaldo(s);
          setSaldoCargando(false);
        }
        // Si el servidor no supo decir (`undefined`), se cae a ver crecer el
        // saldo, pero contra el primero que se leyó aquí, no contra cero.
        if (base === null && s && compraAcreditada === undefined) base = s.comprados;
        const listo =
          compraAcreditada === true ||
          (compraAcreditada === undefined && s !== null && base !== null && s.comprados > base);
        if (listo) {
          setSinMinutos(false);
          setAviso(
            s
              ? `Listo, ya se acreditaron tus minutos. Tienes ${Math.floor(s.comprados / 60)} minutos comprados.`
              : "Listo, ya se acreditaron tus minutos.",
          );
          // Sin el `?compra=` en la URL, recargar no vuelve a anunciar la compra.
          void navigate({ to: "/dashboard/rtari", search: {}, replace: true });
          return;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (!cancelado) {
        setAviso(
          "Tu pago se está procesando. Tus minutos aparecerán aquí en cuanto Stripe lo confirme.",
        );
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [compra, userId, navigate]);

  const comenzarExamen = async () => {
    if (!user || iniciando) return;
    setIniciando(true);
    const evitar = [
      ...new Set(
        sesiones
          .filter(esExamenRtari)
          .slice(0, EXAMENES_SIN_REPETIR)
          .flatMap((s) => s.questionIds.map(bloqueDe)),
      ),
    ];
    const r = await iniciarExamen(evitar);
    setIniciando(false);
    if (r.ok) {
      setExamen(r.body);
      setFase("examen");
      return;
    }
    if (r.fallo === "requiere_pro") {
      setUpgrade(true);
      return;
    }
    if (r.fallo === "sin_minutos") setSinMinutos(true);
    setAviso(AVISO_EXAMEN[r.fallo]);
  };

  const comenzar = () => {
    if (!user) return;
    if (!pro) {
      setUpgrade(true);
      return;
    }
    setAviso(null);
    setSinMinutos(false);
    setResultado(null);
    if (modo === "examen") {
      void comenzarExamen();
      return;
    }
    setGuion(pickQuestions(numPreguntas, bloque));
    setFase("entrevista");
  };

  async function comprarPaquete(paquete: RtariPaqueteDef) {
    if (!isPaymentsConfigured()) {
      setAviso("Los pagos aún no están habilitados en este ambiente.");
      return;
    }
    setComprando(paquete.lookupKey);
    setAviso(null);
    try {
      const result = await createCheckoutSession({
        data: {
          priceId: paquete.lookupKey,
          // Vuelve al módulo, no a la página de planes: lo que se compró son
          // minutos de entrevista, no un cambio de suscripción.
          returnUrl: `${window.location.origin}/dashboard/rtari?compra={CHECKOUT_SESSION_ID}`,
          environment: getStripeEnvironment(),
        },
      });
      if ("error" in result) throw new Error(result.error);
      setClientSecret(result.clientSecret);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "No pude abrir el pago. Inténtalo de nuevo.");
    } finally {
      setComprando(null);
    }
  }

  const onError = useCallback(
    (err: RtariError) => {
      if (err.code === "requiere_pro") {
        setUpgrade(true);
        setFase("setup");
        return;
      }
      if (err.code === "sin_minutos") {
        // Antes sólo se resaltaba la compra dentro de un panel plegado: la
        // pantalla volvía a la preparación sin decir nada.
        setSinMinutos(true);
        setAviso(err.message);
        void recargarSaldo();
        setFase("setup");
        return;
      }
      setAviso(err.message);
      // Los errores de sesión abortan la entrevista; los de la propia charla
      // (un evento suelto de OpenAI) sólo se avisan sin tirarla. Un `openai` al
      // preparar o conectar la sesión (`fatal`) también la aborta: si no, la
      // pantalla se quedaba en la entrevista con la sesión ya cerrada.
      if (err.code !== "openai" || err.fatal) setFase("setup");
    },
    [recargarSaldo],
  );

  const mostrarDebrief = useCallback((registro: RtariSessionRecord, debrief: RtariDebrief) => {
    setRtariDebrief(registro.id, debrief);
    const nivelGlobal = nivelGlobalDe(debrief);
    setResultado({ ...registro, debrief, nivelGlobal });
    if (nivelGlobal !== null)
      void actualizarNivelGrabacion(
        registro.userId,
        registro.serverSessionId || registro.id,
        nivelGlobal,
      ).catch(() => {});
    setFase("debrief");
  }, []);

  /** Cierra la entrevista: liquida los minutos, la guarda y pide la evaluación. */
  const onFinish = useCallback(
    async ({ turns, durationSec, cierre, audio, audioAlumno, ecos, motivo }: InterviewResult) => {
      if (!user) return;
      setFase("evaluando");
      const porQue =
        motivo === "conexion"
          ? "Se cortó la conexión con el sinodal. "
          : motivo === "tiempo"
            ? "Se acabó el tiempo de la sesión. "
            : "";

      // Lo primero es devolverle sus minutos: no depende de que la evaluación
      // salga bien, y es lo que el alumno paga.
      const fallaTecnica = evaluarMuestra(turns, ecos).motivo === "tecnico";
      const { saldo: saldoNuevo, costoUsd } = await settleSessionDetallado(
        fallaTecnica ? { ...cierre, durationSec: 0 } : cierre,
      );
      if (saldoNuevo) setSaldo(saldoNuevo);

      const questionIds = guion.map((q) => q.id);
      const respuestas = turns.filter((t) => t.role === "candidate");
      if (respuestas.length === 0) {
        // Sin una sola respuesta no hay entrevista que guardar: antes quedaba
        // en el historial como "Entrevista sin evaluar", contaba en las
        // estadísticas y marcaba como vistas preguntas que nunca se hicieron.
        // La bitácora de minutos (auditoría) sí se registra.
        if (cierre.sessionId) {
          await registrarGrabacion({
            userId: user.id,
            sessionId: cierre.sessionId,
            localSessionId: "",
            durationSec,
            model: cierre.model ?? "",
            nivel,
            voice,
            nivelGlobal: null,
            costUsd: costoUsd,
            preguntas: questionIds.length,
            audio,
          }).catch(() => false);
        }
        setAviso(
          motivo === "conexion"
            ? "Se cortó la conexión con el sinodal antes de que contestaras. Sólo se te cobró el tiempo que estuvo conectada; vuelve a intentarlo."
            : `${porQue}No quedó nada grabado de tu voz, así que no hay qué evaluar. Revisa el micrófono y vuelve a intentarlo.`,
        );
        setFase("setup");
        return;
      }
      if (fallaTecnica) setAviso("Hubo una falla de audio: no se te descontaron estos minutos.");
      else if (porQue) setAviso(`${porQue}Evaluamos lo que alcanzaste a contestar.`);

      const registro = saveRtariSession({
        serverSessionId: cierre.sessionId || undefined,
        userId: user.id,
        durationSec,
        nivel,
        voice,
        questionIds,
        turns,
        modo: "entrevista",
        ecos,
      });
      logActivity({
        userId: user.id,
        kind: "rtari",
        label: `Entrevista RTARI · ${guion.length} preguntas`,
        durationMin: Math.round(durationSec / 60),
      });
      setResultado(registro);

      // Bitácora auditable: minutos, costo real y audio de la entrevista.
      const recordingSaved = await registrarGrabacion({
        userId: user.id,
        sessionId: cierre.sessionId || registro.id,
        localSessionId: registro.id,
        durationSec,
        model: cierre.model ?? "",
        nivel,
        voice,
        nivelGlobal: null,
        costUsd: costoUsd,
        preguntas: questionIds.length,
        audio,
        audioAlumno,
      }).catch(() => false);

      const res = await requestDebrief({
        sessionId: cierre.sessionId || undefined,
        questionIds,
        turns: turns.map((t) => ({ role: t.role, text: t.text })),
        durationSec,
        ecos,
      });
      // Independently verified practice, regardless of OACI score or evaluation service availability.
      if (recordingSaved && cierre.sessionId)
        void rewardRtari(cierre.sessionId, durationSec, turns);

      if (res.ok && res.debrief) {
        mostrarDebrief(registro, res.debrief);
        return;
      }

      setAviso(
        porQue +
          (res.fallo === "requiere_pro"
            ? "La evaluación es parte de FlightPath Pro."
            : res.fallo === "limite"
              ? "Alcanzaste tu límite de evaluaciones por hoy. Tu entrevista quedó guardada: calíficala después desde el historial."
              : "No pude generar tu evaluación en este momento. Tu entrevista quedó guardada: vuelve a intentarlo con el botón Calificar del historial."),
      );
      setFase("setup");
    },
    [user, guion, nivel, voice, mostrarDebrief],
  );

  const onFinishExamen = useCallback(
    async ({ clips, perdidos, durationSec, audio }: ResultadoExamen) => {
      if (!user || !examen) return;
      setFase("evaluando");
      const { sessionId, examen: hoja } = examen;
      const itemIds = hoja.items.map((x) => x.id);
      const fallaTecnica = perdidos > CLIPS_PERDIDOS_MAX;
      if (fallaTecnica) setAviso("Hubo una falla de audio: no se te descontaron estos minutos.");
      const { saldo: saldoNuevo } = await settleSessionDetallado({
        sessionId,
        model: "examen",
        durationSec: fallaTecnica ? 0 : durationSec,
        usage: { audioIn: 0, audioCached: 0, audioOut: 0, textIn: 0, textCached: 0, textOut: 0 },
      });
      if (saldoNuevo) setSaldo(saldoNuevo);
      const registro = saveRtariSession({
        serverSessionId: sessionId,
        userId: user.id,
        durationSec,
        nivel: "exigente",
        voice: "marin",
        questionIds: itemIds,
        turns: [],
        modo: "examen",
        clips,
      });
      logActivity({
        userId: user.id,
        kind: "rtari",
        label: "Examen RTARI de práctica",
        durationMin: Math.max(1, Math.round(durationSec / 60)),
      });
      void registrarGrabacion({
        userId: user.id,
        sessionId,
        localSessionId: registro.id,
        durationSec,
        model: "examen",
        nivel: "examen",
        voice: "",
        nivelGlobal: null,
        costUsd: null,
        preguntas: itemIds.length,
        audio,
      }).catch(() => false);
      const r = await evaluarExamen({ sessionId, itemIds, clips });
      setExamen(null);
      if (r.ok) {
        mostrarDebrief(registro, r.debrief);
        return;
      }
      setAviso(
        r.fallo === "limite"
          ? AVISO_EXAMEN.limite
          : "No pude calificar tu examen en este momento. Tus respuestas quedaron guardadas: vuelve a intentarlo con el botón Calificar del historial.",
      );
      setFase("setup");
    },
    [user, examen, mostrarDebrief],
  );

  const calificar = async (s: RtariSessionRecord) => {
    if (!user || !s.serverSessionId || calificando) return;
    setCalificando(s.id);
    setAviso(null);
    const r = esExamenRtari(s)
      ? await evaluarExamen({
          sessionId: s.serverSessionId,
          itemIds: s.questionIds,
          clips: s.clips ?? [],
        })
      : await requestDebrief({
          sessionId: s.serverSessionId,
          questionIds: s.questionIds,
          turns: s.turns.map((t) => ({ role: t.role, text: t.text })),
          durationSec: s.durationSec,
          ecos: s.ecos ?? 0,
        });
    setCalificando(null);
    if (r.ok && r.debrief) {
      mostrarDebrief(s, r.debrief);
      return;
    }
    const fallo = r.ok ? "servidor" : (r.fallo ?? "servidor");
    setAviso(
      fallo === "limite" || fallo === "requiere_pro" || fallo === "red"
        ? AVISO_EXAMEN[fallo]
        : "No pude calificarla en este momento. Vuelve a intentarlo en unos minutos.",
    );
  };

  const bloqueSel = RTARI_BLOQUES.find((b) => b.id === bloque);
  const ilimitado = saldo?.ilimitado === true;
  const minutosDisponibles = !saldo || ilimitado ? null : Math.floor(saldo.disponible / 60);
  const minutosExamen = Math.ceil(EXAMEN_RESERVA_SEG / 60);
  const minutosNecesarios = modo === "examen" ? minutosExamen : 1;
  const faltanMinutos =
    pro && minutosDisponibles !== null && minutosDisponibles < minutosNecesarios;
  const puedeArrancar = soportado && !iniciando && !faltanMinutos;

  // Pagar un paquete ocupa la pantalla completa: el checkout de Stripe pide
  // dirección y tarjeta, y meterlo en una esquina del módulo se lee como
  // fraude, no como compra.
  if (clientSecret) {
    return (
      <div style={{ maxWidth: 760, margin: "0 auto", fontFamily: "'Manrope', sans-serif" }}>
        <button
          onClick={() => setClientSecret(null)}
          style={{
            background: "none",
            border: "none",
            color: "var(--fd-text, #163D70)",
            fontWeight: 700,
            cursor: "pointer",
            fontSize: 14,
            padding: "8px 0 16px",
            fontFamily: "inherit",
          }}
        >
          ← Cancelar y volver a la entrevista
        </button>
        <EmbeddedCheckoutProvider stripe={getStripe()} options={{ clientSecret }}>
          <EmbeddedCheckout />
        </EmbeddedCheckoutProvider>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", fontFamily: "'Manrope', sans-serif" }}>
      {fase !== "examen" && (
        <ModuleHeader
          eyebrow="Inglés · RTARI"
          title="Tu RTARI"
          accent="de práctica"
          tail=", en voz alta"
          subtitle={
            <>
              Haz un examen de 20 ítems o platica con un sinodal por voz. Contestas hablando en
              inglés y al final recibes tu nivel en las seis áreas de la escala OACI, con citas de
              lo que dijiste. Práctica independiente de FlightPath: ni el banco ni la calificación
              provienen de una autoridad.
            </>
          }
          aside={
            fase === "setup" && modo === "entrevista" ? (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: "var(--fd-panel, #EEE1C5)",
                  color: "var(--fd-gold, #7A5C1E)",
                  padding: "6px 14px",
                  borderRadius: 999,
                  fontFamily: MONO,
                  fontSize: "0.6rem",
                  fontWeight: 800,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                }}
              >
                <Icon n="audio" size={13} /> {RTARI_TOTAL} preguntas
              </span>
            ) : undefined
          }
        />
      )}

      {aviso && (
        <div
          role="alert"
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            background: "var(--fd-panel, #FFF1F2)",
            border: `1px solid ${ROSE}`,
            borderRadius: "var(--fd-radius, 14px)",
            padding: "12px 16px",
            color: "var(--fd-gold, #7A5C1E)",
            fontSize: "0.88rem",
            lineHeight: 1.5,
            marginBottom: 18,
          }}
        >
          <span style={{ display: "flex", paddingTop: 2 }}>
            <Icon n="alert" size={16} />
          </span>
          <span style={{ flex: 1 }}>{aviso}</span>
          <button
            onClick={() => setAviso(null)}
            aria-label="Cerrar aviso"
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--fd-gold, #7A5C1E)",
              display: "flex",
            }}
          >
            <Icon n="close" size={15} />
          </button>
        </div>
      )}

      {/* La entrevista es sólo Pro (el servidor también lo exige): sin Pro no se monta. */}
      {fase === "entrevista" && pro && (
        <InterviewStage
          questions={guion}
          voice={voice}
          nivel={nivel}
          onFinish={(r) => void onFinish(r)}
          onError={onError}
          onCancel={() => setFase("setup")}
        />
      )}

      {fase === "examen" && pro && examen && user && (
        <ExamenStage
          examen={examen.examen}
          sessionId={examen.sessionId}
          userId={user.id}
          onFinish={(r) => void onFinishExamen(r)}
          onCancel={() => {
            setExamen(null);
            setFase("setup");
            window.setTimeout(() => void recargarSaldo(), 1500);
          }}
        />
      )}

      {fase === "evaluando" && (
        <Card style={{ textAlign: "center", padding: "64px 24px" }}>
          <div
            style={{
              width: 46,
              height: 46,
              margin: "0 auto 18px",
              borderRadius: "50%",
              border: "1px solid var(--fd-border, #EEE1C5)",
              borderTopColor: CORAL,
              animation: "fp-rtari-spin 0.9s linear infinite",
            }}
          />
          <div
            style={{
              fontFamily: SERIF,
              fontStyle: "italic",
              fontSize: "1.5rem",
              color: "var(--fd-text, #081A35)",
            }}
          >
            {examen ? "Calificando tu examen" : "Calificando tu entrevista"}
          </div>
          <div style={{ color: "var(--fd-muted, #4A5872)", fontSize: "0.9rem", marginTop: 6 }}>
            Se está escuchando tu audio contra las seis áreas de la escala OACI. Puede tardar un par
            de minutos.
          </div>
          <style>{`@keyframes fp-rtari-spin { to { transform: rotate(360deg); } }`}</style>
        </Card>
      )}

      {fase === "debrief" && resultado?.debrief && (
        <DebriefPanel
          debrief={resultado.debrief}
          sesion={resultado}
          calificando={calificando === resultado.id}
          onRecalificar={
            rubricaAnterior(resultado.debrief) && resultado.serverSessionId
              ? () => void calificar(resultado)
              : undefined
          }
          onRepetir={() => {
            setResultado(null);
            setFase("setup");
          }}
        />
      )}

      {fase === "setup" && (
        <div className="fd-rtari-setup" style={{ display: "grid", gap: 20 }}>
          <section className="fd-voice-stage" aria-label="Preparación de entrevista">
            <ModoSwitch modo={modo} onChange={setModo} />
            <div className="fd-voice-orbit">
              <div>
                <small>LISTO PARA PRACTICAR</small>
                <Microphone size={72} weight="duotone" />
                <span>
                  {modo === "examen"
                    ? `${EXAMEN_TOTAL} ítems · unos 30 min`
                    : `${numPreguntas} preguntas · ${RTARI_MAX_MINUTOS} min máx.`}
                </span>
              </div>
            </div>
            {!pro && (
              <PlanLockNote
                feature="rtari_entrevista"
                userId={user?.id}
                title="El RTARI por voz es parte de Pro"
                text="Con FlightPath Pro haces el examen de práctica y la entrevista en inglés, y recibes tu nivel OACI con correcciones concretas. Mientras tanto, en Exercises tienes la Práctica en Level 1 de los cinco ejercicios."
              />
            )}
            <LaunchButton
              onClick={comenzar}
              disabled={!puedeArrancar}
              subtitle="MICRÓFONO REQUERIDO · RESPONDE EN INGLÉS"
            >
              {faltanMinutos
                ? modo === "examen"
                  ? `Necesitas ${minutosExamen} minutos`
                  : "Sin minutos disponibles"
                : iniciando
                  ? "Preparando examen"
                  : `${modo === "examen" ? "Iniciar examen" : "Iniciar contacto"}${pro ? "" : " (Pro)"}`}
            </LaunchButton>
            {modo === "examen" && (
              <>
                <ol className="rt-secciones">
                  {EXAMEN_SECCIONES.map((x) => (
                    <li key={x.n}>
                      <b>{x.items}</b>
                      <span>
                        <strong>{x.nombre}</strong>
                        <small>{x.descripcion}</small>
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="rt-nota">
                  La AFAC publica que su examen es en plataforma, con 20 ítems en 3 secciones y
                  comprensión auditiva aparte. No publica qué trae cada sección: este reparto es de
                  FlightPath.
                </p>
              </>
            )}
          </section>
          {/* KPIs */}
          <div
            className="fd-rtari-metrics"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: 14,
            }}
          >
            <Kpi
              label="Prácticas"
              value={String(stats.sesiones)}
              sub={
                stats.sesiones === 0
                  ? "Aún no practicas"
                  : `${stats.examenes} ${stats.examenes === 1 ? "examen" : "exámenes"} · ${stats.minutos} min`
              }
            />
            <Kpi
              label="Último nivel"
              value={stats.ultimoNivel ? String(stats.ultimoNivel) : "—"}
              sub={
                stats.ultimoNivel
                  ? `${icaoLevel(stats.ultimoNivel).nombre}${stats.ultimoNivel >= ICAO_NIVEL_OPERACIONAL ? " · alcanza el 4" : " · falta para el 4"}`
                  : "Se calcula al terminar tu primera práctica"
              }
            />
            <Kpi
              label="Mejor nivel"
              value={stats.mejorNivel ? String(stats.mejorNivel) : "—"}
              sub={stats.mejorNivel ? icaoLevel(stats.mejorNivel).nombre : "Sin evaluaciones"}
            />
            <Kpi
              label="Banco cubierto"
              value={`${stats.preguntasVistas}/${RTARI_TOTAL}`}
              sub="Preguntas de entrevista que ya te tocaron"
            />
          </div>

          {pro && (
            <details className="fd-rtari-balance" open={sinMinutos || undefined}>
              <summary>
                Minutos de entrevista y paquetes{" "}
                {minutosDisponibles !== null ? `· ${minutosDisponibles} disponibles` : ""}
              </summary>
              <SaldoPanel
                saldo={saldo}
                cargando={saldoCargando}
                comprando={comprando}
                onComprar={(p) => void comprarPaquete(p)}
                destacarCompra={sinMinutos}
              />
            </details>
          )}

          {/* Arranque */}
          {modo === "entrevista" && (
            <details className="fd-rtari-options">
              <summary>Personalizar sesión · {numPreguntas} preguntas</summary>
              <Card>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 16,
                    flexWrap: "wrap",
                    marginBottom: 20,
                  }}
                >
                  <div>
                    <Eyebrow>Nueva entrevista</Eyebrow>
                    <h2
                      style={{
                        fontFamily: SERIF,
                        fontStyle: "italic",
                        fontSize: "1.8rem",
                        color: "var(--fd-text, #081A35)",
                        margin: 0,
                      }}
                    >
                      Arma tu sesión de hoy
                    </h2>
                  </div>
                  <div
                    style={{
                      fontFamily: MONO,
                      fontSize: "0.62rem",
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: "var(--fd-muted, #4A5872)",
                      textAlign: "right",
                      lineHeight: 1.6,
                    }}
                  >
                    Máx. {RTARI_MAX_MINUTOS} min por sesión
                    <br />
                    {RTARI_MINUTOS_INCLUIDOS_PRO} min incluidos al mes
                  </div>
                </div>

                <div style={{ display: "grid", gap: 20 }}>
                  <Opciones
                    titulo="Cuántas preguntas"
                    valor={numPreguntas}
                    onChange={setNumPreguntas}
                    opciones={RTARI_PRESETS_PREGUNTAS.map((n) => ({
                      key: n as number,
                      label: `${n} preguntas`,
                      sub: n <= 5 ? "≈ 5 min" : n <= 8 ? "≈ 10 min" : "≈ 15 min",
                    }))}
                  />

                  <div>
                    <Eyebrow>Sobre qué te van a preguntar</Eyebrow>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {[
                        { id: "todos" as const, nombre: "Todo el banco", icon: "list" },
                        ...RTARI_BLOQUES,
                      ].map((b) => {
                        const activo = bloque === b.id;
                        return (
                          <button
                            key={b.id}
                            onClick={() => setBloque(b.id as RtariBloque | "todos")}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "7px 14px",
                              borderRadius: 999,
                              border: `1px solid ${activo ? "transparent" : `${NAVY}18`}`,
                              background: activo ? NAVY : "transparent",
                              color: activo ? "white" : "var(--fd-text, #081A35)",
                              fontSize: "0.8rem",
                              fontWeight: 600,
                              cursor: "pointer",
                              fontFamily: "inherit",
                            }}
                          >
                            <Icon n={b.icon as FPIconName} size={13} />
                            {b.nombre}
                          </button>
                        );
                      })}
                    </div>
                    {bloqueSel && (
                      <div
                        style={{
                          fontSize: "0.8rem",
                          color: "var(--fd-muted, #4A5872)",
                          marginTop: 8,
                        }}
                      >
                        {bloqueSel.descripcion}
                      </div>
                    )}
                  </div>

                  <Opciones
                    titulo="Tu sinodal"
                    valor={voice}
                    onChange={setVoice}
                    opciones={RTARI_VOICE_DEFS.map((v) => ({
                      key: v.id,
                      label: v.nombre,
                      sub: v.descripcion,
                    }))}
                  />

                  <Opciones
                    titulo="Qué tan duro"
                    valor={nivel}
                    onChange={setNivel}
                    opciones={RTARI_NIVEL_DEFS.map((n) => ({
                      key: n.id,
                      label: n.nombre,
                      sub: n.descripcion,
                    }))}
                  />
                </div>

                <div
                  style={{
                    marginTop: 22,
                    paddingTop: 18,
                    borderTop: `1px solid ${NAVY}12`,
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    onClick={comenzar}
                    disabled={!soportado || (pro && minutosDisponibles === 0)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "14px 26px",
                      borderRadius: "var(--fd-radius, 12px)",
                      border: "none",
                      background: puedeArrancar ? CORAL : `${NAVY}22`,
                      color: puedeArrancar ? "white" : "var(--fd-muted, #081A3588)",
                      fontWeight: 700,
                      fontSize: "0.95rem",
                      cursor: puedeArrancar ? "pointer" : "not-allowed",
                      fontFamily: "inherit",
                    }}
                  >
                    <Icon n="audio" size={18} />
                    {!pro
                      ? "Comenzar entrevista (Pro)"
                      : minutosDisponibles === 0
                        ? "Sin minutos disponibles"
                        : "Comenzar entrevista"}
                  </button>
                  <div
                    style={{
                      fontSize: "0.8rem",
                      color: "var(--fd-muted, #4A5872)",
                      lineHeight: 1.5,
                      flex: 1,
                      minWidth: 220,
                    }}
                  >
                    {!soportado ? (
                      <>
                        Este navegador no soporta la entrevista por voz. Ábrela desde Chrome, Edge o
                        Safari actualizados.
                      </>
                    ) : pro && minutosDisponibles === 0 ? (
                      <>
                        Se te acabaron los minutos de este ciclo. Compra un paquete aquí arriba para
                        seguir hoy.
                      </>
                    ) : (
                      <>
                        Te va a pedir permiso del micrófono. Usa audífonos si puedes y contesta{" "}
                        <strong style={{ color: "var(--fd-text, #081A35)" }}>
                          siempre en inglés
                        </strong>
                        : el sinodal no habla español.
                        {minutosDisponibles !== null && pro && (
                          <> Te quedan {minutosDisponibles} min de entrevista.</>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </Card>
            </details>
          )}

          {/* Historial */}
          {sesiones.length > 0 && (
            <Card>
              <Eyebrow>Tus prácticas</Eyebrow>
              <div style={{ marginTop: -4 }}>
                {sesiones.slice(0, 8).map((s) => (
                  <HistorialRow
                    key={s.id}
                    s={s}
                    calificando={calificando === s.id}
                    bloqueado={calificando !== null || !pro}
                    onCalificar={() => void calificar(s)}
                    onVer={() => {
                      if (!s.debrief) return;
                      setResultado(s);
                      setFase("debrief");
                    }}
                  />
                ))}
              </div>
            </Card>
          )}

          {/* Cómo se califica */}
          <Card style={{ background: "var(--fd-panel, #F5F5F7)" }}>
            <Eyebrow>Cómo se califica</Eyebrow>
            <p
              style={{
                margin: 0,
                fontSize: "0.9rem",
                color: "var(--fd-text, #081A35)",
                lineHeight: 1.65,
              }}
            >
              La escala de la OACI evalúa seis áreas —pronunciación, estructura, vocabulario,
              fluidez, comprensión e interacción— del nivel 1 al 6, y{" "}
              <strong>tu calificación es la más baja de las seis</strong>, no el promedio: el nivel
              4 (operacional) sólo se alcanza cuando ninguna área se queda atrás. El acento no baja
              la calificación mientras no estorbe que te entiendan.
            </p>
            <p
              style={{
                margin: "10px 0 0",
                fontSize: "0.82rem",
                color: "var(--fd-muted, #4A5872)",
                lineHeight: 1.6,
              }}
            >
              Esta calificación es una estimación de práctica generada por IA para orientar tu
              estudio. No tiene validez oficial ni sustituye la evaluación de la autoridad
              aeronáutica. Si no hablaste lo suficiente o el audio falló, no se inventa un nivel: te
              lo decimos.
            </p>
          </Card>
        </div>
      )}

      <UpgradeModal
        open={upgrade}
        onClose={() => setUpgrade(false)}
        feature="RTARI por voz"
        benefit="Haz el examen de práctica o la entrevista en inglés y recibe tu nivel OACI con correcciones concretas."
        userId={user?.id}
      />
    </div>
  );
}
