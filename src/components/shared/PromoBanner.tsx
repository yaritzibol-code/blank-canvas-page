/**
 * Banner de la promoción "FlightPath sin costo de inscripción" (Black Friday ·
 * Cyber Monday · nueva convocatoria de Aeroméxico) y su modal «Ver detalles».
 *
 * Sólo aparece mientras la promoción está vigente (`isEnrollmentWaived()`).
 * Muestra una cuenta regresiva hasta `ENROLLMENT_WAIVER_UNTIL` (12 de
 * diciembre, 23:59:59 CDMX) y se oculta sola al llegar a cero, sin recargar.
 * El contador se pinta con un marcador fijo en el servidor y empieza a correr
 * tras hidratar. Los textos salen de `ENROLLMENT_PROMO` para que banner, modal
 * y precios digan lo mismo.
 *
 * Se puede cerrar por sesión (mismo patrón que `DataSyncBanner`), con el
 * almacenamiento siempre dentro de try/catch. El modal usa el Dialog de Radix:
 * atrapa el foco, cierra con Esc y devuelve el foco al botón que lo abrió.
 */
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  ENROLLMENT_PROMO,
  PRO_ANNUAL_FALLBACK,
  PRO_MONTHLY_FALLBACK,
  PRO_SETUP_FALLBACK,
  enrollmentWaiverEndMs,
  formatPriceWithInterval,
  type PlanPrice,
} from "@/lib/pricing";
import { isPaid, useSessionUser } from "@/lib/store";
import {
  useCountdown,
  useEnrollmentWaived,
  type CountdownParts,
} from "@/lib/use-enrollment-waiver";

const FONT = "'Manrope', system-ui, sans-serif";
const DISPLAY = "'Bricolage Grotesque', 'Manrope', sans-serif";
const INK = "#081A35";
const GOLD = "#C7A052";
const GOLD_SOFT = "#F0DCAE";
const BRAND = "#7A5C1E";

const DISMISS_KEY = "fp:promo-inscripcion-dismissed";

function leerCerrado(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function guardarCerrado() {
  try {
    sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* sin almacenamiento: se cierra sólo en esta vista */
  }
}

const mxn = (n: number) => `$${n.toLocaleString("es-MX")}`;
const dos = (n: number) => String(n).padStart(2, "0");

/**
 * Cuenta regresiva (días · horas · min · seg). Sin `parts` (SSR y primer
 * render del cliente) pinta guiones con el mismo ancho: no hay salto ni
 * diferencia de hidratación.
 */
function Countdown({ parts, size = "sm" }: { parts: CountdownParts | null; size?: "sm" | "lg" }) {
  const lg = size === "lg";
  const celdas: Array<[string, string]> = [
    [parts ? String(parts.dias) : "--", lg ? "días" : "d"],
    [parts ? dos(parts.horas) : "--", lg ? "horas" : "h"],
    [parts ? dos(parts.minutos) : "--", "min"],
    [parts ? dos(parts.segundos) : "--", lg ? "seg" : "s"],
  ];
  const texto = parts
    ? `${parts.dias} días, ${parts.horas} horas, ${parts.minutos} minutos`
    : "calculando";
  return (
    <span
      className={`fp-cd fp-cd--${size}`}
      role="timer"
      aria-label={`${ENROLLMENT_PROMO.countdownLabel} ${texto}`}
      style={{ display: "inline-flex", alignItems: "stretch", gap: lg ? 8 : 4 }}
    >
      {celdas.map(([n, u], i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{
            display: "inline-flex",
            flexDirection: lg ? "column" : "row",
            alignItems: lg ? "center" : "baseline",
            justifyContent: "center",
            gap: lg ? 2 : 2,
            minWidth: lg ? 62 : 38,
            padding: lg ? "8px 6px" : "3px 6px",
            borderRadius: lg ? 10 : 6,
            background: "rgba(255,255,255,.08)",
            border: "1px solid rgba(199,160,82,.35)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <b
            style={{
              fontFamily: DISPLAY,
              fontSize: lg ? "1.5rem" : 13,
              fontWeight: 800,
              color: "#fff",
              lineHeight: 1.1,
            }}
          >
            {n}
          </b>
          <small
            style={{
              fontSize: lg ? 10.5 : 10,
              fontWeight: 700,
              color: GOLD_SOFT,
              textTransform: lg ? "uppercase" : "none",
              letterSpacing: lg ? ".08em" : 0,
            }}
          >
            {u}
          </small>
        </span>
      ))}
    </span>
  );
}

export interface PromoPrices {
  monthly?: PlanPrice;
  annual?: PlanPrice;
  /** Inscripción regular (la que se muestra tachada). */
  setup?: PlanPrice;
}

/**
 * Tira delgada con la promoción y el botón «Ver detalles».
 *
 * - `variant="strip"`: de lado a lado, para la parte superior de las páginas
 *   públicas (va antes del `Nav`).
 * - `variant="card"`: con bordes redondeados, dentro del contenido del panel.
 *
 * `onCta` sustituye la navegación del botón «Quiero entrar» (p. ej. en
 * /dashboard/planes abre el checkout directamente).
 */
export function PromoBanner({
  variant = "strip",
  prices,
  onCta,
  dismissible = true,
  belowFixedNav = false,
  style,
}: {
  variant?: "strip" | "card";
  prices?: PromoPrices;
  onCta?: () => void;
  dismissible?: boolean;
  /**
   * Para páginas cuyo `Nav` es fijo (el home): la tira se coloca justo debajo
   * de la barra en vez de taparla.
   */
  belowFixedNav?: boolean;
  style?: CSSProperties;
}) {
  const [cerrado, setCerrado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const vigente = useEnrollmentWaived();
  const cuenta = useCountdown(enrollmentWaiverEndMs());

  // Se lee tras hidratar: sessionStorage no existe durante el SSR.
  useEffect(() => {
    if (dismissible && leerCerrado()) setCerrado(true);
  }, [dismissible]);

  // Al llegar a cero se oculta solo (el hook de vigencia cambia en vivo).
  if (!vigente || cerrado || (cuenta && cuenta.ms <= 0)) return null;

  const strip = variant === "strip";

  const cerrar = () => {
    setCerrado(true);
    guardarCerrado();
  };

  return (
    <>
      <style>{PROMO_CSS}</style>
      <aside
        className={`fp-promo fp-promo--${variant}${belowFixedNav ? " fp-promo--below-nav" : ""}`}
        aria-label={`${ENROLLMENT_PROMO.eyebrow}: ${ENROLLMENT_PROMO.title}`}
        style={{
          position: "relative",
          fontFamily: FONT,
          color: "#fff",
          background: `linear-gradient(90deg, ${INK} 0%, #0F2A52 55%, #3A2C10 100%)`,
          borderBottom: strip ? `1px solid rgba(199,160,82,.45)` : undefined,
          border: strip ? undefined : `1px solid rgba(199,160,82,.45)`,
          borderRadius: strip ? 0 : "var(--fd-radius, 14px)",
          boxShadow: strip ? undefined : "0 10px 28px rgba(8,26,53,.16)",
          overflow: "hidden",
          // Debajo de un Nav fijo la tira no debe taparlo al hacer scroll.
          zIndex: belowFixedNav ? 0 : strip ? 41 : undefined,
          ...style,
        }}
      >
        <div className="fp-promo-shine" aria-hidden="true" />
        <div
          className="fp-promo-in"
          style={{
            position: "relative",
            maxWidth: strip ? 1248 : undefined,
            margin: "0 auto",
            padding: strip ? "8px 48px 8px 16px" : "12px 48px 12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px 12px",
            flexWrap: "wrap",
            minHeight: 44,
          }}
        >
          <span
            className="fp-promo-pill"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "3px 9px",
              borderRadius: 999,
              background: GOLD,
              color: INK,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: ".08em",
              textTransform: "uppercase",
              whiteSpace: "nowrap",
            }}
          >
            <Icon n="star" size={12} sw={2.2} />
            {ENROLLMENT_PROMO.eyebrow}
          </span>
          <span
            className="fp-promo-motivos"
            style={{ fontSize: 12.5, color: GOLD_SOFT, fontWeight: 600 }}
          >
            <span
              className="fp-promo-eyebrow-m"
              style={{ display: "none", fontWeight: 800, color: GOLD }}
            >
              {ENROLLMENT_PROMO.eyebrow} ·{" "}
            </span>
            {ENROLLMENT_PROMO.motivos.join(" · ")}
          </span>
          <strong style={{ fontSize: 14, fontWeight: 800, letterSpacing: ".01em" }}>
            <span className="fp-promo-dash" aria-hidden="true">
              —{" "}
            </span>
            {ENROLLMENT_PROMO.title}
          </strong>
          {enrollmentWaiverEndMs() !== null && (
            <span
              className="fp-promo-timer"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <span
                className="fp-promo-timer-label"
                style={{ fontSize: 11.5, fontWeight: 700, color: GOLD_SOFT, whiteSpace: "nowrap" }}
              >
                {ENROLLMENT_PROMO.countdownLabel}
              </span>
              <Countdown parts={cuenta} />
            </span>
          )}
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="fp-promo-cta"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              minHeight: 32,
              padding: "5px 12px",
              borderRadius: 999,
              border: `1px solid ${GOLD}`,
              background: "rgba(199,160,82,.14)",
              color: "#fff",
              fontFamily: FONT,
              fontSize: 12.5,
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {ENROLLMENT_PROMO.cta}
            <Icon n="arrow" size={13} sw={2.2} />
          </button>
        </div>
        {dismissible && (
          <button
            type="button"
            onClick={cerrar}
            aria-label="Cerrar aviso de la promoción"
            style={{
              position: "absolute",
              top: "50%",
              right: 6,
              transform: "translateY(-50%)",
              width: 36,
              height: 36,
              display: "grid",
              placeItems: "center",
              border: "none",
              borderRadius: 999,
              background: "transparent",
              color: "rgba(255,255,255,.7)",
              cursor: "pointer",
            }}
          >
            <Icon n="close" size={16} sw={2} />
          </button>
        )}
      </aside>
      <PromoDetailsModal
        open={abierto}
        onOpenChange={setAbierto}
        prices={prices}
        onCta={onCta}
        countdown={cuenta}
      />
    </>
  );
}

/**
 * Modal «Ver detalles»: el mensaje de agradecimiento del equipo, el precio
 * claro (inscripción $0 con la anterior tachada, más la mensualidad o el
 * anual) y la cuenta regresiva al 12 de diciembre.
 */
export function PromoDetailsModal({
  open,
  onOpenChange,
  prices,
  onCta,
  countdown,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prices?: PromoPrices;
  onCta?: () => void;
  countdown?: CountdownParts | null;
}) {
  const navigate = useNavigate();
  const user = useSessionUser();
  const monthly = prices?.monthly ?? PRO_MONTHLY_FALLBACK;
  const annual = prices?.annual ?? PRO_ANNUAL_FALLBACK;
  const setup = prices?.setup ?? PRO_SETUP_FALLBACK;
  const yaEsPro = !!user && user.role !== "admin" && isPaid(user);

  const entrar = () => {
    onOpenChange(false);
    if (onCta) {
      onCta();
      return;
    }
    if (user) {
      void navigate({ to: "/dashboard/planes", search: { checkout: 1, plan: "mensual" } as never });
    } else {
      void navigate({
        to: "/register",
        search: { next: "/dashboard/planes?checkout=1&plan=mensual" } as never,
      });
    }
  };

  const fila: CSSProperties = {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  };
  const etiqueta: CSSProperties = {
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: ".12em",
    textTransform: "uppercase",
    color: "rgba(255,255,255,.55)",
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            background: "rgba(3,8,15,.78)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
          }}
        />
        <DialogPrimitive.Content
          className="fp-promo-modal"
          style={{
            position: "fixed",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            zIndex: 10001,
            width: "min(480px, calc(100vw - 32px))",
            maxHeight: "calc(100dvh - 32px)",
            overflowY: "auto",
            background: "linear-gradient(180deg,#071326 0%,#050F22 100%)",
            border: "1px solid rgba(199,160,82,.4)",
            borderRadius: 18,
            padding: "28px 22px 20px",
            color: "#fff",
            fontFamily: FONT,
            boxShadow: "0 30px 90px rgba(0,0,0,.55)",
            outline: "none",
          }}
        >
          <style>{PROMO_CSS}</style>
          <DialogPrimitive.Close
            aria-label="Cerrar"
            style={{
              position: "absolute",
              top: 10,
              right: 10,
              width: 40,
              height: 40,
              display: "grid",
              placeItems: "center",
              border: "none",
              borderRadius: 999,
              background: "rgba(255,255,255,.06)",
              color: "rgba(255,255,255,.75)",
              cursor: "pointer",
            }}
          >
            <Icon n="close" size={16} sw={2} />
          </DialogPrimitive.Close>

          <div style={{ textAlign: "center", padding: "0 18px" }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: ".14em",
                color: GOLD,
                textTransform: "uppercase",
                lineHeight: 1.5,
              }}
            >
              {ENROLLMENT_PROMO.details.eyebrow}
            </div>
            <DialogPrimitive.Title
              style={{
                fontFamily: DISPLAY,
                fontSize: "1.65rem",
                lineHeight: 1.15,
                margin: "10px 0 0",
                fontWeight: 800,
              }}
            >
              {ENROLLMENT_PROMO.details.title}
            </DialogPrimitive.Title>
          </div>

          <DialogPrimitive.Description asChild>
            <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
              {ENROLLMENT_PROMO.details.body.map((p) => (
                <p
                  key={p}
                  style={{
                    margin: 0,
                    fontSize: ".95rem",
                    lineHeight: 1.6,
                    color: "rgba(255,255,255,.78)",
                  }}
                >
                  {p}
                </p>
              ))}
            </div>
          </DialogPrimitive.Description>

          {enrollmentWaiverEndMs() !== null && (
            <div style={{ marginTop: 18, textAlign: "center" }}>
              <div
                style={{ fontSize: ".8rem", fontWeight: 800, color: GOLD_SOFT, marginBottom: 8 }}
              >
                {ENROLLMENT_PROMO.endsLabel}
              </div>
              <Countdown parts={countdown ?? null} size="lg" />
            </div>
          )}

          {/* Precio claro: inscripción $0 (la anterior tachada) + suscripción */}
          <div
            style={{
              marginTop: 18,
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,.12)",
              background: "rgba(255,255,255,.04)",
              padding: 16,
              display: "grid",
              gap: 12,
            }}
          >
            <div style={fila}>
              <span style={etiqueta}>Inscripción</span>
              <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8 }}>
                <s style={{ color: "rgba(255,255,255,.45)", fontSize: ".95rem" }}>
                  <span className="sr-only">Antes: </span>
                  {mxn(setup.amount)}
                </s>
                <strong style={{ fontFamily: DISPLAY, fontSize: "1.6rem", color: GOLD }}>$0</strong>
                <span style={{ fontSize: ".75rem", color: "rgba(255,255,255,.55)" }}>
                  {setup.currency}
                </span>
              </span>
            </div>
            <div style={{ height: 1, background: "rgba(255,255,255,.08)" }} />
            <div style={fila}>
              <span style={etiqueta}>Mensualidad</span>
              <strong style={{ fontFamily: DISPLAY, fontSize: "1.3rem" }}>
                {formatPriceWithInterval(monthly)}
              </strong>
            </div>
            <div style={{ fontSize: ".82rem", color: "rgba(255,255,255,.6)", lineHeight: 1.5 }}>
              O el plan anual en {formatPriceWithInterval(annual)}, también sin inscripción.
            </div>
          </div>

          {yaEsPro ? (
            <>
              <p
                style={{
                  margin: "16px 0 0",
                  fontSize: ".85rem",
                  color: "rgba(255,255,255,.65)",
                  textAlign: "center",
                }}
              >
                Ya tienes FlightPath Pro. Si conoces a alguien que se está preparando, cuéntale de
                la promoción.
              </p>
              <DialogPrimitive.Close
                style={{
                  width: "100%",
                  minHeight: 50,
                  marginTop: 14,
                  borderRadius: 12,
                  border: "none",
                  background: `linear-gradient(90deg, ${BRAND}, ${GOLD})`,
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: "1rem",
                  fontFamily: FONT,
                  cursor: "pointer",
                }}
              >
                ¡Gracias!
              </DialogPrimitive.Close>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={entrar}
                className="fp-promo-cta"
                style={{
                  width: "100%",
                  minHeight: 52,
                  marginTop: 18,
                  borderRadius: 12,
                  border: "none",
                  background: `linear-gradient(90deg, ${BRAND}, ${GOLD})`,
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: "1rem",
                  fontFamily: FONT,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                {ENROLLMENT_PROMO.details.cta}
                <Icon n="arrow" size={16} sw={2.2} />
              </button>
              <p
                style={{
                  margin: "10px 0 0",
                  fontSize: ".75rem",
                  color: "rgba(255,255,255,.45)",
                  textAlign: "center",
                }}
              >
                Pago seguro con Stripe · cancela cuando quieras
              </p>
            </>
          )}
          <p
            style={{
              margin: "12px 0 0",
              fontSize: ".7rem",
              lineHeight: 1.5,
              color: "rgba(255,255,255,.38)",
              textAlign: "center",
            }}
          >
            {ENROLLMENT_PROMO.details.aviso}
          </p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Brillo sutil y ajustes para pantallas angostas (390 px). */
const PROMO_CSS = `
.fp-promo-shine{position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(110deg,transparent 30%,rgba(240,220,174,.16) 45%,transparent 60%);
  background-size:250% 100%;animation:fpPromoShine 6s ease-in-out infinite}
@keyframes fpPromoShine{0%,60%{background-position:120% 0}100%{background-position:-120% 0}}
@media (prefers-reduced-motion: reduce){.fp-promo-shine{animation:none;display:none}}
.fp-promo-cta:hover{filter:brightness(1.1)}
.fp-promo-cta:focus-visible,.fp-promo button:focus-visible,.fp-promo-modal button:focus-visible{outline:2px solid #F0DCAE;outline-offset:2px}
.fp-promo--below-nav{margin-top:72px}
@media (min-width: 1024px){.fp-promo--below-nav{margin-top:84px}}
@media (max-width: 1439px){.fp-promo--strip .fp-promo-timer-label{display:none}}
@media (max-width: 1279px){.fp-promo--strip .fp-promo-in{gap:6px 10px!important}}
@media (max-width: 760px){
  .fp-promo--strip .fp-promo-timer-label{display:inline}
  .fp-promo-motivos{flex-basis:100%;text-align:center;font-size:11.5px!important;order:-1}
  .fp-promo-pill{display:none!important}
  .fp-promo-eyebrow-m{display:inline!important}
  .fp-promo-dash{display:none}
  .fp-promo-in{gap:6px 10px!important}
}
@media (max-width: 420px){
  .fp-cd--lg > span{min-width:54px!important}
}
/* 320–360 px: «Termina en» + 4 casillas no cabían en un renglón y el texto
   se recortaba por la izquierda; la etiqueta pasa arriba del contador. */
@media (max-width: 380px){
  .fp-promo-timer{flex-wrap:wrap;justify-content:center;max-width:100%}
  .fp-promo-timer-label{flex-basis:100%;text-align:center}
  .fp-cd--sm > span{min-width:0!important;white-space:nowrap}
}
`;
