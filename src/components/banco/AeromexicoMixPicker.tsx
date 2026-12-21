/**
 * Selector de la sesión combinada de Aeroméxico: misma cantidad de preguntas
 * que el selector de Línea aérea (10, 25, 50, 100, Todas, Personalizar) y un
 * reparto entre la guía nueva (Enero 2027) y la anterior (Noviembre 2026).
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { QuizModalPortal } from "@/components/shared/QuizModalPortal";
import { Slider } from "@/components/ui/slider";
import { formatMix, splitMix, MIX_ENERO, MIX_NOVIEMBRE } from "@/lib/store/aeromexico-mix";

const FONT = "'Manrope', sans-serif";
const DISPLAY = "'Instrument Serif', serif";

export function AeromexicoMixPicker({
  eneroDisponibles,
  noviembreDisponibles,
  onClose,
}: {
  eneroDisponibles: number;
  noviembreDisponibles: number;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [qty, setQty] = useState("50");
  const [customQty, setCustomQty] = useState("");
  /** Preguntas pedidas a la guía nueva; sin tocar = mitad y mitad. */
  const [eneroDeseadas, setEneroDeseadas] = useState<number | undefined>();

  const disponibles = eneroDisponibles + noviembreDisponibles;
  const presets = ["10", "25", "50", "100"].filter((v) => parseInt(v, 10) <= disponibles);
  const opciones = [...presets, "todas", "custom"];
  const qtyActiva = opciones.includes(qty) ? qty : "todas";
  const pedido = (() => {
    if (qtyActiva === "todas") return disponibles;
    if (qtyActiva === "custom") {
      const n = parseInt(customQty, 10);
      return Number.isInteger(n) && n > 0 ? n : 0;
    }
    return parseInt(qtyActiva, 10);
  })();
  const reparto = splitMix(pedido, eneroDisponibles, noviembreDisponibles, eneroDeseadas);
  const fijo = reparto.min === reparto.max;

  function start() {
    if (reparto.total < 1) return;
    const mix = formatMix([
      { fuente: MIX_ENERO, qty: reparto.enero },
      { fuente: MIX_NOVIEMBRE, qty: reparto.noviembre },
    ]);
    void navigate({
      to: "/cuestionario",
      search: { banco: "la", modo: "oficial", origen: "aeromexico", mix, qty: reparto.total },
    });
  }

  const fila = (etiqueta: string, detalle: string, valor: number, onChange: (n: number) => void) => (
    <label
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0,1fr) auto",
        alignItems: "center",
        gap: 12,
        padding: "10px 14px",
        borderRadius: "var(--fd-radius, 12px)",
        border: "1px solid var(--fd-border, #EEE1C5)",
        background: "var(--fd-panel, white)",
      }}
    >
      <span style={{ fontSize: "0.85rem", fontWeight: 700, minWidth: 0 }}>
        {etiqueta}
        <span
          style={{
            display: "block",
            fontWeight: 500,
            color: "var(--fd-muted, #4A5872)",
            fontSize: "0.76rem",
          }}
        >
          {detalle}
        </span>
      </span>
      <input
        type="number"
        min={0}
        value={valor}
        disabled={fijo}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          onChange(Number.isInteger(n) ? n : 0);
        }}
        aria-label={`Preguntas de ${etiqueta}`}
        style={{
          width: 84,
          minHeight: 44,
          padding: "8px 10px",
          textAlign: "center",
          borderRadius: "var(--fd-radius, 10px)",
          border: "1px solid var(--fd-border, #EEE1C5)",
          fontFamily: FONT,
          fontSize: "0.95rem",
          fontWeight: 700,
          color: "var(--fd-text, #081A35)",
          background: "var(--fd-panel, white)",
        }}
      />
    </label>
  );

  return (
    <QuizModalPortal onClose={onClose}>
      <div
        className="fp-question-picker-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Mezclar guías E190"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 300,
          background: "rgba(26,26,46,0.62)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          overflow: "hidden",
        }}
      >
        <div
          className="fp-question-picker-panel"
          onClick={(e) => e.stopPropagation()}
          style={{
            background: "var(--fd-panel, white)",
            borderRadius: "var(--fd-radius, 20px)",
            width: "min(560px, calc(100vw - 32px))",
            maxWidth: "100%",
            maxHeight: "calc(100dvh - 32px)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            fontFamily: FONT,
            color: "var(--fd-text, #081A35)",
            border: "1px solid rgba(242,220,219,0.92)",
            boxShadow: "0 30px 80px rgba(26,26,46,0.38), 0 2px 8px rgba(8,26,53,0.08)",
          }}
        >
          <div
            className="fp-question-picker-scroll"
            style={{ overflowY: "auto", padding: "26px 24px 8px", minHeight: 0 }}
          >
            <h3 style={{ fontFamily: DISPLAY, fontSize: "1.25rem", marginBottom: 6, lineHeight: 1.25 }}>
              Mezclar guías E190
            </h3>
            <p
              style={{
                fontSize: "0.85rem",
                color: "var(--fd-muted, #4A5872)",
                marginBottom: 18,
                lineHeight: 1.5,
              }}
            >
              Elige cuántas preguntas quieres contestar y cuántas salen de cada guía.
            </p>

            <div>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, marginBottom: 4 }}>
                ¿Cuántas preguntas?
              </div>
              <div
                role="status"
                style={{ fontSize: "0.78rem", color: "var(--fd-muted, #4A5872)", marginBottom: 10 }}
              >
                Hay {disponibles} disponibles entre las dos guías.
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {opciones.map((v) => {
                  const on = qtyActiva === v;
                  return (
                    <button
                      className="fp-question-picker-qty"
                      key={v}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setQty(v)}
                      style={{
                        padding: "10px 16px",
                        borderRadius: "var(--fd-radius, 10px)",
                        cursor: "pointer",
                        minHeight: 44,
                        fontFamily: FONT,
                        fontWeight: 700,
                        fontSize: "0.84rem",
                        border: `2px solid ${on ? "#163D70" : "#EEE1C5"}`,
                        background: on
                          ? "var(--fd-panel-alt, rgba(22,61,112,0.08))"
                          : "var(--fd-panel, #f8f9ff)",
                        color: on ? "var(--fd-text, #163D70)" : "var(--fd-text, #081A35)",
                      }}
                    >
                      {v === "todas" ? "Todas" : v === "custom" ? "Personalizar" : v}
                    </button>
                  );
                })}
              </div>
              {qtyActiva === "custom" && (
                <input
                  type="number"
                  min={1}
                  max={disponibles}
                  value={customQty}
                  onChange={(e) => setCustomQty(e.target.value)}
                  placeholder={`Entre 1 y ${disponibles}`}
                  aria-label="Número de preguntas"
                  style={{
                    marginTop: 10,
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "var(--fd-radius, 10px)",
                    border: "1px solid var(--fd-border, #EEE1C5)",
                    fontFamily: FONT,
                    fontSize: "0.9rem",
                    color: "var(--fd-text, #081A35)",
                    outline: "none",
                  }}
                />
              )}
            </div>

            <div style={{ marginTop: 22, marginBottom: 12 }}>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, marginBottom: 4 }}>
                ¿Cómo las repartes?
              </div>
              <div
                role="status"
                style={{ fontSize: "0.78rem", color: "var(--fd-muted, #4A5872)", marginBottom: 12 }}
              >
                {reparto.total < 1
                  ? "Escribe primero cuántas preguntas quieres."
                  : fijo
                    ? "Con esta cantidad entran todas las preguntas disponibles de cada guía."
                    : "Mueve el control o escribe la cantidad de cada guía; siempre suman el total."}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {fila(
                  "Enero 2027 · guía nueva",
                  `${eneroDisponibles} disponibles`,
                  reparto.enero,
                  (n) => setEneroDeseadas(n),
                )}
                {fila(
                  "Noviembre 2026 · guía anterior",
                  `${noviembreDisponibles} disponibles`,
                  reparto.noviembre,
                  (n) => setEneroDeseadas(reparto.total - n),
                )}
              </div>
              {!fijo && reparto.total > 0 && (
                <div style={{ padding: "16px 6px 4px" }}>
                  <Slider
                    aria-label="Preguntas de Enero 2027"
                    min={reparto.min}
                    max={reparto.max}
                    step={1}
                    value={[reparto.enero]}
                    onValueChange={(v) => setEneroDeseadas(v[0] ?? reparto.enero)}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: 8,
                      fontSize: "0.74rem",
                      color: "var(--fd-muted, #4A5872)",
                    }}
                  >
                    <span>Más de la anterior</span>
                    <span>Más de la nueva</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className="fp-question-picker-footer"
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              padding: "14px 24px 20px",
              borderTop: "1px solid var(--fd-border, #EEE1C5)",
              background: "var(--fd-panel, white)",
              flexShrink: 0,
            }}
          >
            <button
              className="fp-question-picker-action"
              type="button"
              onClick={onClose}
              style={{
                flex: "0 0 auto",
                padding: "12px 18px",
                borderRadius: "var(--fd-radius, 12px)",
                cursor: "pointer",
                border: "1px solid var(--fd-border, #EEE1C5)",
                background: "var(--fd-panel, white)",
                color: "var(--fd-text, #081A35)",
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: "0.85rem",
              }}
            >
              Cancelar
            </button>
            <button
              className="fp-question-picker-action"
              type="button"
              onClick={start}
              disabled={reparto.total < 1}
              style={{
                flex: "1 1 190px",
                padding: "12px 18px",
                borderRadius: "var(--fd-radius, 12px)",
                cursor: reparto.total < 1 ? "not-allowed" : "pointer",
                border: "none",
                background: reparto.total < 1 ? "#C9D6E8" : "#163D70",
                color: "white",
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: "0.9rem",
              }}
            >
              Iniciar con {reparto.total} preguntas →
            </button>
          </div>
        </div>
      </div>
    </QuizModalPortal>
  );
}
