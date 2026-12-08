import { setPresenceActivity } from "@/lib/presence";
/**
 * Panel lateral de chat con Yaris (tutora académica) — se abre desde el
 * sidebar del dashboard. Usa Lovable AI Gateway (Gemini) mediante el
 * server function `yarisAiChat`, con un fallback determinista si algo falla.
 */
import { useEffect, useRef, useState } from "react";
import { YarisFace } from "@/components/yaris/YarisFace";
import { YarisTransmission } from "@/components/yaris/YarisTransmission";
import type { YarisEmotion } from "@/lib/yaris-emotion";
import { Icon } from "@/components/ui/fp-icon";
import { canUseAI, logYarisUse } from "@/lib/store";
import { hasFreeLeft } from "@/lib/store/free-quota";
import { UpgradeModal } from "@/components/shared/UpgradeModal";

import { useYarisStream, toHistory } from "@/lib/yaris-ask";
import { yarisToHtml, sanitizeHtml } from "@/lib/yaris-format";
import type { User, YarisContext } from "@/lib/store";



const FONT = "'Manrope', system-ui, sans-serif";
const DISPLAY = "'Bricolage Grotesque', 'Manrope', sans-serif";
const INK = "#081A35";

interface Msg {
  from: "yaris" | "user";
  text: string;
  cite?: string | null;
  /** true mientras el modelo sigue escribiendo este mensaje. */
  streaming?: boolean;
}

export function YarisChatModal({
  open,
  onClose,
  user,
  seccion = "Global",
  context,
}: {
  open: boolean;
  onClose: () => void;
  user: User | null;
  seccion?: string;
  context?: YarisContext;
}) {
  const [visible, setVisible] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const streamYaris = useYarisStream();
  const [mood, setMood] = useState<{ e: YarisEmotion; k: number }>({ e: "sonrie", k: 0 });
  const feel = (e: YarisEmotion) => setMood((m) => ({ e, k: m.k + 1 }));

  // Presencia en vivo para el panel admin.
  useEffect(() => {
    if (!open) return;
    setPresenceActivity(`Chateando con Yaris · ${seccion}`);
    return () => setPresenceActivity(null);
  }, [open, seccion]);



  useEffect(() => {
    if (open) {
      setVisible(true);
      feel(messages.length > 1 ? "neutra" : "sonrie");
      if (user) logYarisUse(user.id, seccion);
      setMessages((prev) =>
        prev.length === 0
          ? [
              {
                from: "yaris",
                // Todos los mensajes viajan ya como HTML saneado.
                text: yarisToHtml(
                  "Estoy aquí para tus dudas académicas. Cuéntame qué tema o pregunta te está costando y lo desarmamos juntas, paso a paso.",
                ),
                cite: null,
              },
            ]
          : prev,
      );
    } else {
      setVisible(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, typing]);

  if (!open) return null;

  // Yaris con IA es una función Pro: con plan Básica el panel no conversa,
  // muestra el popup de suscripción que lleva a la página de precios.
  if (!canUseAI(user) && !hasFreeLeft(user, "yaris")) {
    return (
      <UpgradeModal
        open
        onClose={onClose}
        feature="Yaris con IA"
        benefit="Con Pro puedes conversar con ella, pedirle que te explique un tema y practicar sin límites."
        {...(user ? { userId: user.id } : {})}
      />
    );
  }

  const send = async () => {
    const text = input.trim();
    if (!text || typing) return;
    const nextUserMsgs: Msg[] = [...messages, { from: "user", text }];
    setMessages(nextUserMsgs);
    setInput("");

    setTyping(true);
    feel("piensa");
    let felt = false;
    try {
      // Se omite el saludo local: no es un turno del modelo.
      const history = toHistory(
        nextUserMsgs.slice(1).map((m) => ({ text: m.text, fromUser: m.from === "user" })),
      );
      // Se reserva el mensaje y se rellena con cada fragmento: la respuesta se
      // ve escribirse en vez de aparecer de golpe al final.
      let slot = -1;
      setMessages((m) => {
        slot = m.length;
        return [...m, { from: "yaris" as const, text: "", streaming: true }];
      });
      let plain = "";
      const answer = await streamYaris({
        history,
        ctx: { materiaName: seccion, ...context },
        onEmotion: (e) => {
          felt = true;
          feel(e);
        },
        onDelta: (chunk) => {
          plain += chunk;
          const html = yarisToHtml(plain);
          setMessages((m) => {
            const copy = [...m];
            if (copy[slot]) copy[slot] = { ...copy[slot], text: html, streaming: true };
            return copy;
          });
        },
      });
      if (!felt) feel(answer.emotion ?? "explica");
      setMessages((m) => {
        const copy = [...m];
        if (copy[slot]) copy[slot] = { from: "yaris", text: answer.text, cite: answer.cite };
        return copy;
      });
    } finally {
      setTyping(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 4000, background: "rgba(3,8,15,.62)", fontFamily: FONT }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(400px, 100vw)",
          background: "linear-gradient(180deg,#071326 0%,#050F22 100%)",
          borderLeft: "1px solid rgba(199,160,82,.35)",
          boxShadow: "-16px 0 48px rgba(8,26,53,.28)",
          display: "flex",
          flexDirection: "column",
          transform: visible ? "translateX(0)" : "translateX(100%)",
          transition: "transform .3s ease",
        }}
      >
        {/* Header */}
        <div style={{ background: "rgba(5,15,34,.92)", borderBottom: "1px solid rgba(199,160,82,.28)", color: "white", padding: "16px 18px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <YarisTransmission emotion={mood.e} playKey={mood.k} size={64}>
            <YarisFace emotion={mood.e} playKey={mood.k} />
          </YarisTransmission>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: DISPLAY, fontSize: ".98rem", fontWeight: 700, letterSpacing: "-0.01em" }}>Yaris IA</div>
            <div style={{ fontSize: ".7rem", opacity: 0.7 }}>Tutora académica</div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar chat"
            style={{ background: "none", border: "none", color: "rgba(255,255,255,.7)", cursor: "pointer", fontSize: "1.4rem", lineHeight: 1, padding: 4, fontFamily: FONT }}
          >
            ×
          </button>
        </div>

        {/* Mensajes */}
        <div
          ref={listRef}
          style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 10, background: "rgba(255,255,255,.03)" }}
        >
          {messages.map((m, i) =>
            m.from === "yaris" ? (
              <div
                key={i}
                style={{
                  maxWidth: "88%", alignSelf: "flex-start",
                  background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.12)",
                  borderRadius: "12px 12px 12px 4px", padding: "10px 14px",
                  fontSize: ".85rem", color: "#FFFFFF", lineHeight: 1.5,
                  boxShadow: "0 2px 8px rgba(22,61,112,.05)",
                }}
              >
                {/* `m.text` ya viene como HTML saneado (de `useYarisStream`
                    o del respaldo): convertirlo otra vez anidaba envoltorios. */}
                <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(m.text) }} />
                {m.streaming && <span className="yaris-caret" aria-hidden="true" />}
                {m.cite && (
                  <div style={{ marginTop: 6, fontSize: ".72rem", color: "#93A4BF" }}>Fuente: {m.cite}</div>
                )}
              </div>
            ) : (
              <div
                key={i}
                style={{
                  maxWidth: "88%", alignSelf: "flex-end",
                  background: "linear-gradient(180deg,#C7A052,#8A6A25)", color: "#0B1220",
                  borderRadius: "12px 12px 4px 12px", padding: "10px 14px",
                  fontSize: ".85rem", lineHeight: 1.5,
                }}
              >
                {m.text}
              </div>
            ),
          )}
          {typing && (
            <div style={{ alignSelf: "flex-start", fontSize: ".78rem", color: "#93A4BF", fontStyle: "italic", padding: "2px 6px" }}>
              Yaris está escribiendo...
            </div>
          )}
        </div>

        {/* Input */}
        <div style={{ padding: 14, borderTop: "1px solid rgba(255,255,255,.12)", display: "flex", gap: 8, flexShrink: 0, background: "rgba(255,255,255,.04)" }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
            placeholder="Escribe tu duda académica..."
            style={{
              flex: 1, padding: "10px 14px",
              border: "1.5px solid rgba(255,255,255,.12)", borderRadius: 6,
              fontSize: ".85rem", fontFamily: FONT, color: "#FFFFFF",
              outline: "none", background: "rgba(255,255,255,.06)",
            }}
            onFocus={(e) => (e.target.style.borderColor = "#C7A052")}
            onBlur={(e) => (e.target.style.borderColor = "rgba(255,255,255,.12)")}
          />
          <button
            onClick={() => void send()}
            disabled={!input.trim() || typing}
            style={{
              padding: "0 16px",
              background: input.trim() && !typing ? "linear-gradient(180deg,#C7A052,#8A6A25)" : "rgba(255,255,255,.12)",
              color: "#0B1220", border: "none", borderRadius: 6,
              cursor: input.trim() && !typing ? "pointer" : "not-allowed",
              display: "flex", alignItems: "center", gap: 6,
              fontWeight: 700, fontSize: ".82rem", fontFamily: FONT,
            }}
          >
            <Icon n="send" size={15} /> Enviar
          </button>
        </div>
      </div>
    </div>
  );
}
