/**
 * Mini comercial de conversión (PRD §5.4): aparece cuando un estudiante con
 * suscripción básica intenta abrir una función bloqueada.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { Icon } from "@/components/ui/fp-icon";
import { getConfig, logUpgradeClick, logUpgradePrompt } from "@/lib/store";

const FONT = "'Manrope', system-ui, sans-serif";
const DISPLAY = "'Bricolage Grotesque', 'Manrope', sans-serif";
const INK = "#081A35";

const FLOATING = [
  { icon: "book", label: "Learning Paths" },
  { icon: "sim", label: "Simulador CIAAC" },
  { icon: "users", label: "Estudiemos Juntos" },
  { icon: "cards", label: "Flashcards" },
];

export interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  /** Qué función intentó abrir (ej. "Simulador CIAAC"). */
  feature: string;
  /** Por qué es útil / qué obtiene al desbloquear. */
  benefit?: string;
  userId?: string;
}

export function UpgradeModal({ open, onClose, feature, benefit, userId }: UpgradeModalProps) {
  const navigate = useNavigate();
  const [visible, setVisible] = useState(false);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (open) {
      setVisible(true);
      if (userId) logUpgradePrompt(userId, feature);
    } else {
      setVisible(false);
      setPaying(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const config = getConfig();

  /** Lleva a la landing de precios, donde vive la comparativa completa. */
  const goPrecios = (cta: string) => {
    if (userId) logUpgradeClick(userId, cta);
    onClose();
    navigate({ to: "/precios" });
  };

  /** Atajo al checkout embebido de Stripe para quien ya decidió. */
  const goCheckout = (cta: string) => {
    if (paying) return;
    setPaying(true);
    if (userId) logUpgradeClick(userId, cta);
    onClose();
    navigate({ to: "/dashboard/planes", search: { checkout: 1 } });
  };





  // En un portal sobre <body>: dentro de `.fd-shell` (isolation: isolate) la
  // burbuja de Yaris quedaba por encima del modal y tapaba «Ver planes».
  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 4000,
        background: "rgba(3,8,15,.72)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        // Con `align-items: center` una tarjeta más alta que la pantalla
        // (iPhone SE, Safari con barras) se recortaba arriba y abajo sin
        // poder desplazarse. `margin: auto` centra sólo cuando cabe.
        overflowY: "auto",
        overscrollBehavior: "contain",
        padding:
          "max(20px, env(safe-area-inset-top, 0px)) 20px max(20px, env(safe-area-inset-bottom, 0px))",
        fontFamily: FONT,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          margin: "auto",
          position: "relative",
          width: "min(520px, 100%)",
          background: "linear-gradient(180deg,#071326 0%,#050F22 100%)",
          borderRadius: 8,
          padding: "clamp(24px, 5vw, 40px)",
          textAlign: "center",
          boxShadow: "0 30px 80px rgba(0,0,0,.55)",
          transform: visible ? "translateY(0) scale(1)" : "translateY(16px) scale(.97)",
          opacity: visible ? 1 : 0,
          transition: "all .35s cubic-bezier(.2,.9,.3,1.2)",
        }}
      >
        {/* Tarjetas flotantes de funciones desbloqueables */}
        <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
          {FLOATING.map((f, i) => (
            <div
              key={f.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 999,
                background: "rgba(255,255,255,.05)",
                border: "1px solid rgba(199,160,82,.22)",
                fontSize: 12,
                fontWeight: 700,
                color: "#FFFFFF",
                animation: `fpFloat ${2.6 + i * 0.3}s ease-in-out ${i * 0.2}s infinite alternate`,
              }}
            >
              <Icon n={f.icon as never} size={13} color="#C7A052" />
              {f.label}
            </div>
          ))}
        </div>

        {/* Candado que se abre */}
        <div
          style={{
            width: 76,
            height: 76,
            margin: "0 auto 16px",
            borderRadius: "50%",
            background: "linear-gradient(135deg,#C7A052,#8A6A25)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 12px 30px rgba(199,160,82,.28)",
          }}
        >
          <Icon n="lock" size={34} color="#0B1220" />
        </div>

        <h2 style={{ fontFamily: DISPLAY, fontSize: "clamp(1.3rem, 4vw, 1.6rem)", color: "#FFFFFF", margin: "0 0 10px", fontWeight: 800 }}>
          ¿Listo para el siguiente nivel?
        </h2>
        <p style={{ color: "#B8C5DA", fontSize: 14.5, lineHeight: 1.6, margin: "0 0 6px" }}>
          <b style={{ color: "#FFFFFF" }}>{feature}</b> es parte de la experiencia completa de FlightPath.
          {benefit ? ` ${benefit}` : ""}
        </p>
        <p style={{ color: "#B8C5DA", fontSize: 14.5, lineHeight: 1.6, margin: "0 0 22px" }}>
          {config.mensajeConversion}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            onClick={() => goPrecios("Ver planes y precios")}
            style={{
              padding: "13px 20px",
              borderRadius: 6,
              border: "none",
              background: "linear-gradient(180deg,#C7A052,#8A6A25)",
              color: "#0B1220",
              fontWeight: 800,
              fontSize: 15,
              cursor: "pointer",
              fontFamily: FONT,
            }}
          >
            Ver planes y precios
          </button>
          <button
            onClick={() => goCheckout("Suscribirme ahora")}
            disabled={paying}

            style={{
              padding: "12px 20px",
              borderRadius: 6,
              border: "1px solid rgba(199,160,82,.45)",
              background: "rgba(255,255,255,.04)",
              color: "#FFFFFF",
              fontWeight: 700,
              fontSize: 14.5,
              cursor: "pointer",
              fontFamily: FONT,
            }}
          >
            {paying ? "Un momento…" : "Suscribirme ahora"}

          </button>
          <button
            onClick={onClose}
            style={{
              padding: "10px 20px",
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "#B8C5DA",
              fontWeight: 600,
              fontSize: 14,
              cursor: "pointer",
              fontFamily: FONT,
            }}
          >
            Volver
          </button>
        </div>

        <style>{`@keyframes fpFloat { from { transform: translateY(0); } to { transform: translateY(-6px); } }`}</style>
      </div>
    </div>,
    document.body,
  );
}
