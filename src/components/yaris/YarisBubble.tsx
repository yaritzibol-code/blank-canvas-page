/**
 * Burbuja de Yaris: siempre visible abajo a la derecha del dashboard.
 *
 * Fuera de los ejercicios Yaris es la ayuda general de FlightPath:
 *  - dudas de la plataforma ("¿qué es AON?", "¿cómo funcionan los FP?"),
 *  - soporte ("no me carga", "olvidé mi contraseña"),
 *  - "¿dónde está…?" → lanza el reflector (`YarisSpotlight`) y te lleva,
 *  - y cualquier duda académica, con la IA.
 *
 * Las preguntas de la plataforma se resuelven localmente con el mapa de
 * `@/lib/yaris-guide` (instantáneo, sin costo y también en plan gratis). Lo
 * que no está en el mapa va a la IA en modo `platformHelp`, que conoce el
 * mapa y puede pedir un recorrido con `[[guia:id]]`.
 */
import { sfx } from "@/lib/app-sfx";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ArrowUp, Compass, Lifebuoy, MapPin, Sparkle, X } from "@phosphor-icons/react";
import { YarisAvatar } from "@/components/shared/YarisAvatar";
import { setPresenceActivity } from "@/lib/presence";
import { canUseAI, logYarisUse, updateUser, type User } from "@/lib/store";
import { hasFreeLeft } from "@/lib/store/free-quota";
import { toHistory, useYarisStream } from "@/lib/yaris-ask";
import { sanitizeHtml, yarisToHtml } from "@/lib/yaris-format";
import {
  GUIDE_BY_ID,
  OPEN_YARIS_EVENT,
  matchGuide,
  startGuide,
  type Guide,
} from "@/lib/yaris-guide";
import {
  actionLabel,
  extractActions,
  matchAonRequest,
  requestAonOpen,
  type YarisAction,
} from "@/lib/yaris-actions";
import { buildYarisSnapshot, currentPageContext } from "@/lib/yaris-snapshot";
import { YarisFace } from "./YarisFace";
import { YarisTransmission } from "./YarisTransmission";
import type { YarisEmotion } from "@/lib/yaris-emotion";
import "./yaris.css";

type Msg = {
  from: "yaris" | "user";
  /** HTML saneado para Yaris; texto plano para la persona. */
  text: string;
  guide?: Guide | null;
  /** Acciones que Yaris propone (abrir ejercicio, ir a pantalla, ajustes). */
  actions?: YarisAction[];
  streaming?: boolean;
  /** Mensaje creado aquí (no por la IA): no se manda como turno del modelo. */
  local?: boolean;
};

const QUICK_GUIDES = ["rtari", "aon", "banco", "rutas", "biblioteca", "fp"];
const QUICK_QUESTIONS = [
  "¿Por dónde empiezo?",
  "¿Cómo funcionan los ejercicios?",
  "¿Qué son los Flight Points?",
  "Tengo un problema con la plataforma",
];

export function YarisBubble({
  user,
  hidden = false,
  open,
  onOpenChange,
}: {
  user: User | null;
  /** Oculta la burbuja (ejercicios a pantalla completa). El panel sigue abriendo. */
  hidden?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);
  // Expresión de Yaris en la cabecera: cada cambio reproduce su video una vez.
  const [mood, setMood] = useState<{ e: YarisEmotion; k: number }>({ e: "sonrie", k: 0 });
  const feel = (e: YarisEmotion) => setMood((m) => ({ e, k: m.k + 1 }));
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const streamYaris = useYarisStream();
  const firstName = (user?.nombre ?? "").trim().split(/\s+/)[0] ?? "";

  // Pequeño "¿Te ayudo?" la primera vez que alguien ve la burbuja.
  useEffect(() => {
    if (!user) return;
    const key = `fp.yaris.hint.${user.id}`;
    try {
      if (localStorage.getItem(key)) return;
      const t = window.setTimeout(() => {
        setHint(true);
        localStorage.setItem(key, "1");
      }, 2500);
      const off = window.setTimeout(() => setHint(false), 11000);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(off);
      };
    } catch {
      /* almacenamiento restringido */
    }
  }, [user]);

  // Abrir desde cualquier lugar (intro, footer, otras pantallas).
  useEffect(() => {
    const onOpen = (e: Event) => {
      onOpenChange(true);
      const prompt = (e as CustomEvent<string | null>).detail;
      if (prompt) window.setTimeout(() => void send(prompt), 250);
    };
    window.addEventListener(OPEN_YARIS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_YARIS_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    setHint(false);
    // Al abrir saluda; si ya hay conversación, vuelve a reposo.
    feel(messagesRef.current.length ? "neutra" : "sonrie");
    setPresenceActivity("Chateando con Yaris · Ayuda");
    if (user) logYarisUse(user.id, "Ayuda general");
    const t = window.setTimeout(() => inputRef.current?.focus(), 320);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      setPresenceActivity(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const say = (text: string, guide?: Guide | null) => {
    setMessages((m) => [...m, { from: "yaris", text, guide: guide ?? null, local: true }]);
    sfx.message();
  };

  const takeMe = (guide: Guide) => {
    onOpenChange(false);
    window.setTimeout(() => startGuide(guide.id), 260);
  };

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  /** Ejecuta una acción de Yaris. Solo existen las de `yaris-actions`. */
  const runAction = (a: YarisAction) => {
    switch (a.kind) {
      case "guia":
        takeMe(a.guide);
        return;
      case "aon":
        onOpenChange(false);
        requestAonOpen({ exercise: a.exercise, mode: a.mode });
        if (!location.pathname.startsWith("/dashboard/aon"))
          void navigate({ to: "/dashboard/aon" });
        return;
      case "ir":
        onOpenChange(false);
        void navigate({ to: a.path as "/dashboard" });
        return;
      case "tono":
        if (user) updateUser(user.id, { yarisTono: a.value });
        say(
          `Listo, desde ahora te hablo en tono <b>${a.value === "amiga" ? "Amiga Yaris" : a.value}</b>.`,
        );
        return;
      case "largo":
        if (user) updateUser(user.id, { yarisLargo: a.value });
        say(`Hecho: mis respuestas serán <b>${a.value}s</b>.`);
        return;
    }
  };

  async function send(raw?: string) {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    setInput("");
    const withUser: Msg[] = [...messagesRef.current, { from: "user", text }];
    setMessages(withUser);

    // 1) Atajo directo: «ábreme la práctica de Memoria».
    const direct = matchAonRequest(text);
    if (direct) {
      feel("guina");
      say(`¡Va! Te abro <b>${actionLabel(direct).replace(/^Abrir /, "")}</b>. 👇`);
      window.setTimeout(() => runAction(direct), 1100);
      return;
    }

    // 2) Mapa local de la plataforma.
    const hit = matchGuide(text);
    if (hit?.kind === "guide") {
      feel(hit.navigate ? "guina" : "explica");
      if (hit.navigate) {
        say(`${hit.guide.answer}<br/><br/>Te llevo ahora mismo y te lo señalo. 👇`, hit.guide);
        window.setTimeout(() => takeMe(hit.guide), 1300);
      } else {
        say(hit.guide.answer, hit.guide);
      }
      return;
    }
    if (hit?.kind === "topic") {
      feel("explica");
      say(hit.topic.answer, hit.topic.guide ? GUIDE_BY_ID.get(hit.topic.guide) : null);
      return;
    }

    // 2) Sin IA disponible: respuesta honesta con atajos.
    if (!canUseAI(user) && !hasFreeLeft(user, "yaris")) {
      feel("neutra");
      say(
        "Eso no lo tengo en mi mapa de la plataforma. Prueba preguntándome por una sección (por ejemplo <b>“¿dónde está el RTARI?”</b>) o toca uno de los atajos de abajo. Para dudas de temas del examen sin límite, con <b>FlightPath Pro</b> te respondo con IA.",
      );
      return;
    }

    // 3) IA en modo ayuda de la plataforma.
    setBusy(true);
    feel("piensa");
    let felt: YarisEmotion | null = null;
    let slot = -1;
    setMessages((m) => {
      slot = m.length;
      return [...m, { from: "yaris", text: "", streaming: true }];
    });
    try {
      const history = toHistory(
        withUser
          .filter((m) => !m.local || m.from === "user")
          .map((m) => ({ text: m.text, fromUser: m.from === "user" })),
      );
      let plain = "";
      const answer = await streamYaris({
        history,
        ctx: {
          materiaName: "Ayuda de la plataforma FlightPath",
          platformHelp: true,
          userSnapshot: buildYarisSnapshot(user, queryClient),
          pageContext: currentPageContext(),
        },
        onEmotion: (e) => {
          felt = e;
          feel(e);
        },
        onDelta: (chunk) => {
          plain += chunk;
          const html = extractActions(yarisToHtml(plain)).html;
          setMessages((m) => {
            const copy = [...m];
            if (copy[slot]) copy[slot] = { ...copy[slot], text: html, streaming: true };
            return copy;
          });
        },
      });
      if (!felt) feel(answer.emotion ?? "explica");
      const { html, actions } = extractActions(answer.text);
      setMessages((m) => {
        const copy = [...m];
        if (copy[slot]) copy[slot] = { from: "yaris", text: html, actions };
        return copy;
      });
      // Si la persona pidió que lo hiciera («ábreme…», «llévame…»), Yaris lo hace sola.
      const auto = actions.find((x) => x.auto);
      if (auto) window.setTimeout(() => runAction(auto), 1500);
    } finally {
      setBusy(false);
    }
  }

  // `send` se llama desde eventos con cierres viejos: lee siempre lo último.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const empty = messages.length === 0;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {!hidden && !open && (
          <motion.div
            className="yb-dock"
            initial={{ opacity: 0, y: 20, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.8 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
          >
            <AnimatePresence>
              {hint && (
                <motion.button
                  className="yb-hint"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  onClick={() => onOpenChange(true)}
                >
                  ¿Te ayudo a encontrar algo?
                </motion.button>
              )}
            </AnimatePresence>
            <button
              className="yb-fab ytx-fab-host"
              data-yaris-bubble
              aria-label="Abrir ayuda de Yaris"
              onClick={() => onOpenChange(true)}
            >
              <span className="yb-fab-halo" aria-hidden="true" />
              <YarisTransmission variant="compact">
                <YarisAvatar size={54} />
              </YarisTransmission>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="yb-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => onOpenChange(false)}
            />
            <motion.aside
              className="yb-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Chat con Yaris"
              initial={{ opacity: 0, y: 30, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
            >
              <header className="yb-head">
                <YarisTransmission emotion={mood.e} playKey={mood.k} className="yb-head-art">
                  <YarisFace emotion={mood.e} playKey={mood.k} />
                </YarisTransmission>
                <div>
                  <small>
                    <i /> EN LÍNEA · AYUDA FLIGHTPATH
                  </small>
                  <strong>Yaris</strong>
                  <span>Tu copiloto para todo en la plataforma</span>
                </div>
                <button
                  className="yb-close"
                  onClick={() => onOpenChange(false)}
                  aria-label="Cerrar chat"
                >
                  <X size={20} />
                </button>
              </header>

              <div className="yb-list" ref={listRef}>
                <div className="yb-msg is-yaris">
                  <div>
                    {firstName ? `¡Hola, ${firstName}! ` : "¡Hola! "}
                    Pregúntame <b>lo que sea</b>: dónde está algo, cómo funciona un ejercicio, un
                    tema del examen o si algo no te funciona. Si me pides que te lleve, te lo señalo
                    en pantalla.
                  </div>
                </div>

                {empty && (
                  <motion.div
                    className="yb-quick"
                    initial="hide"
                    animate="show"
                    variants={{
                      show: { transition: { staggerChildren: 0.05, delayChildren: 0.15 } },
                    }}
                  >
                    <p>
                      <MapPin size={14} weight="fill" /> LLÉVAME A…
                    </p>
                    <div className="yb-chips">
                      {QUICK_GUIDES.map((id) => {
                        const g = GUIDE_BY_ID.get(id)!;
                        return (
                          <motion.button
                            key={id}
                            variants={{ hide: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                            onClick={() => takeMe(g)}
                          >
                            <Compass size={15} weight="duotone" />
                            {g.label}
                          </motion.button>
                        );
                      })}
                    </div>
                    <p>
                      <Lifebuoy size={14} weight="fill" /> PREGUNTAS FRECUENTES
                    </p>
                    <div className="yb-faq">
                      {QUICK_QUESTIONS.map((q) => (
                        <motion.button
                          key={q}
                          variants={{ hide: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                          onClick={() => void send(q)}
                        >
                          {q}
                        </motion.button>
                      ))}
                    </div>
                  </motion.div>
                )}

                {messages.map((m, i) =>
                  m.from === "user" ? (
                    <div key={i} className="yb-msg is-user">
                      <div>{m.text}</div>
                    </div>
                  ) : (
                    <motion.div
                      key={i}
                      className="yb-msg is-yaris"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <div>
                        {m.text ? (
                          <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(m.text) }} />
                        ) : (
                          <span className="yb-typing" aria-label="Yaris está escribiendo">
                            <i />
                            <i />
                            <i />
                          </span>
                        )}
                        {m.streaming && m.text && (
                          <span className="yaris-caret" aria-hidden="true" />
                        )}
                        {m.guide && !m.streaming && (
                          <button className="yb-take" onClick={() => takeMe(m.guide!)}>
                            <MapPin size={16} weight="fill" />
                            Muéstrame dónde está {m.guide.label}
                          </button>
                        )}
                        {!m.streaming &&
                          m.actions?.map((a, k) => (
                            <button key={k} className="yb-take" onClick={() => runAction(a)}>
                              <MapPin size={16} weight="fill" />
                              {actionLabel(a)}
                            </button>
                          ))}
                      </div>
                    </motion.div>
                  ),
                )}
              </div>

              {!empty && (
                <div className="yb-strip">
                  {QUICK_GUIDES.slice(0, 4).map((id) => {
                    const g = GUIDE_BY_ID.get(id)!;
                    return (
                      <button key={id} onClick={() => takeMe(g)}>
                        <MapPin size={12} weight="fill" /> {g.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <form
                className="yb-input"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Ej. ¿Cómo veo el RTARI?"
                  aria-label="Escribe tu pregunta para Yaris"
                />
                <button type="submit" disabled={!input.trim() || busy} aria-label="Enviar">
                  {busy ? (
                    <Sparkle size={18} weight="fill" className="yb-spin" />
                  ) : (
                    <ArrowUp size={18} weight="bold" />
                  )}
                </button>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
