/**
 * Pilot Aptitude Trainer — hub del módulo "Compass" de FlightPath.
 *
 * Siete ejercicios procedurales (Control, Slalom, Memoria, Cálculo,
 * Orientación, Multitarea y Lógica) con práctica por niveles, examen fijo y
 * simulacro compacto. Todo determinista por seed, con scoring versionado en el
 * cliente y tendencias que sólo comparan sesiones comparables.
 *
 * Aviso permanente (ver `COMPLIANCE.md`): entrenamiento independiente. Los
 * ejercicios son originales, no provienen de EPST/COMPASS ni de ninguna
 * aerolínea, y el score no equivale a una calificación oficial.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { sfx } from "@/lib/app-sfx";
import { useEffect, useMemo, useRef, useState } from "react";
import { beginCompassPractice, markPracticeSession } from "@/lib/fp/practice.functions";
import { rewardCompass } from "@/lib/fp/practice-client";
import { Icon } from "@/components/ui/fp-icon";
import { ModuleHeader } from "@/components/shared/ModuleHeader";
import {
  BASICA_COMPASS_MAX_LEVEL,
  canStartCompass,
  isPaid,
  compassModuleStats,
  compassProfile,
  getCompassSessions,
  saveCompassSession,
  useSessionUser,
  useStore,
  uid,
  type CompassSessionRecord,
} from "@/lib/store";
import {
  buildRunConfig,
  COMPASS_MODULE_MAP,
  COMPASS_MODULES,
  SIMULACRO_COMPACTO,
  SIMULACRO_MIN_APROX,
  type CompassModuleDef,
} from "@/modules/compass/config";
import { newSeed, deriveSeed } from "@/modules/compass/rng";
import type {
  CompassMode,
  CompassModuleId,
  CompassResult,
  CompassRunConfig,
} from "@/modules/compass/types";
import { ControlGame } from "@/components/compass/ControlGame";
import { SlalomGame } from "@/components/compass/SlalomGame";
import { MemoriaGame } from "@/components/compass/MemoriaGame";
import { CalculoGame } from "@/components/compass/CalculoGame";
import { OrientacionGame } from "@/components/compass/OrientacionGame";
import { MultitareaGame } from "@/components/compass/MultitareaGame";
import { LogicaGame } from "@/components/compass/LogicaGame";
import { RadarChart } from "@/components/compass/RadarChart";
import { COMPASS_STAGE_ART } from "@/components/compass/art";
import { ModuleCover } from "@/components/compass/ModuleCover";
import {
  CButton,
  CCard,
  Eyebrow,
  GameStage,
  MetricChip,
  ScoreRing,
  GOLD,
  GOLD2,
  GREEN,
  LINE,
  MONO,
  NAVY,
  RED,
  ROSE,
  SANS,
  SERIF,
} from "@/components/compass/ui";

import { UpgradeModal } from "@/components/shared/UpgradeModal";
import {
  ExerciseLeaderboard,
  ExerciseLeaderboardToggle,
} from "@/components/comunidad/ExerciseLeaderboard";
import { LockGlyph, PlanLockNote } from "@/components/shared/PlanLockNote";

export const Route = createFileRoute("/dashboard/compass")({
  component: CompassPage,
});

const GAME: Record<
  CompassModuleId,
  (p: {
    cfg: CompassRunConfig;
    onFinish: (r: CompassResult) => void;
    onQuit: () => void;
  }) => React.ReactNode
> = {
  control: ControlGame,
  slalom: SlalomGame,
  memoria: MemoriaGame,
  calculo: CalculoGame,
  orientacion: OrientacionGame,
  multitarea: MultitareaGame,
  logica: LogicaGame,
};

type Fase =
  | { t: "hub" }
  | { t: "briefing"; moduleId: CompassModuleId; mode: CompassMode }
  | { t: "run"; cfg: CompassRunConfig }
  | { t: "debrief"; record: CompassSessionRecord; tendencia: number | null }
  | { t: "sim-intro" }
  | { t: "sim-inter"; nextIdx: number }
  | { t: "sim-final"; records: CompassSessionRecord[] };

function fmtFecha(iso: string): string {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

function fmtDur(sec: number): string {
  if (sec >= 90) return `${Math.round(sec / 60)} min`;
  return `${sec} s`;
}

const MODO_LABEL: Record<CompassMode, string> = {
  practica: "Práctica",
  examen: "Examen",
  simulacro: "Simulacro",
};

function CompassPage() {
  const user = useSessionUser();
  const [fase, setFase] = useState<Fase>({ t: "hub" });
  const [nivel, setNivel] = useState(1);
  /** Popup de Pro cuando el plan Básica pide algo bloqueado. */
  const [upgrade, setUpgrade] = useState<string | null>(null);
  const runRef = useRef<string | null>(null);
  const launchRef = useRef(false);
  const finishRef = useRef(false);
  const mountedRef = useRef(false);
  const launchTokenRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      launchTokenRef.current++;
      if (runRef.current) void markPracticeSession({ data: { id: runRef.current, action: "abandoned" } }).catch(() => {});
    };
  }, []);
  // Estado del simulacro en curso (fuera del render de cada juego).
  const simRef = useRef<{ id: string; seed: number; records: CompassSessionRecord[] }>({
    id: "",
    seed: 0,
    records: [],
  });

  const profile = useStore(() => (user ? compassProfile(user.id) : null));
  const sessions = useStore(() => (user ? getCompassSessions(user.id) : []));
  const statsByModule = useStore(() => {
    if (!user) return null;
    return Object.fromEntries(
      COMPASS_MODULES.map((m) => [m.id, compassModuleStats(user.id, m.id)]),
    ) as Record<CompassModuleId, ReturnType<typeof compassModuleStats>>;
  });

  if (!user || !profile || !statsByModule) return null;

  /**
   * Plan Básica: Práctica en Nivel 1 de cada módulo. El examen de módulo, el
   * simulacro y los niveles 2-5 se bloquean en `launch`, la única puerta a una
   * sesión, además de llevar candado en los botones.
   */
  const paid = isPaid(user);
  const maxNivel = paid ? Infinity : BASICA_COMPASS_MAX_LEVEL;
  const lockedMsg = `Tu plan Básica incluye la Práctica en Nivel ${BASICA_COMPASS_MAX_LEVEL} de los siete módulos. Con Pro entrenas los niveles 1-5, presentas el examen de cada módulo y el simulacro compacto.`;
  const upgradeModal = (
    <UpgradeModal
      open={upgrade !== null}
      onClose={() => setUpgrade(null)}
      feature="COMPASS completo"
      benefit={upgrade ?? undefined}
      userId={user.id}
    />
  );

  /* ── Acciones ── */

  const abrirBriefing = (moduleId: CompassModuleId, mode: CompassMode) => {
    setNivel(Math.min(statsByModule[moduleId].nivelSugerido, maxNivel));
    setFase({ t: "briefing", moduleId, mode });
  };

  const launch = async (cfg: CompassRunConfig, newBatch = false) => {
    const gate = canStartCompass({ user, mode: cfg.mode, level: cfg.level });
    if (!gate.allowed) {
      setUpgrade(gate.reason ?? lockedMsg);
      return;
    }
    if (launchRef.current) return;
    launchRef.current = true;
    const launchToken = ++launchTokenRef.current;
    finishRef.current = false;
    runRef.current = null;
    try {
      const run = await beginCompassPractice({ data: { moduleId: cfg.moduleId, mode: cfg.mode, level: cfg.level,
        ...(cfg.mode === "simulacro" && !newBatch ? { simulacroId: simRef.current.id } : {}), newBatch } });
      if (!mountedRef.current || launchToken !== launchTokenRef.current) {
        void markPracticeSession({ data: { id: run.id, action: "abandoned" } }).catch(() => {});
        return;
      }
      runRef.current = run.id;
      if (cfg.mode === "simulacro") simRef.current.id = run.simulacroId;
      setFase({ t: "run", cfg: run.config });
    } catch (error) {
      // Practice remains available if the reward service is unavailable, but earns no unverified FP.
      console.warn("[FlightPoints] Practice registration unavailable", error);
      if (mountedRef.current && launchToken === launchTokenRef.current) setFase({ t: "run", cfg });
    } finally { launchRef.current = false; }
  };
  const empezar = (moduleId: CompassModuleId, mode: CompassMode, level: number) => {
    void launch(buildRunConfig(moduleId, mode, level, newSeed()));
  };

  const empezarSimulacro = () => {
    simRef.current = { id: uid("sim"), seed: newSeed(), records: [] };
    const b = SIMULACRO_COMPACTO[0];
    void launch(buildRunConfig(b.moduleId, "simulacro", b.level, deriveSeed(simRef.current.seed, 0)), true);
  };

  const alTerminar = async (cfg: CompassRunConfig, r: CompassResult) => {
    if (finishRef.current) return;
    finishRef.current = true;
    sfx.result(r.score);
    const serverSessionId = runRef.current ?? undefined;
    runRef.current = null;
    const record = saveCompassSession({
      serverSessionId,
      userId: user.id,
      mode: cfg.mode,
      level: cfg.level,
      seed: cfg.seed,
      result: r,
      simulacroId: cfg.mode === "simulacro" ? simRef.current.id : undefined,
    });
    if (serverSessionId) await rewardCompass(serverSessionId, r);
    if (!mountedRef.current) return;
    if (cfg.mode !== "simulacro") {
      // La tendencia se lee DESPUÉS de guardar: compara esta sesión contra la
      // mediana de las 3 previas comparables.
      const tendencia = compassModuleStats(user.id, cfg.moduleId).tendencia;
      setFase({ t: "debrief", record, tendencia });
      return;
    }
    simRef.current.records.push(record);
    const nextIdx = simRef.current.records.length;
    if (nextIdx >= SIMULACRO_COMPACTO.length) {
      setFase({ t: "sim-final", records: simRef.current.records });
    } else {
      setFase({ t: "sim-inter", nextIdx });
    }
  };

  const continuarSimulacro = (idx: number) => {
    const b = SIMULACRO_COMPACTO[idx];
    void launch(buildRunConfig(b.moduleId, "simulacro", b.level, deriveSeed(simRef.current.seed, idx)));
  };

  /* ── Vistas ── */

  // Defensa extra: un estado armado a mano no arranca un modo bloqueado.
  if (
    fase.t === "run" &&
    !canStartCompass({ user, mode: fase.cfg.mode, level: fase.cfg.level }).allowed
  ) {
    return (
      <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 720, margin: "0 auto" }}>
        <PlanLockNote
          feature="compass_locked_run"
          userId={user.id}
          title="Esta sesión de COMPASS es parte de Pro"
          text={lockedMsg}
        />
        <CButton variant="ghost" onClick={() => setFase({ t: "hub" })}>
          Volver al hub
        </CButton>
      </div>
    );
  }

  if (fase.t === "run") {
    const Game = GAME[fase.cfg.moduleId];
    return (
      <GameStage art={COMPASS_STAGE_ART[fase.cfg.moduleId]}>
        <div style={{ fontFamily: SANS }}>
          <Game
            cfg={fase.cfg}
            onFinish={(r) => alTerminar(fase.cfg, r)}
            onQuit={() => {
              finishRef.current = true;
              if (runRef.current) void markPracticeSession({ data: { id: runRef.current, action: "abandoned" } }).catch(() => {});
              runRef.current = null;
              setFase({ t: "hub" });
            }}
          />
        </div>
      </GameStage>
    );
  }

  if (fase.t === "briefing") {
    const def = COMPASS_MODULE_MAP[fase.moduleId];
    const esPractica = fase.mode === "practica";
    return (
      <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 820, margin: "0 auto" }}>
        <BriefingView
          def={def}
          mode={fase.mode}
          nivel={nivel}
          setNivel={setNivel}
          onBack={() => { launchTokenRef.current++; setFase({ t: "hub" }); }}
          onStart={() => empezar(fase.moduleId, fase.mode, esPractica ? nivel : def.examenNivel)}
          maxNivel={maxNivel}
          locked={!esPractica && !paid}
          onLocked={() => setUpgrade(lockedMsg)}
          userId={user.id}
        />
        {upgradeModal}
      </div>
    );
  }

  if (fase.t === "debrief") {
    return (
      <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 780, margin: "0 auto" }}>
        <DebriefView
          record={fase.record}
          tendencia={fase.tendencia}
          onRepeat={() => empezar(fase.record.moduleId, fase.record.mode, fase.record.level)}
          onHub={() => setFase({ t: "hub" })}
        />
        {upgradeModal}
      </div>
    );
  }

  if (fase.t === "sim-intro") {
    return (
      <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 720, margin: "0 auto" }}>
        <SimIntroView onBack={() => { launchTokenRef.current++; setFase({ t: "hub" }); }} onStart={empezarSimulacro} />
        {upgradeModal}
      </div>
    );
  }

  if (fase.t === "sim-inter") {
    const next = SIMULACRO_COMPACTO[fase.nextIdx];
    const def = COMPASS_MODULE_MAP[next.moduleId];
    return (
      <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 640, margin: "0 auto" }}>
        <CCard
          style={{
            textAlign: "center",
            padding: "clamp(20px, 4vw, 40px) clamp(18px, 3.5vw, 28px)",
          }}
        >
          <div className="cx-brief-cover" style={{ margin: "0 auto 22px", maxWidth: 420 }}>
            <ModuleCover id={next.moduleId} />
          </div>
          <Eyebrow>
            Simulacro · módulo {fase.nextIdx + 1} de {SIMULACRO_COMPACTO.length}
          </Eyebrow>
          <div
            style={{
              fontFamily: SERIF,
              fontStyle: "italic",
              fontSize: "2rem",
              color: "var(--fd-text, #081A35)",
              marginBottom: 8,
            }}
          >
            Siguiente: <em style={{ color: "var(--fd-gold, #7A5C1E)" }}>{def.nombre}</em>
          </div>
          <p
            style={{
              color: "var(--fd-muted, #4A5872)",
              fontSize: "0.92rem",
              maxWidth: 460,
              margin: "0 auto 8px",
              lineHeight: 1.55,
            }}
          >
            {def.aptitud}.{" "}
            {next.items > 0 ? `${next.items} reactivos.` : `${fmtDur(next.durationSec)} continuos.`}
          </p>
          <p
            style={{
              color: "var(--fd-muted, #4A5872)",
              fontSize: "0.8rem",
              maxWidth: 460,
              margin: "0 auto 20px",
              lineHeight: 1.5,
            }}
          >
            {def.controlesDesktop}
          </p>
          <CButton onClick={() => continuarSimulacro(fase.nextIdx)}>Continuar</CButton>
        </CCard>
      </div>
    );
  }

  if (fase.t === "sim-final") {
    return (
      <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 820, margin: "0 auto" }}>
        <SimFinalView records={fase.records} onHub={() => setFase({ t: "hub" })} />
      </div>
    );
  }

  /* ── Hub ── */
  const ultimas = sessions.slice(0, 8);
  const debilDef = profile.debil ? COMPASS_MODULE_MAP[profile.debil] : null;

  return (
    <div className="cx-hub" style={{ fontFamily: SANS, maxWidth: 1240, margin: "0 auto" }}>
      <ModuleHeader
        eyebrow="Entrenamiento · Aptitudes de selección"
        title="Pilot"
        accent="Aptitude"
        tail=" Trainer"
        subtitle={
          <>
            Entrena las familias de aptitud que miden los screenings en línea de piloto — los de
            tipo COMPASS y los de tipo CUT-E/AON: coordinación, seguimiento, memoria, cálculo,
            orientación y multitarea. Ejercicios originales e infinitos por diseño — imposibles de
            memorizar.
          </>
        }
        aside={
          <span
            style={{
              fontFamily: MONO,
              fontSize: "0.6rem",
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontWeight: 700,
              color: "var(--fd-gold, #7A5C1E)",
              background: `${ROSE}33`,
              border: `1px solid ${ROSE}`,
              padding: "6px 12px",
              borderRadius: 999,
              whiteSpace: "nowrap",
            }}
          >
            Teclado · Mouse · Touch
          </span>
        }
      />

      {/* KPIs + Radar */}
      <div
        className="fp-compass-top"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.35fr) minmax(280px, 1fr)",
          gap: 16,
          marginBottom: 28,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="fd-compass-quick">
            <Eyebrow>Pruebas · práctica por niveles</Eyebrow>
            {COMPASS_MODULES.map((def) => (
              <button key={def.id} type="button" onClick={() => abrirBriefing(def.id, "practica")}>
                <span>
                  {def.nombre}
                  <small>
                    Nivel {Math.min(statsByModule[def.id].nivelSugerido, maxNivel)} · Practicar
                  </small>
                </span>
                <strong>{profile.porModulo[def.id] ?? "—"} ›</strong>
              </button>
            ))}
          </div>

          {/* Simulacro compacto */}
          <div
            className="fd-compass-sim"
            style={{
              background:
                "radial-gradient(120% 120% at 100% 0%, rgba(199,160,82,.2), transparent 55%), linear-gradient(160deg, #0d2a52, #061226)",
              border: `1px solid ${LINE}`,
              boxShadow: "0 24px 50px -30px rgba(0,0,0,.9)",
              color: "white",
              borderRadius: "var(--fd-radius, 22px)",
              padding: "24px 26px",
              position: "relative",
              overflow: "hidden",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <div
              aria-hidden="true"
              style={{ position: "absolute", right: -20, bottom: -24, opacity: 0.1 }}
            >
              <Icon n="compass" size={150} />
            </div>
            <div style={{ position: "relative" }}>
              <div
                style={{
                  fontFamily: MONO,
                  fontSize: "0.6rem",
                  letterSpacing: "0.2em",
                  textTransform: "uppercase",
                  fontWeight: 700,
                  color: ROSE,
                  marginBottom: 8,
                }}
              >
                Batería completa · ~{SIMULACRO_MIN_APROX} min
              </div>
              <div
                style={{
                  fontFamily: SERIF,
                  fontStyle: "italic",
                  fontSize: "1.7rem",
                  lineHeight: 1.15,
                }}
              >
                Simulacro compacto: los siete módulos en secuencia
              </div>
              <p
                style={{
                  marginTop: 8,
                  fontSize: "0.85rem",
                  color: "rgba(255,255,255,0.72)",
                  maxWidth: 520,
                  lineHeight: 1.5,
                }}
              >
                Sin pausas largas y con debrief hasta el final, como en un screening real. Tu perfil
                de aptitudes se actualiza con los siete resultados.
              </p>
              <RutaSimulacro />
            </div>
            <div style={{ position: "relative" }}>
              {paid ? (
                <CButton onClick={() => setFase({ t: "sim-intro" })}>Iniciar simulacro</CButton>
              ) : (
                <CButton
                  onClick={() => setUpgrade(`El simulacro compacto es parte de Pro. ${lockedMsg}`)}
                >
                  <LockGlyph /> Simulacro · Pro
                </CButton>
              )}
            </div>
          </div>
        </div>

        <CCard
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px 14px",
          }}
        >
          <Eyebrow style={{ alignSelf: "flex-start" }}>Perfil de aptitudes</Eyebrow>
          <RadarChart scores={profile.porModulo} />
          <div
            style={{
              fontSize: "0.72rem",
              color: "var(--fd-muted, #4A5872)",
              textAlign: "center",
              lineHeight: 1.45,
            }}
          >
            Mediana de tus últimas 3 sesiones por módulo. Compara contra ti, no contra un corte
            oficial.
          </div>
        </CCard>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 12,
          marginBottom: 28,
        }}
      >
        <KpiMini label="Sesiones" value={String(profile.sesionesTotales)} />
        <KpiMini label="Minutos entrenados" value={String(profile.minutosTotales)} />
        <KpiMini
          label="Tu punto débil"
          value={debilDef?.nombre ?? "—"}
          sub={debilDef ? "Con tus datos actuales" : "Aún sin datos"}
        />
      </div>

      {/* Módulos */}
      <Eyebrow style={{ marginBottom: 12 }}>Los siete módulos</Eyebrow>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
          gap: 16,
          marginBottom: 30,
        }}
      >
        {COMPASS_MODULES.map((def) => (
          <ModuleCard
            key={def.id}
            def={def}
            stats={statsByModule[def.id]}
            debil={profile.debil === def.id && profile.sesionesTotales > 0}
            onPractica={() => abrirBriefing(def.id, "practica")}
            onExamen={() =>
              paid
                ? abrirBriefing(def.id, "examen")
                : setUpgrade(`El examen de ${def.nombre} es parte de Pro. ${lockedMsg}`)
            }
            examLocked={!paid}
          />
        ))}
      </div>

      {/* Aptitudes cubiertas en otros módulos de FlightPath */}
      <Eyebrow style={{ marginBottom: 12 }}>Las otras familias, donde ya viven</Eyebrow>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 12,
          marginBottom: 30,
        }}
      >
        <CrossLink
          icon="radio"
          titulo="Inglés aeronáutico"
          sub="Entrevista hablada con evaluación OACI — módulo Inglés"
          to="/dashboard/rtari"
        />
        <CrossLink
          icon="help"
          titulo="Conocimiento técnico"
          sub="Tu banco CIAAC y Línea Aérea cubren la teoría"
          to="/dashboard/banco"
        />
        <CrossLink
          icon="book"
          titulo="Razonamiento verbal y lógico"
          sub="En pista de espera — llegará con banco revisado"
        />
      </div>

      {/* Historial */}
      {ultimas.length > 0 && (
        <CCard style={{ marginBottom: 26, padding: "20px 22px" }}>
          <Eyebrow>Bitácora reciente</Eyebrow>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {ultimas.map((s) => (
              <div
                key={s.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "9px 2px",
                  borderBottom: `1px solid ${LINE}`,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontFamily: MONO,
                    fontSize: "0.68rem",
                    color: "var(--fd-muted, #4A5872)",
                    width: 52,
                    flexShrink: 0,
                  }}
                >
                  {fmtFecha(s.date)}
                </span>
                <span
                  style={{
                    fontWeight: 700,
                    color: "var(--fd-text, #081A35)",
                    fontSize: "0.85rem",
                    flex: "1 1 120px",
                  }}
                >
                  {COMPASS_MODULE_MAP[s.moduleId].nombre}
                </span>
                <ChipMini>{MODO_LABEL[s.mode]}</ChipMini>
                <ChipMini>N{s.level}</ChipMini>
                <ChipMini>{s.input}</ChipMini>
                {s.interruptions > 0 && (
                  <ChipMini tono="alerta">{s.interruptions} interrup.</ChipMini>
                )}
                <span
                  style={{
                    fontFamily: SERIF,
                    fontStyle: "italic",
                    fontSize: "1.2rem",
                    color: s.score >= 75 ? GREEN : s.score >= 45 ? "var(--fd-text, #081A35)" : RED,
                    marginLeft: "auto",
                  }}
                >
                  {s.score}
                </span>
              </div>
            ))}
          </div>
        </CCard>
      )}

      {/* Disclaimer de no afiliación (compliance) */}
      <div
        style={{
          background: "var(--fd-panel, #F5F5F7)",
          border: `1px solid ${NAVY}14`,
          borderRadius: "var(--fd-radius, 14px)",
          padding: "14px 18px",
          fontSize: "0.74rem",
          color: "var(--fd-muted, #4A5872)",
          lineHeight: 1.55,
          marginBottom: 10,
        }}
      >
        <strong style={{ color: "var(--fd-text, #081A35)" }}>Entrenamiento independiente.</strong>{" "}
        Los ejercicios de este módulo son originales de FlightPath, se generan proceduralmente y
        entrenan familias de habilidades presentes en distintos procesos de selección de pilotos.
        Ninguno proviene ni reproduce las pruebas de esas baterías: los nombres de CUT-E/AON,
        COMPASS y de las empresas que las aplican se citan sólo para describir el panorama de
        evaluación. FlightPath no está afiliada, autorizada ni respaldada por AON/cut-e,
        EPST/COMPASS, ninguna aerolínea ni autoridad aeronáutica. Los scores son métricas de
        entrenamiento sobre tu propio historial: no equivalen a una calificación oficial ni
        garantizan resultados en ningún proceso.
      </div>

      <style>{`
        @media (max-width: 900px) {
          .fp-compass-top { grid-template-columns: 1fr !important; }
        }
      `}</style>
      {upgradeModal}
    </div>
  );
}

/* ── Piezas del hub ─────────────────────────────────────────────────── */

function KpiMini({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <CCard style={{ padding: "16px 18px" }}>
      <div
        style={{
          fontFamily: MONO,
          fontSize: "0.56rem",
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          fontWeight: 700,
          color: "var(--fd-muted, #081A3580)",
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "1.9rem",
          lineHeight: 1,
          color: "var(--fd-text, #081A35)",
        }}
      >
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: "0.7rem", color: "var(--fd-muted, #4A5872)", marginTop: 4 }}>
          {sub}
        </div>
      )}
    </CCard>
  );
}

function ChipMini({ children, tono }: { children: React.ReactNode; tono?: "alerta" }) {
  return <span className={`cx-chip-mini${tono === "alerta" ? " is-alert" : ""}`}>{children}</span>;
}

function TendenciaChip({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  const up = delta > 0;
  const flat = delta === 0;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontFamily: MONO,
        fontSize: "0.66rem",
        fontWeight: 800,
        color: flat ? "var(--fd-muted, #4A5872)" : up ? GREEN : RED,
      }}
      title="Contra la mediana de tus 3 sesiones previas comparables"
    >
      {flat ? "=" : up ? "▲" : "▼"} {flat ? "" : Math.abs(delta)}
    </span>
  );
}

function ModuleCard({
  def,
  stats,
  debil,
  onPractica,
  onExamen,
  examLocked = false,
}: {
  def: CompassModuleDef;
  stats: ReturnType<typeof compassModuleStats>;
  debil: boolean;
  onPractica: () => void;
  onExamen: () => void;
  examLocked?: boolean;
}) {
  return (
    <div className={`cx-mcard${debil ? " is-weak" : ""}`}>
      <div className="cx-mcard-cover">
        <ModuleCover id={def.id} />
        <span className="cx-mcard-icon">
          <Icon n={def.icon} size={17} />
        </span>
        {debil && <span className="cx-mcard-flag">Enfócate aquí</span>}
        {stats.ultimoScore !== null && (
          <span className="cx-mcard-score">
            {stats.ultimoScore}
            <TendenciaChip delta={stats.tendencia} />
          </span>
        )}
      </div>
      <div className="cx-mcard-body">
        <h3 className="cx-mcard-title">{def.nombre}</h3>
        <div className="cx-mcard-apt">{def.aptitud}</div>
        <p className="cx-mcard-desc">{def.descripcion}</p>
        <div className="cx-mcard-chips">
          <ChipMini>
            {stats.sesiones} {stats.sesiones === 1 ? "sesión" : "sesiones"}
          </ChipMini>
          {stats.mejorScore !== null && <ChipMini>Mejor {stats.mejorScore}</ChipMini>}
          <ChipMini>Nivel sug. {stats.nivelSugerido}</ChipMini>
        </div>
      </div>
      <div className="cx-mcard-actions">
        <button type="button" className="cx-btn is-gold" onClick={onPractica}>
          Práctica
        </button>
        <button
          type="button"
          className={`cx-btn${examLocked ? " is-locked" : ""}`}
          onClick={onExamen}
          aria-label={examLocked ? `Examen de ${def.nombre} (Pro)` : undefined}
        >
          {examLocked && <LockGlyph />}
          Examen{" "}
          {examLocked
            ? "· Pro"
            : def.examenItems > 0
              ? `${def.examenItems}/${Math.round(def.examenSec / 60)}′`
              : `${Math.round(def.examenSec / 60)}′`}
        </button>
      </div>
    </div>
  );
}

/** Plan de vuelo del simulacro: una escala por módulo, en su orden. */
function RutaSimulacro() {
  const n = SIMULACRO_COMPACTO.length;
  const x = (i: number) => 18 + (i * (300 - 36)) / (n - 1);
  const y = (i: number) => (i % 2 === 0 ? 24 : 40);
  const d = SIMULACRO_COMPACTO.map((_, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(i)}`).join(" ");
  return (
    <svg className="cx-route" viewBox="0 0 300 64" aria-hidden="true">
      <path d={d} fill="none" stroke="rgba(227,201,138,.25)" strokeWidth={6} />
      <path
        className="cx-route-line"
        d={d}
        fill="none"
        stroke={GOLD}
        strokeWidth={1.6}
        strokeDasharray="6 6"
      />
      {SIMULACRO_COMPACTO.map((b, i) => (
        <g key={b.moduleId}>
          <rect
            x={x(i) - 5}
            y={y(i) - 5}
            width={10}
            height={10}
            transform={`rotate(45 ${x(i)} ${y(i)})`}
            fill="#061226"
            stroke={GOLD}
            strokeWidth={1.4}
          />
          <text
            x={x(i)}
            y={i % 2 === 0 ? y(i) - 11 : y(i) + 19}
            textAnchor="middle"
            fontFamily="'Geist Mono', monospace"
            fontSize={8}
            fontWeight={700}
            letterSpacing="0.08em"
            fill="rgba(184,197,218,.85)"
          >
            {COMPASS_MODULE_MAP[b.moduleId].nombre.slice(0, 3).toUpperCase()}
          </text>
        </g>
      ))}
    </svg>
  );
}

function CrossLink({
  icon,
  titulo,
  sub,
  to,
}: {
  icon: React.ComponentProps<typeof Icon>["n"];
  titulo: string;
  sub: string;
  to?: string;
}) {
  const inner = (
    <div
      style={{
        background: "var(--fd-panel, white)",
        border: `1px solid ${NAVY}12`,
        borderRadius: "var(--fd-radius, 14px)",
        padding: "13px 15px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        opacity: to ? 1 : 0.62,
        height: "100%",
      }}
    >
      <span
        style={{
          width: 38,
          height: 38,
          borderRadius: "var(--fd-radius, 10px)",
          background: "var(--fd-panel, #F5F5F7)",
          color: "var(--fd-text, #081A35)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon n={icon} size={17} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span
          style={{
            display: "block",
            fontSize: "0.85rem",
            fontWeight: 700,
            color: "var(--fd-text, #081A35)",
          }}
        >
          {titulo}
        </span>
        <span
          style={{
            display: "block",
            fontFamily: SERIF,
            fontStyle: "italic",
            fontSize: "0.78rem",
            color: "var(--fd-muted, #4A5872)",
            marginTop: 1,
          }}
        >
          {sub}
        </span>
      </span>
      {to && (
        <span
          style={{
            marginLeft: "auto",
            color: "var(--fd-muted, #081A3544)",
            display: "flex",
            flexShrink: 0,
          }}
        >
          <Icon n="chevR" size={16} />
        </span>
      )}
    </div>
  );
  if (!to) return inner;
  return (
    <Link to={to as "/dashboard"} style={{ textDecoration: "none" }}>
      {inner}
    </Link>
  );
}

/* ── Briefing ───────────────────────────────────────────────────────── */

function BriefingView({
  def,
  mode,
  nivel,
  setNivel,
  onBack,
  onStart,
  maxNivel = Infinity,
  locked = false,
  onLocked,
  userId,
}: {
  def: CompassModuleDef;
  mode: CompassMode;
  nivel: number;
  setNivel: (n: number) => void;
  onBack: () => void;
  onStart: () => void;
  /** Nivel más alto que permite el plan (Básica: 1). */
  maxNivel?: number;
  /** El plan no incluye este modo (examen de módulo en Básica). */
  locked?: boolean;
  onLocked?: () => void;
  userId?: string;
}) {
  const esPractica = mode === "practica";
  const nivelLocked = esPractica && nivel > maxNivel;
  return (
    <>
      <button
        onClick={onBack}
        style={{
          background: "none",
          border: "none",
          color: "var(--fd-muted, #4A5872)",
          fontFamily: MONO,
          fontSize: "0.68rem",
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          fontWeight: 700,
          cursor: "pointer",
          padding: 0,
          marginBottom: 14,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Icon n="chevL" size={14} /> Volver al hub
      </button>
      <CCard style={{ padding: "clamp(20px, 3vw, 30px)" }}>
        <div className="cx-brief-head">
          <div>
            <Eyebrow>
              Briefing · {def.nombre} · {esPractica ? "práctica" : "examen de módulo"}
            </Eyebrow>
            <h2
              style={{
                fontFamily: SERIF,
                fontStyle: "italic",
                fontWeight: 400,
                fontSize: "2rem",
                color: "var(--fd-text, #081A35)",
                margin: "0 0 10px",
                lineHeight: 1.1,
              }}
            >
              {def.aptitud}
            </h2>
            <p
              style={{
                color: "var(--fd-muted, #081A3599)",
                fontSize: "0.94rem",
                lineHeight: 1.6,
                maxWidth: 560,
                margin: 0,
              }}
            >
              {def.descripcion}
            </p>
          </div>
          <div className="cx-brief-cover">
            <ModuleCover id={def.id} />
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 12,
            margin: "18px 0",
          }}
        >
          <div
            style={{
              background: "var(--fd-panel, #F5F5F7)",
              borderRadius: "var(--fd-radius, 14px)",
              padding: "14px 16px",
              border: `1px solid ${NAVY}0F`,
            }}
          >
            <div
              style={{
                fontFamily: MONO,
                fontSize: "0.58rem",
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                fontWeight: 700,
                color: "var(--fd-muted, #4A5872)",
                marginBottom: 6,
              }}
            >
              En computadora
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--fd-text, #081A35)", lineHeight: 1.5 }}>
              {def.controlesDesktop}
            </div>
          </div>
          <div
            style={{
              background: "var(--fd-panel, #F5F5F7)",
              borderRadius: "var(--fd-radius, 14px)",
              padding: "14px 16px",
              border: `1px solid ${NAVY}0F`,
            }}
          >
            <div
              style={{
                fontFamily: MONO,
                fontSize: "0.58rem",
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                fontWeight: 700,
                color: "var(--fd-muted, #4A5872)",
                marginBottom: 6,
              }}
            >
              En móvil
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--fd-text, #081A35)", lineHeight: 1.5 }}>
              {def.controlesMovil}
            </div>
          </div>
        </div>

        <div
          style={{
            background: `${ROSE}22`,
            border: `1px solid ${ROSE}`,
            borderRadius: "var(--fd-radius, 14px)",
            padding: "14px 16px",
            marginBottom: 18,
          }}
        >
          <div
            style={{
              fontFamily: MONO,
              fontSize: "0.58rem",
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              fontWeight: 700,
              color: "var(--fd-gold, #7A5C1E)",
              marginBottom: 8,
            }}
          >
            Errores que cuestan puntos
          </div>
          <ul
            style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 5 }}
          >
            {def.erroresComunes.map((e) => (
              <li
                key={e}
                style={{ fontSize: "0.82rem", color: "var(--fd-text, #081A35)", lineHeight: 1.5 }}
              >
                {e}
              </li>
            ))}
          </ul>
        </div>

        {esPractica ? (
          <div style={{ marginBottom: 20 }}>
            <Eyebrow>Nivel de dificultad</Eyebrow>
            <div className="cx-levels">
              {[1, 2, 3, 4, 5].map((n) => {
                const nLocked = n > maxNivel;
                return (
                  <button
                    key={n}
                    type="button"
                    className={`cx-key${n === nivel ? " is-on" : ""}${nLocked ? " is-locked" : ""}`}
                    aria-pressed={n === nivel}
                    aria-label={nLocked ? `Nivel ${n} (Pro)` : undefined}
                    title={nLocked ? "Pro" : undefined}
                    onClick={() => (nLocked ? onLocked?.() : setNivel(n))}
                  >
                    {nLocked && <LockGlyph />}
                    {n}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: "0.74rem", color: "var(--fd-muted, #4A5872)", marginTop: 8 }}>
              {def.practicaItems > 0
                ? `Bloque de ${def.practicaItems} reactivos con feedback inmediato.`
                : `Bloque continuo de ${fmtDur(def.practicaSec)} con feedback al final.`}
            </div>
            {Number.isFinite(maxNivel) && (
              <div style={{ fontSize: "0.74rem", color: "var(--fd-muted, #4A5872)", marginTop: 6 }}>
                Plan Básica: Práctica en Nivel {maxNivel}. Los niveles {maxNivel + 1}-5, el examen
                de módulo y el simulacro son de Pro.
              </div>
            )}
          </div>
        ) : locked ? (
          <PlanLockNote
            feature="compass_examen"
            userId={userId}
            title="El examen de módulo es parte de Pro"
            text={`Con tu plan Básica practicas ${def.nombre} en Nivel ${Number.isFinite(maxNivel) ? maxNivel : 1}. El examen con formato fijo y el simulacro compacto se desbloquean con FlightPath Pro.`}
          />
        ) : (
          <div
            style={{
              marginBottom: 20,
              fontSize: "0.82rem",
              color: "var(--fd-text, #081A35)",
              background: "var(--fd-panel, #F5F5F7)",
              borderRadius: "var(--fd-radius, 14px)",
              padding: "12px 16px",
              border: `1px solid ${NAVY}0F`,
              lineHeight: 1.55,
            }}
          >
            Formato fijo de referencia:{" "}
            <strong>
              {def.examenItems > 0
                ? `${def.examenItems} reactivos en ${Math.round(def.examenSec / 60)} minutos`
                : `${Math.round(def.examenSec / 60)} minutos continuos`}
            </strong>{" "}
            al nivel {def.examenNivel}, sin feedback durante la prueba. Busca un lugar sin
            interrupciones.
          </div>
        )}

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <CButton variant="ghost" onClick={onBack}>
            Cancelar
          </CButton>
          {locked ? null : nivelLocked ? (
            <CButton onClick={() => onLocked?.()}>Desbloquear con Pro</CButton>
          ) : (
            <CButton onClick={onStart}>
              {esPractica ? "Empezar práctica" : "Empezar examen"}
            </CButton>
          )}
        </div>
      </CCard>
    </>
  );
}

/* ── Debrief ────────────────────────────────────────────────────────── */

function DebriefView({
  record,
  tendencia,
  onRepeat,
  onHub,
}: {
  record: CompassSessionRecord;
  tendencia: number | null;
  onRepeat: () => void;
  onHub: () => void;
}) {
  const def = COMPASS_MODULE_MAP[record.moduleId];
  return (
    <>
      <CCard style={{ padding: "30px 28px", marginBottom: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}>
          <ScoreRing score={record.score} />
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <Eyebrow>
              Debrief · {def.nombre} · {MODO_LABEL[record.mode]} · Nivel {record.level}
            </Eyebrow>
            <div
              style={{
                fontFamily: SERIF,
                fontStyle: "italic",
                fontSize: "1.7rem",
                color: "var(--fd-text, #081A35)",
                lineHeight: 1.15,
                marginBottom: 8,
              }}
            >
              {record.score >= 75
                ? "Sesión sólida, en ruta."
                : record.score >= 45
                  ? "Base estable, hay margen claro."
                  : "Sesión de aprendizaje: aquí está el mapa."}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <ChipMini>{record.input}</ChipMini>
              <ChipMini>{fmtDur(record.durationSec)}</ChipMini>
              {tendencia !== null && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <TendenciaChip delta={tendencia} />
                  <span style={{ fontSize: "0.7rem", color: "var(--fd-muted, #4A5872)" }}>
                    vs tus 3 sesiones previas
                  </span>
                </span>
              )}
              {record.interruptions > 0 && (
                <ChipMini tono="alerta">
                  {record.interruptions}{" "}
                  {record.interruptions === 1 ? "interrupción" : "interrupciones"}
                </ChipMini>
              )}
            </div>
          </div>
        </div>
      </CCard>

      {/* El debrief siempre llega de una sesión recién terminada: en examen se abre la tabla. */}
      {record.mode === "examen" ? (
        <ExerciseLeaderboard module="compass" exerciseId={record.moduleId} fresh />
      ) : (
        <ExerciseLeaderboardToggle module="compass" exerciseId={record.moduleId} />
      )}

      <CCard style={{ padding: "24px 26px", marginBottom: 14 }}>
        <Eyebrow>Qué se midió</Eyebrow>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
            gap: 10,
          }}
        >
          {record.metrics.map((m) => (
            <MetricChip key={m.key} m={m} />
          ))}
        </div>
      </CCard>

      <CCard style={{ padding: "22px 26px", marginBottom: 18, borderLeft: `3px solid ${GOLD2}` }}>
        <Eyebrow style={{ color: "var(--fd-gold, #7A5C1E)" }}>Siguiente paso</Eyebrow>
        <p
          style={{
            margin: 0,
            fontSize: "0.94rem",
            color: "var(--fd-text, #081A35)",
            lineHeight: 1.6,
          }}
        >
          {record.advice}
        </p>
      </CCard>

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <CButton variant="ghost" onClick={onHub}>
          Volver al hub
        </CButton>
        <CButton onClick={onRepeat}>Repetir sesión</CButton>
      </div>
    </>
  );
}

/* ── Simulacro ──────────────────────────────────────────────────────── */

function SimIntroView({ onBack, onStart }: { onBack: () => void; onStart: () => void }) {
  return (
    <>
      <button
        onClick={onBack}
        style={{
          background: "none",
          border: "none",
          color: "var(--fd-muted, #4A5872)",
          fontFamily: MONO,
          fontSize: "0.68rem",
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          fontWeight: 700,
          cursor: "pointer",
          padding: 0,
          marginBottom: 14,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Icon n="chevL" size={14} /> Volver al hub
      </button>
      <CCard style={{ padding: "30px 28px" }}>
        <Eyebrow>Simulacro compacto · ~{SIMULACRO_MIN_APROX} minutos</Eyebrow>
        <h2
          style={{
            fontFamily: SERIF,
            fontStyle: "italic",
            fontWeight: 400,
            fontSize: "2rem",
            color: "var(--fd-text, #081A35)",
            margin: "0 0 10px",
            lineHeight: 1.1,
          }}
        >
          Los siete módulos, <em style={{ color: "var(--fd-gold, #7A5C1E)" }}>sin descanso</em>
        </h2>
        <p
          style={{
            color: "var(--fd-muted, #081A3599)",
            fontSize: "0.92rem",
            lineHeight: 1.6,
            maxWidth: 560,
          }}
        >
          La secuencia corre completa y el debrief llega hasta el final, como en un proceso real.
          Cada módulo guarda su sesión y actualiza tu perfil. Si sales a la mitad, el simulacro se
          cancela.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, margin: "18px 0 22px" }}>
          {SIMULACRO_COMPACTO.map((b, i) => {
            const def = COMPASS_MODULE_MAP[b.moduleId];
            return (
              <div
                key={b.moduleId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  background: "var(--fd-panel, #F5F5F7)",
                  borderRadius: "var(--fd-radius, 12px)",
                  padding: "10px 14px",
                  border: `1px solid ${NAVY}0C`,
                }}
              >
                <span
                  style={{
                    fontFamily: MONO,
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    color: "var(--fd-muted, #4A5872)",
                    width: 18,
                  }}
                >
                  {i + 1}
                </span>
                <span style={{ display: "flex", color: "var(--fd-text, #081A35)" }}>
                  <Icon n={def.icon} size={16} />
                </span>
                <span
                  style={{
                    fontWeight: 700,
                    color: "var(--fd-text, #081A35)",
                    fontSize: "0.85rem",
                    flex: 1,
                  }}
                >
                  {def.nombre}
                </span>
                <span
                  style={{
                    fontFamily: MONO,
                    fontSize: "0.64rem",
                    color: "var(--fd-muted, #4A5872)",
                  }}
                >
                  {b.items > 0 ? `${b.items} reactivos` : fmtDur(b.durationSec)}
                </span>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <CButton variant="ghost" onClick={onBack}>
            Cancelar
          </CButton>
          <CButton onClick={onStart}>Despegar</CButton>
        </div>
      </CCard>
    </>
  );
}

function SimFinalView({ records, onHub }: { records: CompassSessionRecord[]; onHub: () => void }) {
  const promedio = Math.round(
    records.reduce((a, r) => a + r.score, 0) / Math.max(1, records.length),
  );
  const scores = useMemo(() => {
    const out = {} as Record<CompassModuleId, number | null>;
    COMPASS_MODULES.forEach((m) => {
      out[m.id] = records.find((r) => r.moduleId === m.id)?.score ?? null;
    });
    return out;
  }, [records]);
  const peor = [...records].sort((a, b) => a.score - b.score)[0];

  return (
    <>
      <CCard style={{ padding: "30px 28px", marginBottom: 14 }}>
        <div
          className="fp-simfinal"
          style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}
        >
          <ScoreRing score={promedio} size={168} label="Promedio" />
          <div style={{ flex: "1 1 240px" }}>
            <Eyebrow>Simulacro completado · perfil integral</Eyebrow>
            <div
              style={{
                fontFamily: SERIF,
                fontStyle: "italic",
                fontSize: "1.9rem",
                color: "var(--fd-text, #081A35)",
                lineHeight: 1.12,
                marginBottom: 10,
              }}
            >
              Así rinde tu batería completa hoy
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {records.map((r) => (
                <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: "0.64rem",
                      fontWeight: 700,
                      color: "var(--fd-muted, #4A5872)",
                      width: 92,
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                    }}
                  >
                    {COMPASS_MODULE_MAP[r.moduleId].nombre}
                  </span>
                  <div
                    style={{
                      flex: 1,
                      height: 4,
                      background: "var(--fd-panel, #EEE1C5)",
                      borderRadius: 999,
                    }}
                  >
                    <div
                      style={{
                        width: `${r.score}%`,
                        height: "100%",
                        background: r.score >= 75 ? GREEN : r.score >= 45 ? GOLD : RED,
                        borderRadius: 999,
                      }}
                    />
                  </div>
                  <span
                    style={{
                      fontFamily: SERIF,
                      fontStyle: "italic",
                      fontSize: "1rem",
                      color: "var(--fd-text, #081A35)",
                      width: 30,
                      textAlign: "right",
                    }}
                  >
                    {r.score}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ flex: "0 1 280px", minWidth: 240 }}>
            <RadarChart scores={scores} size={280} />
          </div>
        </div>
      </CCard>

      {peor && (
        <CCard style={{ padding: "22px 26px", marginBottom: 18, borderLeft: `3px solid ${GOLD2}` }}>
          <Eyebrow style={{ color: "var(--fd-gold, #7A5C1E)" }}>Tu siguiente sesión</Eyebrow>
          <p
            style={{
              margin: 0,
              fontSize: "0.94rem",
              color: "var(--fd-text, #081A35)",
              lineHeight: 1.6,
            }}
          >
            El módulo que más te costó fue{" "}
            <strong>{COMPASS_MODULE_MAP[peor.moduleId].nombre}</strong> ({peor.score}).{" "}
            {peor.advice}
          </p>
        </CCard>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <CButton onClick={onHub}>Volver al hub</CButton>
      </div>
    </>
  );
}
