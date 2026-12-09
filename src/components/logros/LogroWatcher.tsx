/**
 * Vigila la actividad del usuario y desbloquea logros en cuanto se cumplen.
 * Muestra un aviso discreto por cada logro y una celebración especial cuando
 * se obtiene el logro máximo de FlightPath.
 *
 * Varios logros a la vez (p. ej. el primer ingreso de alguien con historial)
 * se juntan en un solo aviso, y la fanfarria suena una vez por tanda: antes
 * sonaba con cada aviso, cada 6 s, y parecía un sonido en bucle.
 */
import { useEffect, useState } from "react";
import { sfx } from "@/lib/app-sfx";
import { Link } from "@tanstack/react-router";
import { Icon } from "@/components/ui/fp-icon";
import { useSessionUser, useStoreVersion } from "@/lib/store";
import { evaluarLogros, logroPorId } from "@/lib/logros/engine";
import { LOGRO_MAXIMO_ID } from "@/lib/logros/catalog";

type Aviso = { tipo: "uno"; id: string } | { tipo: "varios"; ids: string[] };

/** Hasta cuántos logros de una misma tanda se muestran uno por uno. */
const MAX_AVISOS_SUELTOS = 2;

const ESTILO_AVISO = {
  position: "fixed",
  right: 16,
  bottom: 16,
  zIndex: 4000,
  maxWidth: 320,
  display: "flex",
  gap: 12,
  alignItems: "center",
  padding: "12px 14px",
  borderRadius: "var(--fd-radius, 14px)",
  background: "#081A35",
  color: "white",
  boxShadow: "0 12px 30px rgba(15,30,60,.3)",
} as const;

export function LogroWatcher() {
  const user = useSessionUser();
  const version = useStoreVersion();
  const [cola, setCola] = useState<Aviso[]>([]);
  const [maximo, setMaximo] = useState(false);

  useEffect(() => {
    if (!user) return;
    const nuevos = evaluarLogros(user.id);
    if (nuevos.length === 0) return;
    const esMaximo = nuevos.includes(LOGRO_MAXIMO_ID);
    const resto = nuevos.filter((id) => id !== LOGRO_MAXIMO_ID && logroPorId(id));
    // Una sola fanfarria por tanda (y la celebración del máximo ya la incluye).
    sfx.achievement();
    if (esMaximo) setMaximo(true);
    if (resto.length === 0) return;
    setCola((q) => [
      ...q,
      ...(resto.length <= MAX_AVISOS_SUELTOS
        ? resto.map((id): Aviso => ({ tipo: "uno", id }))
        : [{ tipo: "varios", ids: resto } as Aviso]),
    ]);
  }, [user?.id, version]);

  useEffect(() => {
    if (cola.length === 0) return;
    const t = setTimeout(() => setCola((q) => q.slice(1)), 6000);
    return () => clearTimeout(t);
  }, [cola]);

  const aviso = cola[0] ?? null;
  const actual = aviso?.tipo === "uno" ? logroPorId(aviso.id) : null;
  const varios =
    aviso?.tipo === "varios"
      ? aviso.ids.map((id) => logroPorId(id)).filter((l): l is NonNullable<typeof l> => !!l)
      : [];

  return (
    <>
      {varios.length > 0 && (
        <div role="status" style={ESTILO_AVISO}>
          <span style={{ color: "#F2D27A", display: "flex" }}>
            <Icon n="trophy" size={26} />
          </span>
          <span>
            <span style={{ display: "block", fontSize: ".64rem", opacity: 0.75, fontWeight: 700 }}>
              LOGROS DESBLOQUEADOS
            </span>
            <span style={{ display: "block", fontSize: ".88rem", fontWeight: 800 }}>
              Desbloqueaste {varios.length} logros
            </span>
            <span style={{ display: "block", fontSize: ".72rem", opacity: 0.85 }}>
              {varios
                .slice(0, 2)
                .map((l) => l.nombre)
                .join(", ")}{" "}
              y {varios.length - 2} más.{" "}
              <Link to="/dashboard/perfil" style={{ color: "#F2D27A", fontWeight: 700 }}>
                Verlos en tu perfil
              </Link>
            </span>
          </span>
        </div>
      )}

      {actual && (
        <div role="status" style={ESTILO_AVISO}>
          <span style={{ color: "#F2D27A", display: "flex" }}>
            <Icon n={actual.icon as never} size={26} />
          </span>
          <span>
            <span style={{ display: "block", fontSize: ".64rem", opacity: 0.75, fontWeight: 700 }}>
              LOGRO DESBLOQUEADO
            </span>
            <span style={{ display: "block", fontSize: ".88rem", fontWeight: 800 }}>
              {actual.nombre}
            </span>
            <span style={{ display: "block", fontSize: ".72rem", opacity: 0.85 }}>
              {actual.desc}
            </span>
          </span>
        </div>
      )}

      {maximo && (
        <div
          role="dialog"
          aria-label="No es suerte, es preparación"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 5000,
            background: "rgba(10,18,35,.88)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            style={{
              maxWidth: 480,
              width: "100%",
              borderRadius: "var(--fd-radius, 22px)",
              padding: "34px 26px",
              textAlign: "center",
              color: "white",
              background: "linear-gradient(155deg,#081A35,#163D70 55%,#B08A34)",
              boxShadow: "0 30px 70px rgba(0,0,0,.45)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "center", color: "#F2D27A" }}>
              <Icon n="trophy" size={64} />
            </div>
            <h2
              style={{
                margin: "14px 0 10px",
                fontSize: "1.4rem",
                letterSpacing: ".5px",
                fontWeight: 800,
              }}
            >
              NO ES SUERTE, ES PREPARACIÓN.
            </h2>
            <p style={{ fontSize: ".92rem", lineHeight: 1.7, opacity: 0.92 }}>
              Completaste tu ruta.
              <br />
              Demostraste constancia.
              <br />
              Pusiste a prueba tus conocimientos.
              <br />Y llegaste hasta aquí.
            </p>
            <p style={{ fontSize: "1rem", fontWeight: 800, marginTop: 12 }}>
              Estás preparado para despegar.
            </p>
            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "center",
                marginTop: 22,
                flexWrap: "wrap",
              }}
            >
              <Link
                to="/dashboard/perfil"
                onClick={() => setMaximo(false)}
                style={{
                  background: "var(--fd-panel, white)",
                  color: "var(--fd-text, #081A35)",
                  padding: "10px 18px",
                  borderRadius: "var(--fd-radius, 10px)",
                  fontWeight: 800,
                  fontSize: ".84rem",
                  textDecoration: "none",
                }}
              >
                Ver en mi perfil
              </Link>
              <button
                onClick={() => setMaximo(false)}
                style={{
                  background: "transparent",
                  color: "white",
                  border: "1px solid rgba(255,255,255,.5)",
                  padding: "10px 18px",
                  borderRadius: "var(--fd-radius, 10px)",
                  fontWeight: 700,
                  fontSize: ".84rem",
                  cursor: "pointer",
                  fontFamily: "'Manrope', sans-serif",
                }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
