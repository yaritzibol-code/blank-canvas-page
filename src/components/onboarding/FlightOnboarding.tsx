/**
 * Onboarding de FlightPath — "Tu primer vuelo".
 *
 * Reemplaza al recorrido de Pathy + el asistente de perfil. Objetivo: que
 * cualquiera entienda TODO FlightPath en ~2 minutos, tocando en vez de leer.
 *
 *  0. Bienvenida       — despegue animado, promesa de 2 minutos.
 *  1. Tu pase          — nombre y cómo te hablamos; el pase de abordar se
 *                        llena en vivo mientras escribes.
 *  2. Tu destino       — CIAAC o aerolínea (+ fecha con cuenta regresiva).
 *  3. Cómo funciona    — Aprende → Practica → Mide, con un avión que recorre
 *                        la ruta.
 *  4. Los 5 destinos   — mapa interactivo: tocas cada destino y ves qué hay.
 *  5. Pruébalo         — una pregunta real de práctica con retroalimentación
 *                        y +FP animados: así funciona cada ejercicio.
 *  6. Tu estilo        — foto y cómo quieres que te hable Yaris.
 *  7. Avisos           — escuela y WhatsApp (opcional, se puede saltar).
 *  8. Listo            — sello "aprobado para despegar" → presenta a Yaris.
 *
 * Diseño: sistema FlightDeck (navy profundo, dorado #C7A052, Instrument
 * Serif para titulares, Manrope para texto, Phosphor duotone). Animaciones
 * con `motion`, que respeta prefers-reduced-motion vía MotionConfig.
 * Mobile-first: en pantallas chicas es una hoja a pantalla completa.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion, type Variants } from "motion/react";
import {
  AirplaneTakeoff,
  AirplaneTilt,
  ArrowLeft,
  ArrowRight,
  Books,
  Brain,
  ChartLineUp,
  Check,
  CheckCircle,
  GraduationCap,
  Lightning,
  SealCheck,
  Sparkle,
  Target,
  Sword,
  Trophy,
  XCircle,
} from "@phosphor-icons/react";
import { updateUser, type User } from "@/lib/store";
import { trackAbandon, trackMilestone } from "@/lib/activity-tracker";
import { AvatarPicker } from "@/components/shared/AvatarPicker";
import { Confetti } from "@/components/shared/Confetti";
import { YARIS_TONOS, type YarisTono } from "@/lib/yaris-tonos";
import { YarisAvatar } from "@/components/shared/YarisAvatar";
import { DESTINATIONS } from "@/components/flightdeck/destinations";
import { YarisFace } from "@/components/yaris/YarisFace";
import { YarisTransmission } from "@/components/yaris/YarisTransmission";
import "./onboarding.css";

type Genero = "femenino" | "masculino" | "neutro";

const STEPS = [
  { id: "bienvenida", label: "Despegue" },
  { id: "pase", label: "Tu pase" },
  { id: "destino", label: "Tu meta" },
  { id: "como-funciona", label: "Cómo funciona" },
  { id: "destinos", label: "Los 6 destinos" },
  { id: "pruebalo", label: "Pruébalo" },
  { id: "estilo", label: "Tu estilo" },
  { id: "avisos", label: "Avisos" },
  { id: "listo", label: "¡Listo!" },
] as const;

const DEST_ICONS = [GraduationCap, Target, Brain, Books, Trophy, Sword];
/** Lo que hay en cada destino, dicho como se lo dirías a un amigo. */
const DEST_PLAIN: Record<string, string> = {
  LAX: "Aquí ESTUDIAS. Lecciones paso a paso, tarjetas de repaso y clases en video.",
  MEX: "Aquí PRACTICAS. Preguntas reales del examen CIAAC y de aerolínea, con explicación.",
  BOG: "Aquí ENTRENAS. Inglés por voz (RTARI) y las pruebas de aptitud: COMPASS y AON.",
  MIA: "Aquí CONSULTAS. Todos los manuales y documentos oficiales.",
  GRU: "Aquí COMPITES. El ranking con otros pilotos. Estudiar te sube.",
  JFK: "Aquí RETAS. Duelos 1 contra 1 con otros pilotos para subir de rango.",
};

const HOW = [
  { icon: GraduationCap, title: "Aprende", text: "Lecciones cortitas, explicadas fácil." },
  { icon: Target, title: "Practica", text: "Preguntas reales del examen, con explicación." },
  { icon: ChartLineUp, title: "Mide", text: "Ve cuánto te falta para aprobar." },
];

const DEMO = {
  q: "¿Qué instrumento te dice a qué velocidad vuela el avión respecto al aire?",
  opts: ["Altímetro", "Velocímetro (anemómetro)", "Variómetro", "Brújula"],
  correct: 1,
  why: "El velocímetro mide la presión del aire que entra por el tubo pitot y la convierte en velocidad indicada (IAS).",
};

const STEP_VARIANTS: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 48, filter: "blur(4px)" }),
  center: { opacity: 1, x: 0, filter: "blur(0px)" },
  exit: (dir: number) => ({ opacity: 0, x: dir * -48, filter: "blur(4px)" }),
};
const STAGGER: Variants = { show: { transition: { staggerChildren: 0.07, delayChildren: 0.12 } } };
const RISE: Variants = { hide: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } };

function daysUntil(date: string) {
  if (!date) return null;
  const d = Math.ceil((new Date(date + "T08:00:00").getTime() - Date.now()) / 86400000);
  return Number.isFinite(d) ? d : null;
}

export function FlightOnboarding({
  user,
  onFinish,
}: {
  user: User;
  /** Se llama al terminar o saltar; `completed` = llegó al final. */
  onFinish: (completed: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [nombre, setNombre] = useState(user.nombre ?? "");
  const [genero, setGenero] = useState<Genero>(user.genero ?? "neutro");
  const [foco, setFoco] = useState<"ciaac" | "linea-aerea">(user.focoRuta ?? "ciaac");
  const [fecha, setFecha] = useState(user.fechaCiaac ?? "");
  const [seen, setSeen] = useState<Set<number>>(() => new Set());
  const [dest, setDest] = useState<number | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [tono, setTono] = useState<YarisTono>(user.yarisTono ?? "normal");
  const [avatarPath, setAvatarPath] = useState<string | undefined>(user.avatarPath);
  const [escuela, setEscuela] = useState(user.escuela ?? "");
  const [whatsapp, setWhatsapp] = useState(user.whatsapp ?? "");
  const [recordatorios, setRecordatorios] = useState(true);
  const [nameError, setNameError] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);

  const firstName = useMemo(() => {
    const n = nombre.trim().split(/\s+/)[0] ?? "";
    return n ? n[0].toUpperCase() + n.slice(1) : "";
  }, [nombre]);
  const listo = genero === "femenino" ? "lista" : genero === "masculino" ? "listo" : "con todo";
  const days = daysUntil(fecha);
  const last = STEPS.length - 1;

  useEffect(() => {
    trackMilestone(`onboarding_v2_${STEPS[step].id}`);
    if (step === 1) window.setTimeout(() => nameRef.current?.focus(), 420);
  }, [step]);

  useEffect(
    () => () => {
      if (!doneRef.current) trackAbandon("onboarding_abandonado", { step });
    },
    [step],
  );

  // Bloquea el scroll del fondo mientras el onboarding está abierto.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(Math.max(0, Math.min(last, to)));
  };

  const canNext = step !== 1 ? (step === 5 ? pick !== null : true) : nombre.trim().length >= 2;

  const next = () => {
    if (step === 1 && nombre.trim().length < 2) {
      setNameError(true);
      nameRef.current?.focus();
      return;
    }
    setNameError(false);
    if (step === last) return finish(false);
    go(step + 1);
  };

  const finish = (skip: boolean) => {
    doneRef.current = true;
    updateUser(user.id, {
      onboardingDone: true,
      tourDone: true,
      ...(skip
        ? {}
        : {
            nombre: nombre.trim() || user.nombre,
            avatarPath,
            genero,
            yarisTono: tono,
            focoRuta: foco,
            fechaCiaac: foco === "ciaac" ? fecha || null : user.fechaCiaac,
            escuela: escuela.trim(),
            whatsapp: whatsapp.trim(),
            whatsappEstado: whatsapp.trim() ? "registrado" : "sin_numero",
            prefs: {
              ...user.prefs,
              toggles: { ...user.prefs.toggles, whatsapp: recordatorios },
            },
          }),
    });
    trackMilestone(skip ? "onboarding_omitido" : "onboarding_completado");
    onFinish(!skip);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key === "Enter" && tag !== "TEXTAREA" && tag !== "BUTTON" && canNext) {
      e.preventDefault();
      next();
    }
  };

  if (typeof document === "undefined") return null;

  const prog = step / last;

  return createPortal(
    <MotionConfig reducedMotion="user">
      <div className="ob-overlay" onKeyDown={onKey}>
        <div className="ob-sky" aria-hidden="true">
          <span className="ob-star-field" />
          <span className="ob-cloud ob-cloud-a" />
          <span className="ob-cloud ob-cloud-b" />
        </div>
        <motion.div
          className="ob-card"
          role="dialog"
          aria-modal="true"
          aria-label="Bienvenida a FlightPath"
          initial={{ opacity: 0, y: 40, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 170, damping: 24 }}
        >
          {/* Ruta de vuelo: progreso */}
          <div className="ob-top">
            <div
              className="ob-route"
              aria-label={`Paso ${step + 1} de ${STEPS.length}: ${STEPS[step].label}`}
            >
              <span className="ob-route-line" />
              <motion.span className="ob-route-fill" animate={{ width: `${prog * 100}%` }} />
              {STEPS.map((s, i) => (
                <span
                  key={s.id}
                  className={"ob-route-dot" + (i < step ? " is-done" : i === step ? " is-now" : "")}
                  style={{ left: `${(i / last) * 100}%` }}
                />
              ))}
              <motion.span
                className="ob-route-plane"
                animate={{ left: `${prog * 100}%` }}
                transition={{ type: "spring", stiffness: 120, damping: 18 }}
              >
                <AirplaneTilt size={18} weight="fill" />
              </motion.span>
            </div>
            <div className="ob-top-meta">
              <span>
                {String(step + 1).padStart(2, "0")} / {String(STEPS.length).padStart(2, "0")} ·{" "}
                {STEPS[step].label}
              </span>
              {step < last && (
                <button className="ob-skip" onClick={() => finish(true)}>
                  Saltar
                </button>
              )}
            </div>
          </div>

          <div className="ob-body">
            <AnimatePresence mode="wait" custom={dir} initial={false}>
              <motion.div
                key={step}
                className="ob-step"
                custom={dir}
                variants={STEP_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.32, ease: [0.3, 1, 0.4, 1] }}
              >
                {step === 0 && <Welcome />}
                {step === 1 && (
                  <PassStep
                    nombre={nombre}
                    setNombre={(v) => {
                      setNombre(v);
                      if (nameError && v.trim().length >= 2) setNameError(false);
                    }}
                    nameRef={nameRef}
                    nameError={nameError}
                    genero={genero}
                    setGenero={setGenero}
                    firstName={firstName}
                    foco={foco}
                  />
                )}
                {step === 2 && (
                  <GoalStep
                    foco={foco}
                    setFoco={setFoco}
                    fecha={fecha}
                    setFecha={setFecha}
                    days={days}
                  />
                )}
                {step === 3 && <HowStep />}
                {step === 4 && (
                  <DestinationsStep
                    seen={seen}
                    active={dest}
                    onPick={(i) => {
                      setDest(i);
                      setSeen((s) => new Set(s).add(i));
                    }}
                  />
                )}
                {step === 5 && <TryStep pick={pick} setPick={setPick} />}
                {step === 6 && (
                  <StyleStep
                    user={user}
                    firstName={firstName}
                    avatarPath={avatarPath}
                    setAvatarPath={setAvatarPath}
                    tono={tono}
                    setTono={setTono}
                  />
                )}
                {step === 7 && (
                  <ContactStep
                    escuela={escuela}
                    setEscuela={setEscuela}
                    whatsapp={whatsapp}
                    setWhatsapp={setWhatsapp}
                    recordatorios={recordatorios}
                    setRecordatorios={setRecordatorios}
                  />
                )}
                {step === 8 && (
                  <ReadyStep firstName={firstName} listo={listo} foco={foco} days={days} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="ob-nav">
            {step > 0 ? (
              <button className="ob-back" onClick={() => go(step - 1)} aria-label="Paso anterior">
                <ArrowLeft size={18} />
              </button>
            ) : (
              <span />
            )}
            {step === 7 && (
              <button className="ob-later" onClick={() => go(8)}>
                Lo hago después
              </button>
            )}
            <motion.button
              className="ob-next"
              onClick={next}
              disabled={!canNext}
              whileTap={{ scale: 0.97 }}
              data-pulse={step === 0 || step === last || undefined}
            >
              {step === 0
                ? "Empezar mi primer vuelo"
                : step === last
                  ? "Conocer a mi copiloto"
                  : step === 4 && seen.size < DESTINATIONS.length
                    ? `Continuar (${seen.size}/${DESTINATIONS.length} vistos)`
                    : step === 5 && pick === null
                      ? "Elige una respuesta"
                      : "Continuar"}
              {step === 0 || step === last ? (
                <AirplaneTakeoff size={20} weight="fill" />
              ) : (
                <ArrowRight size={18} weight="bold" />
              )}
            </motion.button>
          </div>
        </motion.div>
        {step === last && <Confetti count={110} duration={3600} />}
      </div>
    </MotionConfig>,
    document.body,
  );
}

/* ── 0 · Bienvenida ──────────────────────────────────────────────────── */
function Welcome() {
  return (
    <motion.div className="ob-center" initial="hide" animate="show" variants={STAGGER}>
      <motion.div className="ob-runway" variants={RISE} aria-hidden="true">
        <span className="ob-runway-strip" />
        <span className="ob-runway-lights" />
        <span className="ob-takeoff">
          <AirplaneTakeoff size={54} weight="duotone" />
        </span>
      </motion.div>
      <motion.p className="ob-eyebrow" variants={RISE}>
        BIENVENIDA A BORDO · FLIGHTPATH
      </motion.p>
      <motion.h1 variants={RISE}>
        Tu camino a la cabina
        <br />
        <em>empieza aquí.</em>
      </motion.h1>
      <motion.p className="ob-lead" variants={RISE}>
        En <b>2 minutos</b> te enseño cómo funciona todo. Sin rollos, tocando y probando.
      </motion.p>
      <motion.ul className="ob-promise" variants={RISE}>
        <li>
          <Lightning size={16} weight="fill" /> 2 minutos
        </li>
        <li>
          <Sparkle size={16} weight="fill" /> Interactivo
        </li>
        <li>
          <Check size={16} weight="bold" /> Lo puedes saltar
        </li>
      </motion.ul>
    </motion.div>
  );
}

/* ── 1 · Pase de abordar ─────────────────────────────────────────────── */
function PassStep(p: {
  nombre: string;
  setNombre: (v: string) => void;
  nameRef: React.RefObject<HTMLInputElement | null>;
  nameError: boolean;
  genero: Genero;
  setGenero: (g: Genero) => void;
  firstName: string;
  foco: string;
}) {
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        TU PASE DE ABORDAR
      </motion.p>
      <motion.h2 variants={RISE}>¿Cómo te llamas?</motion.h2>
      <motion.p className="ob-sub" variants={RISE}>
        Así te saludamos en toda la plataforma.
      </motion.p>

      <motion.div className="ob-pass" variants={RISE} aria-hidden="true">
        <div className="ob-pass-main">
          <small>PASAJERO / PILOTO</small>
          <strong className={p.firstName ? "" : "is-empty"}>
            {p.nombre.trim() || "Tu nombre aquí"}
          </strong>
          <div className="ob-pass-row">
            <span>
              <small>DE</small>
              <b>MEX</b>
            </span>
            <AirplaneTilt size={18} weight="fill" />
            <span>
              <small>A</small>
              <b>CABINA</b>
            </span>
            <span>
              <small>VUELO</small>
              <b>FP-2026</b>
            </span>
          </div>
        </div>
        <div className="ob-pass-stub">
          <small>ASIENTO</small>
          <b>1A</b>
          <span className="ob-barcode" />
        </div>
      </motion.div>

      <motion.label className="ob-label" variants={RISE} htmlFor="ob-name">
        Tu nombre
      </motion.label>
      <motion.input
        variants={RISE}
        id="ob-name"
        ref={p.nameRef}
        className={"ob-input" + (p.nameError ? " has-error" : "")}
        value={p.nombre}
        onChange={(e) => p.setNombre(e.target.value)}
        placeholder="Ej. Ana López"
        autoComplete="name"
        aria-invalid={p.nameError}
        maxLength={60}
      />
      {p.nameError && <p className="ob-error">Escribe tu nombre (mínimo 2 letras).</p>}

      <motion.p className="ob-label" variants={RISE}>
        ¿Cómo te hablamos?
      </motion.p>
      <motion.div
        className="ob-segment"
        variants={RISE}
        role="radiogroup"
        aria-label="Cómo te hablamos"
      >
        {(
          [
            ["femenino", "“¿Lista?”"],
            ["masculino", "“¿Listo?”"],
            ["neutro", "Neutro"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="radio"
            aria-checked={p.genero === key}
            className={p.genero === key ? "is-on" : ""}
            onClick={() => p.setGenero(key)}
          >
            {label}
          </button>
        ))}
      </motion.div>
    </motion.div>
  );
}

/* ── 2 · Meta ─────────────────────────────────────────────────────────── */
function GoalStep(p: {
  foco: "ciaac" | "linea-aerea";
  setFoco: (f: "ciaac" | "linea-aerea") => void;
  fecha: string;
  setFecha: (f: string) => void;
  days: number | null;
}) {
  const options = [
    {
      key: "ciaac" as const,
      icon: SealCheck,
      title: "Examen CIAAC",
      text: "Voy por mi licencia (piloto privado, comercial o TLA).",
    },
    {
      key: "linea-aerea" as const,
      icon: AirplaneTakeoff,
      title: "Examen de aerolínea",
      text: "Ya tengo licencia y voy por mi lugar en una aerolínea.",
    },
  ];
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        TU META
      </motion.p>
      <motion.h2 variants={RISE}>¿Qué examen vas a presentar?</motion.h2>
      <motion.p className="ob-sub" variants={RISE}>
        Ajustamos tu cabina a tu meta. Lo puedes cambiar después.
      </motion.p>
      <motion.div className="ob-choices" variants={RISE} role="radiogroup" aria-label="Tu meta">
        {options.map((o) => (
          <button
            key={o.key}
            role="radio"
            aria-checked={p.foco === o.key}
            className={"ob-choice" + (p.foco === o.key ? " is-on" : "")}
            onClick={() => p.setFoco(o.key)}
          >
            <span className="ob-choice-icon">
              <o.icon size={28} weight="duotone" />
            </span>
            <span>
              <strong>{o.title}</strong>
              <small>{o.text}</small>
            </span>
            <span className="ob-check" aria-hidden="true">
              <Check size={14} weight="bold" />
            </span>
          </button>
        ))}
      </motion.div>

      <AnimatePresence initial={false}>
        {p.foco === "ciaac" && (
          <motion.div
            className="ob-date"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
          >
            <label className="ob-label" htmlFor="ob-date">
              ¿Cuándo es tu examen? <span>(opcional)</span>
            </label>
            <div className="ob-date-row">
              <input
                id="ob-date"
                type="date"
                className="ob-input"
                value={p.fecha}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => p.setFecha(e.target.value)}
              />
              <AnimatePresence mode="wait">
                {p.days !== null && p.days >= 0 ? (
                  <motion.div
                    key={p.days}
                    className="ob-countdown"
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                  >
                    <strong>{p.days}</strong>
                    <small>días para tu examen</small>
                  </motion.div>
                ) : (
                  <motion.button
                    key="nose"
                    className="ob-chip"
                    onClick={() => p.setFecha("")}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    Aún no sé
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ── 3 · Cómo funciona ───────────────────────────────────────────────── */
function HowStep() {
  const [lit, setLit] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setLit((n) => (n >= HOW.length ? n : n + 1)), 650);
    return () => window.clearInterval(t);
  }, []);
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        CÓMO FUNCIONA
      </motion.p>
      <motion.h2 variants={RISE}>FlightPath en 3 pasos.</motion.h2>
      <motion.p className="ob-sub" variants={RISE}>
        Repite este ciclo y llegas preparado al examen. Así de simple.
      </motion.p>
      <div className="ob-how">
        <svg
          className="ob-how-path"
          viewBox="0 0 300 20"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <motion.path
            d="M10 10 H290"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 2, ease: "easeInOut", delay: 0.3 }}
          />
        </svg>
        {HOW.map((h, i) => (
          <motion.div
            key={h.title}
            className={"ob-how-node" + (lit > i ? " is-lit" : "")}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 + i * 0.15 }}
          >
            <span className="ob-how-num">{i + 1}</span>
            <span className="ob-how-icon">
              <h.icon size={30} weight="duotone" />
            </span>
            <strong>{h.title}</strong>
            <small>{h.text}</small>
          </motion.div>
        ))}
      </div>
      <motion.div
        className="ob-tip"
        initial={{ opacity: 0 }}
        animate={{ opacity: lit >= HOW.length ? 1 : 0 }}
      >
        <Sparkle size={16} weight="fill" />Y cada vez que estudias ganas <b>Flight Points (FP)</b>{" "}
        para subir en el ranking.
      </motion.div>
    </motion.div>
  );
}

/* ── 4 · Destinos ────────────────────────────────────────────────────── */
function DestinationsStep({
  seen,
  active,
  onPick,
}: {
  seen: Set<number>;
  active: number | null;
  onPick: (i: number) => void;
}) {
  const d = active === null ? null : DESTINATIONS[active];
  const Icon = active === null ? null : DEST_ICONS[active];
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        TU MAPA
      </motion.p>
      <motion.h2 variants={RISE}>Todo vive en 6 destinos.</motion.h2>
      <motion.p className="ob-sub" variants={RISE}>
        En tu inicio verás un globo. <b>Toca cada destino</b> para ver qué hay adentro.
      </motion.p>

      <motion.div className="ob-map" variants={RISE}>
        <svg
          viewBox="0 0 600 120"
          className="ob-map-arcs"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={`M${50 + i * 100} 70 Q ${100 + i * 100} ${i % 2 ? 10 : 20} ${150 + i * 100} 70`}
            />
          ))}
        </svg>
        {DESTINATIONS.map((dd, i) => {
          const I = DEST_ICONS[i];
          return (
            <button
              key={dd.code}
              className={
                "ob-pin" + (active === i ? " is-on" : "") + (seen.has(i) ? " is-seen" : "")
              }
              onClick={() => onPick(i)}
              aria-pressed={active === i}
              aria-label={`${dd.name}${seen.has(i) ? " (visto)" : ""}`}
            >
              <span className="ob-pin-dot">
                {seen.has(i) && active !== i ? (
                  <Check size={16} weight="bold" />
                ) : (
                  <I size={20} weight="duotone" />
                )}
              </span>
              <small>{dd.code}</small>
              <strong>{dd.name}</strong>
            </button>
          );
        })}
      </motion.div>

      <div className="ob-dest-panel">
        <AnimatePresence mode="wait">
          {d && Icon ? (
            <motion.div
              key={d.code}
              className="ob-dest"
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              style={{
                backgroundImage: `linear-gradient(90deg, rgba(5,15,34,.97) 40%, rgba(5,15,34,.7)), url("/flightdeck/${d.photo}")`,
              }}
            >
              <header>
                <span>
                  <Icon size={22} weight="duotone" />
                </span>
                <div>
                  <small>
                    MEX → {d.code} · {d.city}
                  </small>
                  <strong>{d.name}</strong>
                </div>
              </header>
              <p>{DEST_PLAIN[d.code]}</p>
              <ul>
                {d.sections.map((s, i) => (
                  <motion.li
                    key={s.path}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.08 * i + 0.1 }}
                  >
                    <s.icon size={18} weight="duotone" />
                    <b>{s.label}</b>
                    <span>{s.description}</span>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              className="ob-dest-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <span className="ob-tap" aria-hidden="true">
                👆
              </span>
              Toca un destino de arriba
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/* ── 5 · Pruébalo ────────────────────────────────────────────────────── */
function TryStep({ pick, setPick }: { pick: number | null; setPick: (n: number) => void }) {
  const answered = pick !== null;
  const ok = pick === DEMO.correct;
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        PRUÉBALO TÚ
      </motion.p>
      <motion.h2 variants={RISE}>Así se contesta una pregunta.</motion.h2>
      <motion.p className="ob-sub" variants={RISE}>
        Toca la respuesta que creas correcta. Sin presión: es de práctica.
      </motion.p>
      <motion.div className="ob-quiz" variants={RISE}>
        <small className="ob-quiz-tag">INSTRUMENTOS · PREGUNTA DE EJEMPLO</small>
        <p className="ob-quiz-q">{DEMO.q}</p>
        <div className="ob-quiz-opts">
          {DEMO.opts.map((o, i) => {
            const state = !answered
              ? ""
              : i === DEMO.correct
                ? " is-right"
                : i === pick
                  ? " is-wrong"
                  : " is-dim";
            return (
              <motion.button
                key={o}
                className={"ob-opt" + state}
                disabled={answered}
                onClick={() => setPick(i)}
                whileTap={{ scale: 0.98 }}
                animate={answered && i === pick && !ok ? { x: [0, -6, 6, -4, 4, 0] } : {}}
              >
                <span className="ob-opt-letter">{"ABCD"[i]}</span>
                {o}
                {answered && i === DEMO.correct && <CheckCircle size={20} weight="fill" />}
                {answered && i === pick && !ok && <XCircle size={20} weight="fill" />}
              </motion.button>
            );
          })}
        </div>
        <AnimatePresence>
          {answered && (
            <motion.div
              className={"ob-feedback" + (ok ? " is-ok" : "")}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
            >
              <div className="ob-feedback-inner">
                <YarisTransmission variant="compact" size={34}>
                  <YarisAvatar size={34} />
                </YarisTransmission>
                <div>
                  <strong>{ok ? "¡Correcto! 🎉" : "Casi. No pasa nada, así se aprende."}</strong>
                  <p>{DEMO.why}</p>
                  <small>
                    Así funciona <b>cada</b> pregunta: eliges → te digo si es correcta → te explico.
                    Y si te atoras, me preguntas a mí.
                  </small>
                </div>
              </div>
              {ok && (
                <motion.span
                  className="ob-fp"
                  initial={{ opacity: 0, y: 10, scale: 0.6 }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    y: [10, -10, -30, -60],
                    scale: [0.6, 1.15, 1, 1],
                  }}
                  transition={{ duration: 1.8 }}
                >
                  +10 FP
                </motion.span>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

/* ── 6 · Estilo ───────────────────────────────────────────────────────── */
function StyleStep(p: {
  user: User;
  firstName: string;
  avatarPath?: string;
  setAvatarPath: (v: string | undefined) => void;
  tono: YarisTono;
  setTono: (t: YarisTono) => void;
}) {
  const ejemplo = YARIS_TONOS.find((t) => t.key === p.tono)?.ejemplo ?? "";
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        TU ESTILO
      </motion.p>
      <motion.h2 variants={RISE}>Hazla tuya.</motion.h2>
      <motion.div className="ob-style-avatar" variants={RISE}>
        <AvatarPicker
          userId={p.user.id}
          path={p.avatarPath}
          initials={(p.firstName[0] ?? "P").toUpperCase()}
          size={72}
          tone="dark"
          onChange={p.setAvatarPath}
        />
        <small>Tu foto (opcional). Aparece en el ranking.</small>
      </motion.div>
      <motion.p className="ob-label" variants={RISE}>
        ¿Cómo quieres que te hable Yaris, tu copiloto?
      </motion.p>
      <motion.div
        className="ob-segment"
        variants={RISE}
        role="radiogroup"
        aria-label="Tono de Yaris"
      >
        {YARIS_TONOS.map((t) => (
          <button
            key={t.key}
            role="radio"
            aria-checked={p.tono === t.key}
            className={p.tono === t.key ? "is-on" : ""}
            onClick={() => p.setTono(t.key)}
          >
            {t.label}
          </button>
        ))}
      </motion.div>
      <motion.div className="ob-yaris-say" variants={RISE}>
        <YarisTransmission emotion="sonrie" playKey={p.tono} className="ob-yaris-face">
          <YarisFace emotion="sonrie" playKey={p.tono} />
        </YarisTransmission>
        <AnimatePresence mode="wait">
          <motion.p
            key={p.tono}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
          >
            {ejemplo}
          </motion.p>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

/* ── 7 · Avisos ───────────────────────────────────────────────────────── */
function ContactStep(p: {
  escuela: string;
  setEscuela: (v: string) => void;
  whatsapp: string;
  setWhatsapp: (v: string) => void;
  recordatorios: boolean;
  setRecordatorios: (v: boolean) => void;
}) {
  return (
    <motion.div initial="hide" animate="show" variants={STAGGER}>
      <motion.p className="ob-eyebrow" variants={RISE}>
        AVISOS · OPCIONAL
      </motion.p>
      <motion.h2 variants={RISE}>¿Te recordamos estudiar?</motion.h2>
      <motion.p className="ob-sub" variants={RISE}>
        Quien estudia 20 minutos diarios llega mucho más preparado. Esto es opcional.
      </motion.p>
      <motion.label className="ob-label" variants={RISE} htmlFor="ob-school">
        Tu escuela de aviación
      </motion.label>
      <motion.input
        variants={RISE}
        id="ob-school"
        className="ob-input"
        value={p.escuela}
        onChange={(e) => p.setEscuela(e.target.value)}
        placeholder="Ej. Escuela de Aviación México"
        autoComplete="organization"
      />
      <motion.label className="ob-label" variants={RISE} htmlFor="ob-wa">
        Tu WhatsApp
      </motion.label>
      <motion.input
        variants={RISE}
        id="ob-wa"
        className="ob-input"
        type="tel"
        inputMode="tel"
        value={p.whatsapp}
        onChange={(e) => p.setWhatsapp(e.target.value)}
        placeholder="Ej. 55 1234 5678"
        autoComplete="tel"
      />
      <motion.button
        variants={RISE}
        className={"ob-toggle" + (p.recordatorios ? " is-on" : "")}
        role="switch"
        aria-checked={p.recordatorios}
        onClick={() => p.setRecordatorios(!p.recordatorios)}
      >
        <span className="ob-switch" />
        <span>
          <strong>Recordatorios por WhatsApp</strong>
          <small>Un mensajito cuando toque estudiar. Lo apagas cuando quieras.</small>
        </span>
      </motion.button>
    </motion.div>
  );
}

/* ── 8 · Listo ────────────────────────────────────────────────────────── */
function ReadyStep(p: { firstName: string; listo: string; foco: string; days: number | null }) {
  return (
    <motion.div className="ob-center" initial="hide" animate="show" variants={STAGGER}>
      <motion.div className="ob-final-pass" variants={RISE}>
        <div>
          <small>PILOTO</small>
          <strong>{p.firstName || "Piloto"}</strong>
          <div className="ob-pass-row">
            <span>
              <small>META</small>
              <b>{p.foco === "ciaac" ? "CIAAC" : "AEROLÍNEA"}</b>
            </span>
            <span>
              <small>EXAMEN</small>
              <b>{p.days !== null && p.days >= 0 ? `EN ${p.days} DÍAS` : "POR DEFINIR"}</b>
            </span>
            <span>
              <small>COPILOTO</small>
              <b>YARIS</b>
            </span>
          </div>
        </div>
        <motion.span
          className="ob-stamp"
          initial={{ scale: 1.8, opacity: 0, rotate: -30 }}
          animate={{ scale: 1, opacity: 1, rotate: -12 }}
          transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.55 }}
        >
          APROBADO
          <br />
          PARA DESPEGAR
        </motion.span>
      </motion.div>
      <motion.h1 variants={RISE}>
        {p.firstName ? `¡${p.firstName}, ` : "¡"}
        {p.listo === "con todo" ? "vamos con todo!" : `ya estás ${p.listo}!`}
      </motion.h1>
      <motion.p className="ob-lead" variants={RISE}>
        Ya sabes cómo funciona FlightPath. Antes de despegar, te presento a alguien que va a estar
        contigo en todo el viaje.
      </motion.p>
    </motion.div>
  );
}
