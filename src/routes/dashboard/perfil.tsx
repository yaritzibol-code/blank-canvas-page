import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { PlaneField } from "@/components/shared/PlaneField";
import { PathyMark } from "@/components/shared/PathyMark";
import { AvatarPicker } from "@/components/shared/AvatarPicker";
import { CompassLogCard } from "@/components/compass/CompassLogCard";
import { LogrosPanel } from "@/components/logros/LogrosPanel";
import { FlightPointsPanel } from "@/components/fp/FlightPointsPanel";
import {
  useSessionUser,
  useStore,
  updateUser,
  logout,
  studentStats,
  progresoPorRuta,
  getActivity,
  getSimAttempts,
  MATERIAS_DEF,
  flushCloudWrites,
  isPaid,
  planLabel,
} from "@/lib/store";
import { isExpiredTrial } from "@/lib/access";
import type { User, RutaPerf } from "@/lib/store";

const fmtFechaLarga = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });

export const Route = createFileRoute("/dashboard/perfil")({
  component: PerfilPage,
});

/* Los logros viven ahora en `@/lib/logros` (catálogo oficial de 100). */

const colorFor = (avg: number | null) =>
  avg === null ? "#163D70" : avg >= 70 ? "#2ecc71" : avg >= 50 ? "#f39c12" : "#e74c3c";

const fmtFechaCiaac = (iso: string | null) =>
  iso
    ? new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "—";

const maskPhone = (p: string) => {
  const t = p.trim();
  if (!t) return "";
  return `${t.slice(0, 6)} ••••••${t.slice(-2)}`;
};

const initialsOf = (nombre: string) => {
  const parts = nombre.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
};

interface Info {
  nombre: string;
  email: string;
  whatsapp: string;
  escuela: string;
  ciaac: string;
  perfil: string;
}

const buildInfo = (u: User | null): Info => ({
  nombre: u?.nombre ?? "",
  email: u?.email ?? "",
  whatsapp: u?.whatsapp ?? "",
  escuela: u?.escuela ?? "",
  ciaac: u ? fmtFechaCiaac(u.fechaCiaac) : "—",
  perfil: u?.perfilCiaac || "—",
});

function PerfilPage() {
  const navigate = useNavigate();
  const user = useSessionUser();
  const stats = useStore(() => (user ? studentStats(user.id) : null));
  const progreso = useStore(() =>
    user
      ? progresoPorRuta(user.id)
      : { ciaac: [] as RutaPerf[], lineaAerea: [] as RutaPerf[], aeronave: [] as RutaPerf[] },
  );
  const hasBiblioteca = useStore(() =>
    user ? getActivity(user.id).some((a) => a.kind === "biblioteca") : false,
  );
  const sim80 = useStore(() =>
    user ? getSimAttempts(user.id).some((a) => a.scorePct >= 80) : false,
  );

  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [info, setInfo] = useState<Info>(() => buildInfo(user));
  const [draft, setDraft] = useState<Info>(info);
  // Antes vivían después del early return: los hooks deben correr siempre.
  const [focoRuta, setFocoRuta] = useState<"ciaac" | "linea-aerea">(user?.focoRuta ?? "ciaac");
  const [focoMateria, setFocoMateria] = useState<string>(user?.focoMateria ?? "");
  const [guardandoFoco, setGuardandoFoco] = useState(false);

  if (!user || !stats) return null;

  /** Quien se prepara para línea aérea no tiene examen CIAAC que agendar. */
  const enfocadoLineaAerea = user.focoRuta === "linea-aerea";

  const startEdit = () => {
    // En edición, la fecha CIAAC se maneja como "YYYY-MM-DD" (input type="date").
    setDraft({ ...buildInfo(user), ciaac: user.fechaCiaac ?? "" });
    setEditing(true);
  };
  const saveEdit = () => {
    updateUser(user.id, {
      nombre: draft.nombre.trim() || user.nombre,
      whatsapp: draft.whatsapp.trim(),
      escuela: draft.escuela.trim(),
      fechaCiaac: draft.ciaac || null,
    });
    setInfo({
      ...draft,
      nombre: draft.nombre.trim() || user.nombre,
      ciaac: fmtFechaCiaac(draft.ciaac || null),
    });
    setEditing(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 10000);
  };

  /**
   * El enfoque se elige y luego se guarda: cambiar de CIAAC a Línea Aérea
   * reescribe medio dashboard, así que conviene confirmarlo. Al guardar se
   * espera al flush para que la nube (y Yaris) vean el cambio de inmediato.
   */
  const setFoco = (ruta: "ciaac" | "linea-aerea", materia: string) => {
    setFocoRuta(ruta);
    setFocoMateria(ruta === "ciaac" ? materia : "");
  };

  const focoSucio =
    focoRuta !== (user.focoRuta ?? "ciaac") ||
    (focoRuta === "ciaac" && focoMateria !== (user.focoMateria ?? ""));

  const guardarFoco = async () => {
    if (!focoSucio || guardandoFoco) return;
    setGuardandoFoco(true);
    updateUser(user.id, {
      focoRuta: focoRuta,
      focoMateria: focoRuta === "ciaac" ? focoMateria || null : null,
    });
    try {
      await flushCloudWrites();
    } catch {
      /* el debounce reintenta */
    }
    setGuardandoFoco(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 10000);
  };

  const memberSince = (() => {
    const d = new Date(user.createdAt).toLocaleDateString("es-MX", {
      month: "short",
      year: "numeric",
    });
    return d.charAt(0).toUpperCase() + d.slice(1);
  })();

  const verPlan = () => {
    navigate({ to: "/" });
    setTimeout(() => {
      document.getElementById("precios")?.scrollIntoView({ behavior: "smooth" });
    }, 350);
  };

  const cerrarSesion = () => {
    logout();
    navigate({ to: "/login" });
  };

  const fieldStyle: React.CSSProperties = {
    fontSize: ".88rem",
    color: "var(--fd-text, #081A35)",
    fontWeight: 500,
    padding: "9px 12px",
    borderRadius: 8,
    width: "100%",
    fontFamily: "'Manrope', sans-serif",
  };
  const displayStyle: React.CSSProperties = {
    ...fieldStyle,
    background: "var(--fd-panel, #f8f9ff)",
    border: "1px solid var(--fd-border, #EEE1C5)",
  };
  const inputStyle: React.CSSProperties = {
    ...fieldStyle,
    background: "var(--fd-panel, white)",
    border: "2px solid #163D70",
    outline: "none",
  };

  const infoField = (label: string, field: keyof Info, type: "text" | "date" = "text") => (
    <div style={{ flex: "1 1 240px", minWidth: 0 }}>
      <label
        htmlFor={editing ? `profile-${field}` : undefined}
        style={{
          fontSize: ".75rem",
          fontWeight: 700,
          color: "var(--fd-muted, #4A5872)",
          marginBottom: 5,
          display: "block",
        }}
      >
        {label}
      </label>
      {editing ? (
        <input
          id={`profile-${field}`}
          type={type}
          readOnly={field === "email"}
          aria-describedby={field === "email" ? "profile-email-help" : undefined}
          value={draft[field]}
          onChange={(e) => setDraft((d) => ({ ...d, [field]: e.target.value }))}
          style={inputStyle}
        />
      ) : (
        <div style={displayStyle}>{info[field] || "—"}</div>
      )}
      {editing && field === "email" && (
        <p id="profile-email-help" style={{ fontSize: ".75rem", marginTop: 5 }}>
          El correo de inicio de sesión no se modifica desde el perfil.
        </p>
      )}
    </div>
  );

  return (
    <div
      className="fd-profile-layout"
      style={{
        fontFamily: "'Manrope', sans-serif",
        maxWidth: 900,
        position: "relative",
        isolation: "isolate",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: "-24px -24px auto -24px",
          height: 320,
          zIndex: 0,
          pointerEvents: "none",
          opacity: 0.55,
        }}
      >
        <PlaneField count={8} />
      </div>
      <style>{`@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}`}</style>

      {/* Editorial header */}
      <header
        className="fd-native-header"
        style={{ position: "relative", zIndex: 1, marginBottom: 28, paddingTop: 8 }}
      >
        <div
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: "0.68rem",
            letterSpacing: "0.22em",
            color: "var(--fd-muted, #4A5872)",
            textTransform: "uppercase",
            marginBottom: 10,
          }}
        >
          Mi cuenta · Perfil de piloto
        </div>
        <h1
          style={{
            fontFamily: "'Instrument Serif', serif",
            fontStyle: "italic",
            fontWeight: 400,
            fontSize: "clamp(2rem, 5vw, 3rem)",
            lineHeight: 1.05,
            color: "var(--fd-text, #081A35)",
            margin: 0,
          }}
        >
          Tu perfil,{" "}
          <em style={{ color: "var(--fd-gold, #7A5C1E)" }}>
            {info.nombre.split(" ")[0] || "piloto"}
          </em>
          .
        </h1>
        <div
          style={{
            marginTop: 10,
            maxWidth: 520,
            fontSize: "0.92rem",
            color: "var(--fd-muted, #4A5872)",
            lineHeight: 1.55,
          }}
        >
          {enfocadoLineaAerea
            ? "Tus datos, tu enfoque y tu progreso rumbo a la línea aérea, en un solo tablero."
            : "Tus datos, tu enfoque y tu progreso rumbo al CIAAC, en un solo tablero."}
        </div>
        <div
          aria-hidden="true"
          style={{
            marginTop: 14,
            height: 1,
            background: "linear-gradient(90deg, #081A35 0%, transparent 70%)",
          }}
        />
      </header>

      {/* Save flash */}
      {saved && (
        <div
          style={{
            position: "fixed",
            top: 80,
            right: 24,
            background: "#2ecc71",
            color: "white",
            padding: "10px 18px",
            borderRadius: "var(--fd-radius, 10px)",
            fontWeight: 700,
            fontSize: ".85rem",
            zIndex: 200,
            boxShadow: "0 4px 16px rgba(46,204,113,.4)",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Icon n="check" size={16} /> ¡Perfil actualizado!
        </div>
      )}

      {/* Profile hero */}
      <div
        className="fd-profile-hero"
        style={{
          background: "linear-gradient(135deg,#081A35,#2a2a4e)",
          borderRadius: "var(--fd-radius, 20px)",
          padding: "clamp(18px,4vw,28px)",
          display: "flex",
          alignItems: "center",
          gap: "clamp(14px,3vw,24px)",
          marginBottom: 24,
          position: "relative",
          overflow: "hidden",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -60,
            right: -60,
            width: 220,
            height: 220,
            background: "radial-gradient(circle,rgba(90,134,203,.2) 0%,transparent 70%)",
            borderRadius: "50%",
            pointerEvents: "none",
          }}
        />

        {/* Avatar (foto real o iniciales) */}
        <div style={{ position: "relative", flexShrink: 0, zIndex: 1 }}>
          <AvatarPicker
            userId={user.id}
            path={user.avatarPath}
            initials={initialsOf(info.nombre)}
            onChange={(p) => updateUser(user.id, { avatarPath: p })}
          />
        </div>

        <div style={{ flex: "1 1 200px", zIndex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: "'Instrument Serif', serif",
              fontSize: "clamp(1.25rem,4.5vw,1.6rem)",
              color: "white",
              fontWeight: 900,
              marginBottom: 4,
            }}
          >
            {info.nombre.split(" ").slice(0, 2).join(" ")}
          </div>
          <div
            style={{
              fontSize: ".82rem",
              color: "rgba(255,255,255,.5)",
              marginBottom: 10,
              overflowWrap: "anywhere",
            }}
          >
            {info.email}
            {user.whatsapp ? ` · ${maskPhone(user.whatsapp)}` : ""}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: "var(--fd-radius, 20px)",
                fontSize: ".72rem",
                fontWeight: 700,
                background: "#C7A052",
                color: "var(--fd-text, #081A35)",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Icon n="plane" size={13} /> {planLabel(user)}
            </span>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: "var(--fd-radius, 20px)",
                fontSize: ".72rem",
                fontWeight: 700,
                background: "rgba(255,255,255,.1)",
                color: "rgba(255,255,255,.8)",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Icon n="flame" size={13} /> {stats.streak} {stats.streak === 1 ? "día" : "días"} de
              racha
            </span>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: "var(--fd-radius, 20px)",
                fontSize: ".72rem",
                fontWeight: 700,
                background: "rgba(255,255,255,.08)",
                color: "rgba(255,255,255,.6)",
              }}
            >
              Miembro desde {memberSince}
            </span>
          </div>
        </div>

        <div style={{ zIndex: 1, flexShrink: 0 }}>
          <PathyMark size={72} float />
        </div>
      </div>

      {/* Información personal — arriba del todo: es lo que se viene a editar */}
      <div
        className="fd-profile-info"
        style={{
          background: "var(--fd-panel, white)",
          borderRadius: "var(--fd-radius, 16px)",
          padding: 20,
          boxShadow: "0 2px 10px rgba(22,61,112,.06)",
          marginBottom: 18,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 14,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              fontSize: ".78rem",
              fontWeight: 700,
              color: "var(--fd-muted, #4A5872)",
              textTransform: "uppercase",
              letterSpacing: ".5px",
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <Icon n="user" size={15} /> Información personal
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {editing && (
              <button
                onClick={() => setEditing(false)}
                style={{
                  padding: "8px 16px",
                  borderRadius: 9,
                  fontSize: ".84rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "'Manrope', sans-serif",
                  background: "var(--fd-panel, white)",
                  color: "var(--fd-muted, #4A5872)",
                  border: "1px solid var(--fd-border, #EEE1C5)",
                }}
              >
                Cancelar
              </button>
            )}
            <button
              onClick={editing ? saveEdit : startEdit}
              style={{
                padding: "8px 18px",
                borderRadius: 9,
                fontSize: ".84rem",
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: "'Manrope', sans-serif",
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: editing ? "#163D70" : "var(--fd-panel, white)",
                color: editing ? "white" : "var(--fd-text, #163D70)",
                border: "2px solid #163D70",
                transition: "all .2s",
              }}
            >
              {editing ? (
                <>
                  <Icon n="check" size={15} /> Guardar cambios
                </>
              ) : (
                <>
                  <Icon n="pencil" size={15} /> Editar perfil
                </>
              )}
            </button>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {infoField("Nombre completo", "nombre")}
            {infoField("Correo electrónico", "email")}
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {infoField("WhatsApp", "whatsapp")}
            {infoField("Escuela de aviación", "escuela")}
          </div>
          {/* La fecha alimenta la cuenta regresiva del inicio, así que debe
              poder editarse en las dos rutas: sólo cambia cómo se llama. Si se
              ocultaba en Línea Aérea, el inicio mandaba a un campo inexistente. */}
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {infoField(
              enfocadoLineaAerea ? "Fecha estimada de tu examen" : "Fecha estimada del CIAAC",
              "ciaac",
              "date",
            )}
            <div style={{ flex: 1 }} />
          </div>
        </div>
      </div>

      {/* Recorrido guiado de Pathy: se repite cuando se quiera, no sólo al
          primer inicio de sesión. */}
      <div
        className="fd-profile-tour"
        style={{
          background: "var(--fd-panel, white)",
          border: "1px solid var(--fd-border, #EEE1C5)",
          borderRadius: "var(--fd-radius, 16px)",
          padding: "16px 20px",
          marginBottom: 18,
          display: "flex",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <PathyMark size={48} />
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div
            style={{
              fontSize: ".95rem",
              fontWeight: 700,
              color: "var(--fd-text, #081A35)",
              marginBottom: 3,
            }}
          >
            Recorrido guiado de Pathy
          </div>
          <div style={{ fontSize: ".82rem", color: "var(--fd-muted, #4A5872)", lineHeight: 1.5 }}>
            Pathy te muestra en un minuto dónde está cada destino de tu cabina y cómo moverte entre
            ellos.
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate({ to: "/dashboard", search: { tour: 1 } as never })}
          style={{
            padding: "11px 18px",
            minHeight: 44,
            borderRadius: "var(--fd-radius, 10px)",
            border: "none",
            background: "#C7A052",
            color: "#02070F",
            fontFamily: "'Manrope', sans-serif",
            fontWeight: 800,
            fontSize: ".86rem",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
          }}
        >
          <Icon n="compass" size={16} /> Iniciar recorrido
        </button>
      </div>

      {/* Enfoque de estudio */}
      <div
        style={{
          background: "var(--fd-panel, white)",
          borderRadius: "var(--fd-radius, 16px)",
          padding: 20,
          boxShadow: "0 2px 10px rgba(22,61,112,.06)",
          marginBottom: 24,
        }}
      >
        <div
          style={{
            fontSize: ".78rem",
            fontWeight: 700,
            color: "var(--fd-muted, #4A5872)",
            textTransform: "uppercase",
            letterSpacing: ".5px",
            marginBottom: 6,
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
          }}
        >
          <Icon n="target" size={15} /> Materia en la que te enfocas
        </div>
        <div
          style={{
            fontSize: ".82rem",
            color: "var(--fd-muted, #4A5872)",
            marginBottom: 14,
            lineHeight: 1.5,
          }}
        >
          Define qué te muestra el inicio de tu dashboard y los atajos de estudio.
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          {[
            {
              id: "ciaac" as const,
              label: "CIAAC",
              icon: "help",
              desc: "Las 12 materias del examen",
            },
            {
              id: "linea-aerea" as const,
              label: "Línea Aérea",
              icon: "plane",
              desc: "Manuales de la convocatoria",
            },
          ].map((r) => {
            const sel = focoRuta === r.id;
            return (
              <button
                key={r.id}
                onClick={() => setFoco(r.id, focoMateria)}
                style={{
                  flex: 1,
                  minWidth: "min(200px, 100%)",
                  textAlign: "left",
                  padding: "12px 14px",
                  borderRadius: "var(--fd-radius, 12px)",
                  border: `2px solid ${sel ? "#163D70" : "#EEE1C5"}`,
                  background: sel ? "rgba(22,61,112,.06)" : "var(--fd-panel, white)",
                  cursor: "pointer",
                  fontFamily: "'Manrope', sans-serif",
                  transition: "all .2s",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 3,
                    color: sel ? "var(--fd-text, #163D70)" : "var(--fd-text, #081A35)",
                  }}
                >
                  <Icon n={r.icon as never} size={16} />
                  <span style={{ fontSize: ".9rem", fontWeight: 700 }}>{r.label}</span>
                  {sel && (
                    <span
                      style={{
                        marginLeft: "auto",
                        fontSize: ".68rem",
                        fontWeight: 700,
                        color: "var(--fd-text, #163D70)",
                      }}
                    >
                      Activo
                    </span>
                  )}
                </div>
                <div style={{ fontSize: ".76rem", color: "var(--fd-muted, #4A5872)" }}>
                  {r.desc}
                </div>
              </button>
            );
          })}
        </div>
        {focoRuta === "ciaac" && (
          <label style={{ display: "block" }}>
            <span
              style={{
                fontSize: ".75rem",
                fontWeight: 700,
                color: "var(--fd-muted, #4A5872)",
                marginBottom: 5,
                display: "block",
              }}
            >
              Materia prioritaria
            </span>
            <select
              value={focoMateria}
              onChange={(e) => setFoco("ciaac", e.target.value)}
              style={{
                ...displayStyle,
                background: "var(--fd-panel, white)",
                cursor: "pointer",
                maxWidth: 360,
              }}
            >
              <option value="">Sin materia prioritaria</option>
              {MATERIAS_DEF.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginTop: 16,
            flexWrap: "wrap",
          }}
        >
          <button
            onClick={() => void guardarFoco()}
            disabled={!focoSucio || guardandoFoco}
            style={{
              padding: "12px 20px",
              borderRadius: "var(--fd-radius, 10px)",
              border: "none",
              minHeight: 44,
              fontFamily: "'Manrope', sans-serif",
              fontWeight: 700,
              fontSize: ".86rem",
              color: !focoSucio || guardandoFoco ? "var(--fd-muted, #4A5872)" : "white",
              cursor: !focoSucio || guardandoFoco ? "not-allowed" : "pointer",
              background: !focoSucio || guardandoFoco ? "var(--fd-panel-alt, #C9D6E8)" : "#163D70",
            }}
          >
            {guardandoFoco ? "Guardando…" : "Guardar enfoque"}
          </button>
          {focoSucio && !guardandoFoco && (
            <span style={{ fontSize: ".76rem", color: "var(--fd-gold, #7A5C1E)", fontWeight: 600 }}>
              Tienes cambios sin guardar
            </span>
          )}
        </div>
      </div>

      {/* Stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        {[
          { icon: "flame", val: String(stats.streak), label: "Días de racha" },
          { icon: "help", val: stats.answered.toLocaleString(), label: "Preguntas respondidas" },
          { icon: "doc", val: String(stats.simCount), label: "Simuladores hechos" },
          { icon: "timer", val: `${stats.studyHours}h`, label: "Tiempo de estudio" },
        ].map((s) => (
          <div
            key={s.label}
            style={{
              background: "var(--fd-panel, white)",
              borderRadius: "var(--fd-radius, 14px)",
              padding: "16px 18px",
              boxShadow: "0 2px 10px rgba(22,61,112,.06)",
              textAlign: "center",
            }}
          >
            <div
              style={{
                marginBottom: 6,
                display: "flex",
                justifyContent: "center",
                color: "var(--fd-text, #163D70)",
              }}
            >
              <Icon n={s.icon as never} size={22} />
            </div>
            <div
              style={{
                fontFamily: "'Instrument Serif', serif",
                fontSize: "1.6rem",
                fontWeight: 900,
                color: "var(--fd-text, #081A35)",
                lineHeight: 1,
                marginBottom: 4,
              }}
            >
              {s.val}
            </div>
            <div style={{ fontSize: ".72rem", color: "var(--fd-muted, #4A5872)" }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Plan card */}
      <div
        style={{
          background: "linear-gradient(135deg,#163D70,#5A86CB)",
          borderRadius: "var(--fd-radius, 14px)",
          padding: "18px 20px",
          marginBottom: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h3
            style={{
              fontSize: "1rem",
              fontWeight: 700,
              color: "white",
              marginBottom: 4,
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <Icon n="plane" size={18} /> {planLabel(user)} — FlightPath
          </h3>
          <p style={{ fontSize: ".8rem", color: "rgba(255,255,255,.75)" }}>
            {/* accessEnd también queda en cuentas Básica (prueba vencida, Stripe
                cancelado): sólo se anuncia "acceso completo" si sigue vigente. */}
            {isPaid(user) && user.accessEnd
              ? `Acceso completo hasta el ${fmtFechaLarga(user.accessEnd)}`
              : isExpiredTrial(user) && user.accessEnd
                ? `Tu prueba de Pro terminó el ${fmtFechaLarga(user.accessEnd)} — actualiza tu plan`
                : "Acceso básico — actualiza tu plan"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexShrink: 0 }}>
          <button
            onClick={verPlan}
            style={{
              padding: "9px 18px",
              background: "var(--fd-panel, white)",
              color: "var(--fd-text, #163D70)",
              border: "none",
              borderRadius: 8,
              fontSize: ".82rem",
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "'Manrope', sans-serif",
            }}
          >
            Ver plan
          </button>
          <button
            onClick={cerrarSesion}
            style={{
              padding: "9px 18px",
              background: "rgba(255,255,255,.15)",
              color: "white",
              border: "1px solid rgba(255,255,255,.3)",
              borderRadius: 8,
              fontSize: ".82rem",
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "'Manrope', sans-serif",
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </div>

      {/* Logros */}
      <div className="fd-profile-logros">
        <LogrosPanel userId={user.id} />
      </div>

      <FlightPointsPanel />

      {/* Progreso, separado por ruta */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(min(320px,100%),1fr))",
          gap: 18,
          marginBottom: 24,
        }}
      >
        <ProgresoCard titulo="Progreso — CIAAC" icon="help" filas={progreso.ciaac} />
        <ProgresoCard titulo="Progreso — Línea Aérea" icon="plane" filas={progreso.lineaAerea} />
      </div>

      {/* Bitácora del Pilot Aptitude Trainer */}
      <CompassLogCard userId={user.id} verHub style={{ marginBottom: 24 }} />
    </div>
  );
}

/** Barras de aciertos de una ruta (materias del CIAAC o manuales de línea aérea). */
function ProgresoCard({
  titulo,
  icon,
  filas,
}: {
  titulo: string;
  icon: string;
  filas: RutaPerf[];
}) {
  const conDatos = filas.filter((f) => f.avg !== null).length;
  return (
    <div
      style={{
        background: "var(--fd-panel, white)",
        borderRadius: "var(--fd-radius, 16px)",
        padding: 20,
        boxShadow: "0 2px 10px rgba(22,61,112,.06)",
      }}
    >
      <div
        style={{
          fontSize: ".78rem",
          fontWeight: 700,
          color: "var(--fd-muted, #4A5872)",
          textTransform: "uppercase",
          letterSpacing: ".5px",
          marginBottom: 14,
          display: "inline-flex",
          alignItems: "center",
          gap: 7,
        }}
      >
        <Icon n={icon as never} size={15} /> {titulo}
      </div>
      {conDatos === 0 && (
        <div style={{ fontSize: ".82rem", color: "var(--fd-muted, #7E90AD)", marginBottom: 12 }}>
          Aún no tienes cuestionarios de esta ruta. En cuanto hagas el primero verás aquí tu
          porcentaje de aciertos.
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filas.map((m) => {
          const color = colorFor(m.avg);
          return (
            <div key={m.key} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                title={m.name}
                style={{
                  fontSize: ".78rem",
                  color: "var(--fd-text, #081A35)",
                  flex: "1 1 auto",
                  minWidth: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                }}
              >
                <Icon n={m.icon as never} size={16} />
                <span
                  style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                >
                  {m.name}
                </span>
              </span>
              <div
                style={{
                  width: 100,
                  flexShrink: 0,
                  height: 8,
                  background: "var(--fd-panel, #EEE1C5)",
                  borderRadius: "var(--fd-radius, 10px)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    borderRadius: "var(--fd-radius, 10px)",
                    background: color,
                    width: `${m.avg ?? 0}%`,
                    transition: "width .6s ease",
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: ".74rem",
                  fontWeight: 700,
                  width: 36,
                  textAlign: "right",
                  flexShrink: 0,
                  color,
                }}
              >
                {m.avg === null ? "—" : `${m.avg}%`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
