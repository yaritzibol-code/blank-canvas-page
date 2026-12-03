/**
 * Ponme a Prueba — herramientas donde la alumna demuestra lo aprendido.
 *
 * Hoy sólo "Explícale a Yaris" está construido; los demás ejercicios se
 * muestran como próximamente para marcar la dirección de la herramienta.
 */
import type { CSSProperties } from "react";
import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { ExplicaleAYaris } from "@/components/prueba/ExplicaleAYaris";
import { isPaid, useSessionUser } from "@/lib/store";
import { YarisAvatar } from "@/components/shared/YarisAvatar";

export const Route = createFileRoute("/dashboard/prueba")({
  component: PonmeAPruebaPage,
  head: () => ({
    meta: [
      { title: "Ponme a Prueba — FlightPath" },
      {
        name: "description",
        content:
          "Demuestra que realmente entendiste: explícale un tema a Yaris y recibe feedback de instructora.",
      },
      { property: "og:title", content: "Ponme a Prueba — FlightPath" },
      {
        property: "og:description",
        content: "Explícale un tema a Yaris con tus palabras y comprueba tu comprensión real.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const FONT = "'Manrope', sans-serif";
const DISPLAY = "'Instrument Serif', serif";

interface Ejercicio {
  icon: FPIconName;
  titulo: string;
  descripcion: string;
  disponible: boolean;
}

const EJERCICIOS: Ejercicio[] = [
  {
    icon: "chat",
    titulo: "Explícale a Yaris",
    descripcion:
      "Explícale un tema a Yaris con tus propias palabras y demuestra cuánto realmente lo entendiste.",
    disponible: true,
  },
  {
    icon: "plane",
    titulo: "Patrones de espera",
    descripcion: "Practica entradas, procedimientos y situaciones de espera.",
    disponible: false,
  },
  {
    icon: "gauge",
    titulo: "Resuélvelo",
    descripcion: "Resuelve problemas y cálculos de aviación.",
    disponible: false,
  },
  {
    icon: "cloud",
    titulo: "METAR & TAF",
    descripcion: "Interpreta reportes meteorológicos y condiciones de vuelo.",
    disponible: false,
  },
];

function PonmeAPruebaPage() {
  const user = useSessionUser();
  const paid = isPaid(user);
  const [abierto, setAbierto] = useState<"explica" | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  if (!user) return null;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "24px 16px 56px", fontFamily: FONT }}>
      {abierto === null && (
        <Link
          to="/dashboard"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 14,
            color: "var(--fd-text, #163D70)", fontWeight: 700, fontSize: "0.82rem", textDecoration: "none",
          }}
        >
          ← Volver al dashboard
        </Link>
      )}

      {/* Se re-evalúa en cada render: si la prueba de 14 días vence con el
          ejercicio abierto, vuelve a la lista con el candado. */}
      {abierto === "explica" && paid ? (
        <ExplicaleAYaris onSalir={() => setAbierto(null)} />
      ) : (
        <>
          <header className="fd-native-header" style={{ marginBottom: 22 }}>
            <h1 style={{ fontFamily: DISPLAY, fontSize: "1.8rem", color: "var(--fd-text, #081A35)", margin: "0 0 4px" }}>
              Ponme a Prueba
            </h1>
            <p style={{ fontSize: "0.95rem", color: "var(--fd-muted, #4A5872)", margin: 0 }}>
              Demuestra que realmente entendiste.
            </p>
          </header>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 16,
            }}
          >
            {EJERCICIOS.map((e) => (
              <Tarjeta
                key={e.titulo}
                ejercicio={e}
                onComenzar={() => (paid ? setAbierto("explica") : setUpgradeOpen(true))}
              />
            ))}
          </div>
        </>
      )}

      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        feature="Ponme a Prueba"
        benefit="Yaris te pone a prueba como instructora: te reta, te repregunta y te dice qué reforzar."
        userId={user.id}
      />
    </div>
  );
}

function Tarjeta({ ejercicio, onComenzar }: { ejercicio: Ejercicio; onComenzar: () => void }) {
  const activo = ejercicio.disponible;
  const base: CSSProperties = {
    background: activo ? "var(--fd-panel, white)" : "var(--fd-panel, #F5F6F9)",
    border: activo ? "2px solid #163D70" : "1px solid #E3E7EF",
    borderRadius: "var(--fd-radius, 18px)",
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    boxShadow: activo ? "0 12px 30px rgba(8,26,53,.10)" : "none",
    opacity: activo ? 1 : 0.72,
  };

  return (
    <article className="fd-prueba-card" style={base}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {activo ? (
          <YarisAvatar size={38} />
        ) : (
          <div
            style={{
              width: 38, height: 38, borderRadius: "var(--fd-radius, 12px)", background: "var(--fd-panel, #E7EBF3)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Icon n={ejercicio.icon} size={18} color="var(--fd-muted, #7E90AD)" />
          </div>
        )}
        <h2
          style={{
            fontFamily: DISPLAY, fontSize: "1.05rem", margin: 0,
            color: activo ? "var(--fd-text, #081A35)" : "var(--fd-muted, #7B8CA6)",
          }}
        >
          {ejercicio.titulo}
        </h2>
      </div>

      <p style={{ fontSize: "0.86rem", lineHeight: 1.6, color: activo ? "var(--fd-muted, #4A5C77)" : "var(--fd-muted, #7E90AD)", margin: 0, flex: 1 }}>
        {ejercicio.descripcion}
      </p>

      {activo ? (
        <button
          onClick={onComenzar}
          style={{
            minHeight: 46, borderRadius: "var(--fd-radius, 12px)", border: "none", background: "#163D70",
            color: "white", fontWeight: 800, fontSize: "0.9rem", cursor: "pointer", fontFamily: FONT,
          }}
        >
          Comenzar
        </button>
      ) : (
        <span
          style={{
            alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6,
            background: "var(--fd-panel, #E7EBF3)", color: "var(--fd-muted, #7B8CA6)", borderRadius: 999,
            padding: "6px 12px", fontSize: "0.74rem", fontWeight: 800,
            textTransform: "uppercase", letterSpacing: ".05em",
          }}
        >
          <Icon n="clock" size={13} /> Próximamente
        </span>
      )}
    </article>
  );
}
