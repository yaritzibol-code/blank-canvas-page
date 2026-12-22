/**
 * Oferta por pago abandonado: quien abre el checkout y se sale sin pagar recibe,
 * una sola vez, la inscripción a mitad de precio por 3 horas. Un popup la
 * anuncia y un contador fijo acompaña al alumno hasta que vence.
 */
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  FLASH_DURATION_MIN,
  FLASH_SETUP_PRICE,
  checkoutPendiente,
  formatLeft,
  markFlashSeen,
  ofrecerPorAbandono,
  useFlashOffer,
} from "@/lib/flash-offer";
import { BENEFICIOS_PRO, ENROLLMENT_FEE_AFTER_PROMO } from "@/lib/pricing";
import { useEnrollmentWaived } from "@/lib/use-enrollment-waiver";
import { useSessionUser } from "@/lib/store";
import { isSubscriber } from "@/lib/store/gating";
import { startFlashOffer } from "@/lib/payments.functions";
import { Confetti } from "@/components/shared/Confetti";
import { Icon } from "@/components/ui/fp-icon";

const BRAND = "#7A5C1E";
const FONT = "'Manrope', sans-serif";
const DISPLAY = "'Bricolage Grotesque', 'Manrope', sans-serif";
/** Precio normal de la inscripción después de la promoción (el que se tacha). */
const SETUP_LIST = ENROLLMENT_FEE_AFTER_PROMO;
const mxn = (n: number) => `$${n.toLocaleString("es-MX")}`;
const HORAS = FLASH_DURATION_MIN / 60;
const TITULO_OFERTA = `50% de descuento en tu inscripción por ${HORAS} horas`;
const EN_PAGO = /^\/(dashboard\/planes|checkout|gracias)/;

export function FlashOfferWatch() {
  const navigate = useNavigate();
  const user = useSessionUser();
  const { state, left, active } = useFlashOffer();
  const [popup, setPopup] = useState(false);
  const sinInscripcion = useEnrollmentWaived();
  const { pathname } = useLocation();
  const suscrito = isSubscriber(user);
  const userId = user?.id;
  const iniciando = useRef(false);
  const [barra, setBarra] = useState<HTMLButtonElement | null>(null);
  const [alto, setAlto] = useState(44);

  useEffect(() => {
    if (!barra) return;
    const medir = () => setAlto(barra.offsetHeight);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(barra);
    return () => observador.disconnect();
  }, [barra]);

  useEffect(() => {
    if (!userId || suscrito || sinInscripcion || iniciando.current) return;
    if (EN_PAGO.test(pathname) || !checkoutPendiente(userId)) return;
    iniciando.current = true;
    void ofrecerPorAbandono(() => startFlashOffer())
      .catch(() => undefined)
      .finally(() => {
        iniciando.current = false;
      });
  }, [userId, suscrito, sinInscripcion, pathname]);

  // El popup grande sólo la primera vez que arranca la oferta.
  useEffect(() => {
    if (active && state && !state.seen) setPopup(true);
  }, [active, state]);

  // La oferta descuenta la inscripción: con la promoción "sin costo de
  // inscripción" no hay nada que descontar, así que no se muestra (vuelve sola
  // cuando el interruptor de `@/lib/pricing` se apaga).
  if (!active || suscrito || sinInscripcion) return null;

  const irAlPago = () => {
    markFlashSeen();
    setPopup(false);
    void navigate({ to: "/dashboard/planes", search: { checkout: 1, flash: 1 } as never });
  };

  const cerrarPopup = () => {
    markFlashSeen();
    setPopup(false);
  };

  return (
    <>
      {/* Contador siempre visible mientras corre la oferta */}
      <div aria-hidden="true" style={{ height: alto }} />
      <button
        ref={setBarra}
        onClick={irAlPago}
        aria-label={`${TITULO_OFERTA}. Quedan ${formatLeft(left)}. Retomar el pago.`}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 9998,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          flexWrap: "wrap",
          minHeight: 44,
          padding: "8px 14px",
          border: "none",
          cursor: "pointer",
          background: `linear-gradient(90deg, ${BRAND}, #A31637)`,
          color: "#fff",
          fontFamily: FONT,
          fontSize: "0.82rem",
          fontWeight: 800,
          letterSpacing: "0.2px",
          boxShadow: "0 6px 20px rgba(122,92,30,0.35)",
        }}
      >
        <span aria-hidden="true" style={{ display: "flex" }}>
          <Icon n="timer" size={15} />
        </span>
        <span>{TITULO_OFERTA}</span>
        <span
          style={{
            background: "rgba(255,255,255,0.18)",
            borderRadius: 8,
            padding: "3px 9px",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {formatLeft(left)}
        </span>
        <span style={{ textDecoration: "underline" }}>Retomar pago</span>
      </button>

      {popup && (
        <>
          <Confetti />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={TITULO_OFERTA}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              background: "rgba(3,8,15,0.82)",
              display: "grid",
              placeItems: "center",
              padding: 16,
              fontFamily: FONT,
              overflowY: "auto",
            }}
          >
            <div
              style={{
                width: "min(520px, 100%)",
                maxHeight: "92vh",
                overflowY: "auto",
                background: "linear-gradient(180deg,#071326 0%,#050F22 100%)",
                borderRadius: 6,
                padding: "26px 22px",
                boxShadow: "0 30px 90px rgba(0,0,0,0.55)",
                border: "1px solid rgba(199,160,82,0.35)",
                color: "#fff",
              }}
            >
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    letterSpacing: "1.4px",
                    color: "#C7A052",
                    textTransform: "uppercase",
                  }}
                >
                  50% de descuento · solo {HORAS} horas
                </div>
                <h2
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: "1.7rem",
                    margin: "10px 0 6px",
                    lineHeight: 1.15,
                  }}
                >
                  Tu inscripción a mitad de precio
                </h2>
                <p
                  style={{ margin: "0 0 14px", color: "rgba(255,255,255,0.6)", fontSize: "0.9rem" }}
                >
                  Te dejamos la inscripción en {mxn(FLASH_SETUP_PRICE)} MXN por {HORAS} horas.
                  Cuando el reloj llegue a cero vuelve a su precio normal y esta oferta no se
                  repite.
                </p>
              </div>

              {/* Card de precio, igual a la de la página de precios */}
              <div
                style={{
                  borderRadius: 6,
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "rgba(255,255,255,0.06)",
                  padding: 16,
                }}
              >
                <div
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 800,
                    letterSpacing: "1.2px",
                    color: "rgba(255,255,255,0.5)",
                    textTransform: "uppercase",
                  }}
                >
                  FlightPath Pro · Inscripción pago único
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 10,
                    marginTop: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    style={{
                      fontSize: "1.05rem",
                      color: "rgba(255,255,255,0.45)",
                      textDecoration: "line-through",
                    }}
                  >
                    <span className="sr-only">Precio regular: </span>
                    {mxn(SETUP_LIST)}
                  </span>
                  <span
                    style={{
                      fontFamily: DISPLAY,
                      fontSize: "2.6rem",
                      fontWeight: 700,
                      color: "#fff",
                      lineHeight: 1,
                    }}
                  >
                    ${FLASH_SETUP_PRICE.toLocaleString("es-MX")}
                  </span>
                  <span style={{ fontSize: "0.8rem", color: "rgba(255,255,255,0.5)" }}>MXN</span>
                  <span
                    style={{
                      marginLeft: "auto",
                      background: "#A31637",
                      borderRadius: 999,
                      padding: "4px 10px",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                    }}
                  >
                    −50%
                  </span>
                </div>
                <ul
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: "14px 0 0",
                    display: "grid",
                    gap: 9,
                  }}
                >
                  {BENEFICIOS_PRO.map((b) => (
                    <li key={b} style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
                      <span
                        aria-hidden="true"
                        style={{ color: "#C7A052", fontWeight: 900, lineHeight: 1.35 }}
                      >
                        ✓
                      </span>
                      <span
                        style={{
                          fontSize: "0.88rem",
                          color: "rgba(255,255,255,0.78)",
                          lineHeight: 1.35,
                        }}
                      >
                        {b}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div
                aria-live="polite"
                style={{
                  textAlign: "center",
                  fontFamily: DISPLAY,
                  fontSize: "2.2rem",
                  fontWeight: 700,
                  color: "#C7A052",
                  fontVariantNumeric: "tabular-nums",
                  margin: "16px 0 4px",
                }}
              >
                {formatLeft(left)}
              </div>
              <div
                style={{
                  textAlign: "center",
                  fontSize: "0.75rem",
                  color: "rgba(255,255,255,0.5)",
                  marginBottom: 14,
                }}
              >
                para aprovechar tu precio
              </div>

              <button
                onClick={irAlPago}
                style={{
                  width: "100%",
                  minHeight: 56,
                  borderRadius: 14,
                  border: "none",
                  background: `linear-gradient(90deg, ${BRAND}, #A31637)`,
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: "1rem",
                  cursor: "pointer",
                }}
              >
                Aprovechar la oferta ahora
              </button>
              <button
                onClick={cerrarPopup}
                style={{
                  marginTop: 10,
                  minHeight: 44,
                  width: "100%",
                  background: "none",
                  border: "none",
                  color: "rgba(255,255,255,0.55)",
                  fontSize: "0.85rem",
                  cursor: "pointer",
                }}
              >
                Ahora no (el contador sigue arriba)
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
