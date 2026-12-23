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
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { Icon } from "@/components/ui/fp-icon";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { PlanLockNote } from "@/components/shared/PlanLockNote";
import { InterviewStage, type InterviewResult } from "@/components/rtari/InterviewStage";
import { ExamenStage, type ResultadoExamen } from "@/components/rtari/ExamenStage";
import { EnglishExercises } from "@/components/ingles/EnglishExercises";
import { DebriefPanel } from "@/components/rtari/DebriefPanel";
import { Puesto } from "@/components/rtari/vox/Puesto";
import {
  Calificando,
  ComoSeCalifica,
  PlanEntrevista,
  Secciones,
  Tiras,
  TuNivel,
} from "@/components/rtari/vox/Preparacion";
import { Radio, type Frecuencia } from "@/components/rtari/vox/Radio";
import { SoundControl } from "@/components/aon/SoundControl";
import { gameAudio } from "@/lib/game-audio";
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
  RTARI_PRESETS_PREGUNTAS,
  type RtariModo,
  type RtariNivel,
  type RtariPaqueteDef,
  type RtariVoice,
} from "@/modules/rtari/config";
import { evaluarMuestra } from "@/modules/rtari/calidad";
import { nivelGlobalDe, rubricaAnterior, type RtariDebrief } from "@/modules/rtari/debrief";
import {
  bloqueDe,
  EXAMEN_RESERVA_SEG,
  EXAMEN_TOTAL,
  type ExamenPublico,
} from "@/modules/rtari/examen-formato";
import { pickQuestions, type RtariBloque, type RtariQuestion } from "@/modules/rtari/questions";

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
  const [mirando, setMirando] = useState(0);

  useEffect(() => {
    gameAudio.music(fase === "setup" || fase === "debrief" ? "hub" : null);
  }, [fase]);
  useEffect(() => () => gameAudio.music(null), []);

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

  const frecuencias: Record<RtariModo, Frecuencia> = {
    examen: {
      modo: "examen",
      nombre: "Examen de práctica",
      detalle: `${EXAMEN_TOTAL} ítems, unos 30 min`,
      mhz: "118.200",
    },
    entrevista: {
      modo: "entrevista",
      nombre: "Entrevista",
      detalle: `${numPreguntas} preguntas, ${RTARI_MAX_MINUTOS} min máx.`,
      mhz: (126 + numPreguntas / 10).toFixed(3),
    },
  };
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
      {aviso && (
        <div role="alert" className="vx-aviso">
          <Icon n="alert" size={17} />
          <span>{aviso}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso">
            <Icon n="close" size={16} />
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
        <Calificando titulo={examen ? "Calificando tu examen" : "Calificando tu entrevista"}>
          Se está escuchando tu audio contra las seis áreas de la escala OACI. Puede tardar un par
          de minutos.
        </Calificando>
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
        <>
          <Puesto
            vista={modo === "examen" ? "cabina" : "torre"}
            aviones={numPreguntas}
            seccion={mirando}
            sonido={<SoundControl />}
            titulo={
              <>
                <h1>
                  Tu RTARI <em>de práctica</em>
                </h1>
                <p key={modo} className="vx-cambia">
                  {modo === "examen"
                    ? "20 ítems en tres secciones, sin sinodal en vivo. Contestas hablando en inglés y recibes tu nivel OACI con citas de lo que dijiste."
                    : "Un sinodal te pregunta por voz y tú le contestas en inglés. Al final recibes tu nivel OACI con citas de lo que dijiste."}
                </p>
                <p className="vx-legal">
                  Práctica independiente de FlightPath: ni el banco ni la calificación provienen de
                  una autoridad.
                </p>
              </>
            }
            consola={
              <Radio
                activa={frecuencias[modo]}
                reposo={frecuencias[modo === "examen" ? "entrevista" : "examen"]}
                onCambiar={setModo}
              >
                <button
                  type="button"
                  className="vx-iniciar"
                  onClick={comenzar}
                  disabled={!puedeArrancar}
                >
                  <Microphone size={21} weight="fill" />
                  {faltanMinutos
                    ? modo === "examen"
                      ? `Necesitas ${minutosExamen} minutos`
                      : "Sin minutos disponibles"
                    : iniciando
                      ? "Preparando examen"
                      : `${modo === "examen" ? "Iniciar examen" : "Iniciar entrevista"}${pro ? "" : " (Pro)"}`}
                </button>
                <p>
                  {!soportado
                    ? "Este navegador no puede usar tu voz. Ábrelo en Chrome, Edge o Safari actualizados."
                    : faltanMinutos
                      ? `Te quedan ${minutosDisponibles} min de este ciclo. Compra un paquete aquí abajo para seguir hoy.`
                      : `Te va a pedir el micrófono. Usa audífonos y contesta siempre en inglés.${minutosDisponibles !== null && pro ? ` Te quedan ${minutosDisponibles} min.` : ""}`}
                </p>
              </Radio>
            }
          />

          <div className="vx-pagina">
            {!pro && (
              <PlanLockNote
                feature="rtari_entrevista"
                userId={user?.id}
                title="El RTARI por voz es parte de Pro"
                text="Con FlightPath Pro haces el examen de práctica y la entrevista en inglés, y recibes tu nivel OACI con correcciones concretas. Mientras tanto, en Exercises tienes la Práctica en Level 1 de los cinco ejercicios."
              />
            )}

            {modo === "examen" ? (
              <Secciones onMirar={setMirando} />
            ) : (
              <PlanEntrevista
                numPreguntas={numPreguntas}
                setNumPreguntas={setNumPreguntas}
                bloque={bloque}
                setBloque={setBloque}
                voice={voice}
                setVoice={setVoice}
                nivel={nivel}
                setNivel={setNivel}
              />
            )}

            {pro && (
              <details className="vx-minutos" open={sinMinutos || faltanMinutos || undefined}>
                <summary>
                  Minutos de voz y paquetes
                  <span>
                    {ilimitado
                      ? "Sin límite"
                      : minutosDisponibles !== null
                        ? `${minutosDisponibles} min disponibles`
                        : ""}
                    <Icon n="chevD" size={16} />
                  </span>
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

            <TuNivel stats={stats} />

            {sesiones.length > 0 && (
              <Tiras
                sesiones={sesiones}
                calificando={calificando}
                puedeCalificar={pro}
                onCalificar={(s) => void calificar(s)}
                onVer={(s) => {
                  if (!s.debrief) return;
                  setResultado(s);
                  setFase("debrief");
                }}
              />
            )}

            <ComoSeCalifica />
          </div>
        </>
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
