/**
 * Pantalla "En mantenimiento".
 *
 * No es un error: es una función que se está mejorando. Se muestra en lugar
 * del contenido cuando su interruptor en `@/lib/feature-flags` está activo.
 * No toca datos, progreso ni componentes del módulo.
 */
import { useEffect, useState, type CSSProperties, type FC } from "react";
import { useNavigate } from "@tanstack/react-router";
import { isAuthSettled, useSessionUser, useStore } from "@/lib/store";

interface Props {
  titulo: string;
  intro: string;
  cuerpo: string;
  cierre: string;
}

/**
 * Acceso de administración: se recuerda mientras dure la pestaña para no
 * repetir el paso en cada pantalla del módulo. No afecta a las estudiantes.
 */
const BYPASS_KEY = "fp_maint_bypass";

function leerBypass(clave: string): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(`${BYPASS_KEY}:${clave}`) === "1";
  } catch {
    return false;
  }
}

function guardarBypass(clave: string) {
  try {
    sessionStorage?.setItem(`${BYPASS_KEY}:${clave}`, "1");
  } catch {
    /* noop */
  }
}

const card: CSSProperties = {
  position: "relative",
  overflow: "hidden",
  maxWidth: 560,
  width: "100%",
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 24,
  padding: "44px 34px 38px",
  textAlign: "center",
  boxShadow: "0 18px 60px rgba(15, 30, 60, 0.10)",
};

/** Horizonte + trayectoria de ascenso: guiño aeronáutico discreto. */
function Insignia() {
  return (
    <div
      style={{
        width: 92,
        height: 92,
        margin: "0 auto 22px",
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(140deg, hsl(var(--primary) / 0.16), hsl(var(--primary) / 0.04))",
        border: "1px solid hsl(var(--primary) / 0.18)",
      }}
    >
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <circle cx="22" cy="22" r="17" stroke="hsl(var(--primary) / 0.35)" strokeWidth="1.4" />
        <path d="M6 27h32" stroke="hsl(var(--primary) / 0.28)" strokeWidth="1.4" strokeLinecap="round" />
        <path
          d="M10 31c7-1.5 12.5-6 16-13"
          stroke="hsl(var(--primary))"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="3 4"
        />
        <path
          d="M25 19.5l7.5-3.2-3.2 7.5-1.9-2.4-2.4-1.9z"
          fill="hsl(var(--primary))"
        />
      </svg>
    </div>
  );
}

export function Maintenance({
  titulo,
  intro,
  cuerpo,
  cierre,
  onAdminEnter,
}: Props & { onAdminEnter?: () => void }) {
  const navigate = useNavigate();
  return (
    <div style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={card}>
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "-40% -30% auto -30%",
            height: 220,
            background: "radial-gradient(60% 100% at 50% 0%, hsl(var(--primary) / 0.10), transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative" }}>
          <Insignia />
          <span
            style={{
              display: "inline-block",
              marginBottom: 14,
              padding: "5px 12px",
              borderRadius: 999,
              fontSize: "0.68rem",
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontWeight: 800,
              color: "hsl(var(--primary))",
              background: "hsl(var(--primary) / 0.10)",
              fontFamily: "'Manrope', sans-serif",
            }}
          >
            En mantenimiento
          </span>
          <h1 style={{ fontSize: "1.6rem", fontWeight: 800, margin: "0 0 10px", letterSpacing: "-0.02em" }}>
            {titulo}
          </h1>
          <p style={{ fontSize: "1.02rem", fontWeight: 700, margin: "0 0 12px", color: "hsl(var(--foreground))" }}>
            {intro}
          </p>
          <p style={{ fontSize: "0.95rem", color: "hsl(var(--muted-foreground))", margin: "0 0 8px", lineHeight: 1.65 }}>
            {cuerpo}
          </p>
          <p style={{ fontSize: "0.95rem", color: "hsl(var(--muted-foreground))", margin: "0 0 26px", lineHeight: 1.65 }}>
            {cierre}
          </p>
          <button
            type="button"
            onClick={() => navigate({ to: "/dashboard" })}
            style={{
              padding: "12px 30px",
              borderRadius: 14,
              border: "none",
              cursor: "pointer",
              background: "hsl(var(--primary))",
              color: "hsl(var(--primary-foreground))",
              fontWeight: 700,
              fontSize: "0.95rem",
              fontFamily: "'Manrope', sans-serif",
            }}
          >
            Entendido
          </button>
          {onAdminEnter && (
            <div style={{ marginTop: 18 }}>
              <button
                type="button"
                onClick={onAdminEnter}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  color: "hsl(var(--muted-foreground))",
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                  fontFamily: "'Manrope', sans-serif",
                }}
              >
                Entrar de todos modos (admin)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface GateOptions {
  /**
   * Las cuentas de administración entran directo, sin ver el aviso. Mientras
   * la sesión se resuelve no se muestra nada para no hacer parpadear el aviso.
   */
  adminDirect?: boolean;
}

/**
 * Envuelve una pantalla: si el interruptor está activo, todo el mundo ve el
 * aviso de mantenimiento. Las cuentas de administración tienen debajo un
 * enlace discreto para entrar igual y seguir trabajando dentro del módulo
 * (o entran directo con `adminDirect`).
 */
export function maintenanceGate<P extends object>(
  Component: FC<P>,
  activo: boolean,
  textos: Props,
  opciones: GateOptions = {},
): FC<P> {
  const Wrapped: FC<P> = (props) => {
    const user = useSessionUser();
    const settled = useStore(isAuthSettled);
    const [bypass, setBypass] = useState(false);

    // Se lee tras hidratar: sessionStorage no existe durante el render del
    // servidor y leerlo en el estado inicial provocaría un desajuste.
    useEffect(() => {
      if (leerBypass(textos.titulo)) setBypass(true);
    }, []);

    if (activo && !bypass) {
      const esAdmin = user?.role === "admin";
      if (opciones.adminDirect) {
        if (!settled) return null;
        if (esAdmin) return <Component {...props} />;
      }
      return (
        <Maintenance
          {...textos}
          {...(esAdmin
            ? {
                onAdminEnter: () => {
                  guardarBypass(textos.titulo);
                  setBypass(true);
                },
              }
            : {})}
        />
      );
    }
    return <Component {...props} />;
  };
  Wrapped.displayName = `Maintenance(${textos.titulo})`;
  return Wrapped;
}
