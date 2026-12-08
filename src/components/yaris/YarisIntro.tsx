/**
 * Presentación de la nueva Yaris, de cuerpo completo.
 *
 * Aparece al terminar el onboarding (y una sola vez a quien ya lo había
 * hecho, para estrenar a la nueva Yaris). Explica en 4 líneas qué puede hacer,
 * enseña con una mini demo animada cómo se le pregunta y deja probar el
 * reflector en vivo ("Llévame al RTARI").
 *
 * Yaris aparece en video y va pasando por sus 6 expresiones (`public/yaris/`).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ChatCircleDots, Lifebuoy, MapPin, Student, X } from "@phosphor-icons/react";
import { YarisAvatar } from "@/components/shared/YarisAvatar";
import { startGuide } from "@/lib/yaris-guide";
import { introKey } from "./yaris-assets";
import { YarisFace } from "./YarisFace";
import { YarisTransmission } from "./YarisTransmission";
import type { YarisEmotion } from "@/lib/yaris-emotion";

/** En la presentación Yaris va mostrando sus expresiones, una tras otra. */
const INTRO_MOODS: YarisEmotion[] = [
  "sonrie",
  "explica",
  "guina",
  "piensa",
  "determinada",
  "neutra",
];
import "./yaris.css";

const POWERS = [
  {
    icon: MapPin,
    title: "Te llevo a donde quieras",
    text: "Pídeme “¿dónde está AON?” y te lo señalo en pantalla.",
  },
  {
    icon: Student,
    title: "Te explico cualquier tema",
    text: "Del examen CIAAC, de aerolínea o de inglés.",
  },
  {
    icon: ChatCircleDots,
    title: "Te enseño cada ejercicio",
    text: "Cómo se juega, cómo se contesta y cómo subir puntos.",
  },
  {
    icon: Lifebuoy,
    title: "Te ayudo si algo falla",
    text: "Cualquier problema con la plataforma, me dices.",
  },
];

const DEMO_Q = "¿Cómo veo el RTARI?";
const DEMO_A = "¡Fácil! Está en Aptitudes → Inglés. Te llevo y te lo señalo. 👇";

export function YarisIntro({
  userId,
  firstName,
  onClose,
}: {
  userId: string;
  firstName?: string;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [answer, setAnswer] = useState(false);
  const [moodIdx, setMoodIdx] = useState(0);

  // Mini demo: la pregunta se escribe sola y Yaris contesta.
  useEffect(() => {
    let i = 0;
    let t: number;
    const start = window.setTimeout(function type() {
      i += 1;
      setTyped(DEMO_Q.slice(0, i));
      if (i < DEMO_Q.length) t = window.setTimeout(type, 55);
      else t = window.setTimeout(() => setAnswer(true), 500);
    }, 1500);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(t);
    };
  }, []);

  const close = (then?: () => void) => {
    try {
      localStorage.setItem(introKey(userId), "1");
    } catch {
      /* sin almacenamiento: se volverá a mostrar */
    }
    onClose();
    if (then) window.setTimeout(then, 320);
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      <motion.div
        className="yi-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="yi-title"
      >
        <motion.div
          className="yi-card"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 180, damping: 24, delay: 0.1 }}
        >
          <button
            className="yi-x"
            onClick={() => close()}
            aria-label="Cerrar presentación de Yaris"
          >
            <X size={20} />
          </button>

          <div className="yi-stage" aria-hidden="true">
            <span className="yi-halo" />
            <span className="yi-rings" />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className="yi-spark"
                style={
                  {
                    "--i": i,
                    left: `${[14, 80, 22, 70, 10, 86][i]}%`,
                    top: `${[20, 16, 46, 38, 66, 58][i]}%`,
                  } as React.CSSProperties
                }
              />
            ))}
            <motion.div
              className="yi-yaris-face ytx-host"
              /* Aparece dentro del escenario (antes subía 120 px desde abajo y el borde del
                 escenario la cortaba durante la entrada). */
              initial={{ y: 28, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 140, damping: 18, delay: 0.25 }}
            >
              <YarisTransmission
                emotion={INTRO_MOODS[moodIdx % INTRO_MOODS.length]}
                playKey={moodIdx}
                delay={0.35}
              >
                <YarisFace
                  emotion={INTRO_MOODS[moodIdx % INTRO_MOODS.length]}
                  playKey={moodIdx}
                  onEnded={() => window.setTimeout(() => setMoodIdx((i) => i + 1), 900)}
                />
              </YarisTransmission>
            </motion.div>
            <motion.span
              className="yi-badge"
              initial={{ scale: 0, rotate: -12 }}
              animate={{ scale: 1, rotate: -6 }}
              transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.9 }}
            >
              ¡NUEVA!
            </motion.span>
          </div>

          <div className="yi-copy">
            <motion.p
              className="yi-eyebrow"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
            >
              TU COPILOTO · SIEMPRE A BORDO
            </motion.p>
            <motion.h2
              id="yi-title"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45 }}
            >
              {firstName ? `${firstName}, soy Yaris.` : "Hola, soy Yaris."}
              <br />
              <em>Voy a estar contigo en todo.</em>
            </motion.h2>
            <motion.p
              className="yi-lead"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
            >
              Cualquier duda, cualquier cosa que no encuentres o cualquier problema con la
              plataforma: me preguntas y lo resolvemos juntos.
            </motion.p>

            <motion.ul
              className="yi-powers"
              initial="hide"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.09, delayChildren: 0.7 } } }}
            >
              {POWERS.map((p) => (
                <motion.li
                  key={p.title}
                  variants={{ hide: { opacity: 0, x: 18 }, show: { opacity: 1, x: 0 } }}
                >
                  <span>
                    <p.icon size={20} weight="duotone" />
                  </span>
                  <div>
                    <strong>{p.title}</strong>
                    <small>{p.text}</small>
                  </div>
                </motion.li>
              ))}
            </motion.ul>

            <div className="yi-demo" aria-label="Ejemplo de conversación con Yaris">
              <div className="yi-demo-q">
                {typed}
                {!answer && <span className="yi-cursor" />}
              </div>
              <AnimatePresence>
                {answer && (
                  <motion.div
                    className="yi-demo-a"
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                  >
                    <YarisTransmission variant="compact" size={26} live={false}>
                      <YarisAvatar size={26} />
                    </YarisTransmission>
                    <span>{DEMO_A}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="yi-actions">
              <button className="yi-primary" onClick={() => close(() => startGuide("rtari"))}>
                <MapPin size={18} weight="fill" />
                Pruébalo: llévame al RTARI
              </button>
              <button className="yi-ghost" onClick={() => close(() => startGuide("yaris"))}>
                Entendido, ¡a volar!
              </button>
            </div>
            <p className="yi-where">
              Me encuentras siempre en la burbuja de <b>abajo a la derecha</b>.
            </p>
          </div>
        </motion.div>
      </motion.div>
    </MotionConfig>,
    document.body,
  );
}
