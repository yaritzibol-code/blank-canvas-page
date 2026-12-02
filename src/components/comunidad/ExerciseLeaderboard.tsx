/**
 * Tabla de posiciones de UN ejercicio (AON, Inglés o COMPASS).
 *
 * Se usa al final de un examen (variante «cockpit», sobre el reporte oscuro
 * del módulo) y en Comunidad › Ranking por ejercicio (variante «comunidad»,
 * con los tokens del tablero). Reutiliza el podio y las filas de Comunidad.
 * Los valores llegan calculados del servidor (o, en modo demo, de las
 * sesiones locales); aquí no se ordena ni se filtra nada.
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { useSessionUser } from "@/lib/store";
import { cargarRankingEjercicio } from "@/lib/fp/exercise-ranking-client";
import {
  EXERCISE_ACCENT,
  exerciseName,
  type ExerciseLeaderboardData,
  type ExerciseModule,
  type ExerciseRankingRow,
} from "@/lib/fp/exercise-ranking";
import { BoardSkeleton, Fila, Insignia, Podium } from "./pieces";

type Lang = "es" | "en";

const TXT = {
  es: {
    titulo: "Tabla de posiciones",
    sub: (n: number) =>
      n > 0 ? `Mejor examen de cada piloto · ${n} en el ranking` : "Mejor examen de cada piloto",
    unidad: "pts",
    yo: "Tú",
    quedaste: (p: number, t: number) => `Quedaste #${p} de ${t}`,
    vas: (p: number, t: number) => `Vas #${p} de ${t}`,
    mejor: (s: number) => `Tu mejor marca: ${s} pts`,
    faltan: (x: number, n: number) => `Te faltan ${x} pts para subir al lugar ${n}.`,
    lider: "Vas al frente de este ejercicio.",
    vacio: "Sé el primero en el ranking de este ejercicio",
    vacioSub: "Termina un examen y tu mejor marca aparecerá aquí.",
    error: "No pudimos cargar el ranking.",
    reintentar: "Reintentar",
    noDisp: "El ranking por ejercicio no está disponible sin conexión a la nube.",
    demo: "Demo · sesiones de este navegador",
    sincronizando: "Tu intento todavía no aparece: lo estamos sincronizando.",
    admin: "Cuenta administrativa: ves la tabla, pero no participas.",
    fuera: "Aún no estás en esta tabla: presenta el examen para entrar.",
    zona: "Tu zona del ranking · sólo tú la ves",
    pie: "Sólo cuentan exámenes. Empates: menor tiempo y, después, quien lo logró primero.",
    locale: "es-MX",
  },
  en: {
    titulo: "Leaderboard",
    sub: (n: number) => (n > 0 ? `Best exam per pilot · ${n} ranked` : "Best exam per pilot"),
    unidad: "pts",
    yo: "You",
    quedaste: (p: number, t: number) => `You placed #${p} of ${t}`,
    vas: (p: number, t: number) => `You're #${p} of ${t}`,
    mejor: (s: number) => `Your best: ${s} pts`,
    faltan: (x: number, n: number) => `You need ${x} more pts to move up to #${n}.`,
    lider: "You're leading this exercise.",
    vacio: "Be the first on this exercise's leaderboard",
    vacioSub: "Finish an exam and your best score will show up here.",
    error: "We couldn't load the leaderboard.",
    reintentar: "Try again",
    noDisp: "The exercise leaderboard isn't available without a cloud connection.",
    demo: "Demo · sessions from this browser",
    sincronizando: "Your attempt isn't showing yet — it's still syncing.",
    admin: "Admin account: you can see the table but don't take part.",
    fuera: "You're not on this table yet — take the exam to get in.",
    zona: "Your zone · only you can see it",
    pie: "Only exam attempts count. Ties: shorter time, then whoever got there first.",
    locale: "en-US",
  },
} as const;

function fmtDur(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function detalleDe(r: ExerciseRankingRow, locale: string): string {
  const fecha = new Date(r.fecha).toLocaleDateString(locale, { day: "numeric", month: "short" });
  return `${fecha} · ${fmtDur(r.durationSec)}`;
}

export function ExerciseLeaderboard({
  module,
  exerciseId,
  fresh = false,
  variant = "cockpit",
  lang,
  limit,
}: {
  module: ExerciseModule;
  exerciseId: string;
  /** Al llegar de un examen recién terminado: sincroniza antes y celebra la posición. */
  fresh?: boolean;
  variant?: "cockpit" | "comunidad";
  /** Por defecto: inglés en el módulo Inglés, español en AON y COMPASS. */
  lang?: Lang;
  limit?: number;
}) {
  const user = useSessionUser();
  const t = TXT[lang ?? (module === "english" ? "en" : "es")];
  const acento = EXERCISE_ACCENT[module];
  const [datos, setDatos] = useState<ExerciseLeaderboardData | null>(null);
  const [estado, setEstado] = useState<"cargando" | "listo" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const viewerId = user?.id ?? "";

  useEffect(() => {
    if (!viewerId) return;
    let vivo = true;
    setEstado("cargando");
    cargarRankingEjercicio({ module, exerciseId, viewerId, fresh, limit })
      .then((d) => {
        if (!vivo) return;
        setDatos(d);
        setEstado("listo");
      })
      .catch((error: unknown) => {
        if (!vivo) return;
        console.warn("[Ranking] No se pudo cargar el ranking del ejercicio", error);
        setEstado("error");
      });
    return () => {
      vivo = false;
    };
  }, [module, exerciseId, viewerId, fresh, limit, intento]);

  const reintentar = useCallback(() => setIntento((n) => n + 1), []);

  const d = estado === "listo" ? datos : null;
  const podio = d?.top.slice(0, 3) ?? [];
  const resto = d?.top.slice(3) ?? [];
  const nombre = exerciseName(module, exerciseId);

  return (
    <section
      className={`cm-root xl-board ${variant === "cockpit" ? "cm-cockpit cm-card p-4 sm:p-6" : ""}`}
      style={{ ["--cm-acento" as string]: acento }}
      aria-label={`${t.titulo} · ${nombre}`}
      aria-busy={estado === "cargando"}
      data-testid="exercise-leaderboard"
    >
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <span className="cm-rank-icon">
          <Icon n="trophy" size={18} sw={1.8} />
        </span>
        <div className="min-w-0 flex-[1_1_200px]">
          <h2 className="cm-display cm-ink text-[19px] leading-tight sm:text-[21px]">
            {t.titulo} · {nombre}
          </h2>
          <p className="cm-muted text-[12.5px]">{t.sub(d?.total ?? 0)}</p>
        </div>
        {d?.demo && <span className="xl-chip-demo">{t.demo}</span>}
      </header>

      {estado === "listo" && d && d.disponible && <Resumen d={d} fresh={fresh} t={t} />}

      {estado === "cargando" ? (
        <BoardSkeleton />
      ) : estado === "error" ? (
        <div className="cm-card-2 grid place-items-center gap-3 px-5 py-8 text-center" role="alert">
          <Icon n="alert" size={22} className="cm-muted" />
          <p className="cm-ink text-[14px] font-bold">{t.error}</p>
          <button type="button" className="cm-btn" onClick={reintentar}>
            <Icon n="refresh" size={14} /> {t.reintentar}
          </button>
        </div>
      ) : !d || !d.disponible ? (
        <p className="cm-card-2 cm-muted px-4 py-4 text-[13px]">{t.noDisp}</p>
      ) : d.top.length === 0 ? (
        <div className="cm-card-2 cm-pop grid place-items-center gap-2 px-6 py-10 text-center">
          <Insignia callsign={`${module} ${exerciseId}`} size={52} />
          <p className="cm-display cm-ink text-[17px]">{t.vacio}</p>
          <p className="cm-muted max-w-sm text-[13px]">{t.vacioSub}</p>
        </div>
      ) : (
        <div key={`${module}-${exerciseId}`} className="cm-swap grid gap-5">
          <Podium filas={podio} unidad={t.unidad} acento={acento} etiquetaYo={t.yo} />
          {resto.length > 0 && (
            <div className="grid gap-1.5">
              {resto.map((r, i) => (
                <Fila
                  key={r.userId}
                  r={r}
                  unidad={t.unidad}
                  acento={acento}
                  i={i}
                  etiquetaYo={t.yo}
                  detalle={detalleDe(r, t.locale)}
                />
              ))}
            </div>
          )}
          {d.yo.length > 0 && (
            <div
              className="grid gap-2 border-t border-dashed pt-4"
              style={{ borderColor: "var(--cm-border-strong)" }}
            >
              <div className="flex items-center gap-2">
                <Icon n="lock" size={13} className="cm-muted" />
                <p className="cm-tour-step">{t.zona}</p>
              </div>
              {d.yo.map((r, i) => (
                <Fila
                  key={r.userId}
                  r={r}
                  unidad={t.unidad}
                  acento={acento}
                  i={i}
                  etiquetaYo={t.yo}
                  detalle={detalleDe(r, t.locale)}
                />
              ))}
            </div>
          )}
          <p className="cm-muted-2 text-[11.5px] leading-snug">{t.pie}</p>
        </div>
      )}
    </section>
  );
}

/** Franja con mi posición, mi mejor marca y cuánto me falta para subir. */
function Resumen({
  d,
  fresh,
  t,
}: {
  d: ExerciseLeaderboardData;
  fresh: boolean;
  t: (typeof TXT)[Lang];
}) {
  let principal: string | null = null;
  let detalle: string | null = null;
  if (d.esAdmin) {
    principal = t.admin;
  } else if (d.miPosicion !== null) {
    principal = (fresh ? t.quedaste : t.vas)(d.miPosicion, d.total);
    detalle =
      d.faltan !== null && d.posicionArriba !== null
        ? t.faltan(d.faltan, d.posicionArriba)
        : d.miPosicion === 1
          ? t.lider
          : null;
  } else if (fresh) {
    principal = t.sincronizando;
  } else if (d.total > 0) {
    principal = t.fuera;
  }
  if (!principal) return null;
  const conPosicion = !d.esAdmin && d.miPosicion !== null;
  return (
    <div className={`xl-banner cm-pop mb-5 ${conPosicion ? "is-ranked" : ""}`} role="status">
      {conPosicion && <span className="xl-banner-pos cm-display">#{d.miPosicion}</span>}
      <div className="min-w-0">
        <p className="cm-display cm-ink text-[17px] leading-tight sm:text-[19px]">{principal}</p>
        {conPosicion && d.miMejor !== null && (
          <p className="cm-muted text-[12.5px]">{t.mejor(d.miMejor)}</p>
        )}
        {detalle && <p className="xl-banner-up text-[13px] font-bold">{detalle}</p>}
      </div>
    </div>
  );
}

/**
 * Enlace discreto «Ver ranking de este ejercicio» que despliega la tabla
 * (reportes de práctica o reportes abiertos desde el historial).
 */
export function ExerciseLeaderboardToggle({
  module,
  exerciseId,
  lang,
}: {
  module: ExerciseModule;
  exerciseId: string;
  lang?: Lang;
}) {
  const [abierto, setAbierto] = useState(false);
  const en = (lang ?? (module === "english" ? "en" : "es")) === "en";
  return (
    <div className="xl-toggle">
      <button
        type="button"
        className="xl-link"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <Icon n="trophy" size={14} />
        {abierto
          ? en
            ? "Hide leaderboard"
            : "Ocultar ranking"
          : en
            ? "See this exercise's leaderboard"
            : "Ver ranking de este ejercicio"}
      </button>
      {abierto && <ExerciseLeaderboard module={module} exerciseId={exerciseId} lang={lang} />}
    </div>
  );
}
