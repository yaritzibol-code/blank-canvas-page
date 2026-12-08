/**
 * Módulo AON — pruebas cognitivas y aptitudes de selección.
 *
 * Una ruta, varias pantallas: catálogo (hub) → briefing (Práctica / Examen) →
 * tutorial opcional u obligatorio → ejercicio → reporte. Cada ejercicio se
 * inicia de forma independiente desde su tarjeta; no hay simulador global.
 *
 * Reglas de modalidad:
 *  - Práctica: el usuario elige el nivel (1-5), sin desbloqueos, con
 *    retroalimentación inmediata. No modifica el historial de evaluaciones.
 *  - Examen: requiere el tutorial completado una vez; progresión fija 1→5 +
 *    reto final, reloj desde START, sin pausa ni retroalimentación.
 */
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  BASICA_AON_MAX_LEVEL,
  canStartAon,
  isPaid,
  aonExerciseStats,
  aonPreviousAttempts,
  getAonSessions,
  hasCompletedAonTutorial,
  markAonTutorialCompleted,
  saveAonSession,
  useSessionUser,
  useStore,
  type AonExerciseStats,
  type AonSessionRecord,
} from "@/lib/store";
import { AON_EXERCISES, AON_EXERCISE_MAP, aonRunShape } from "@/modules/aon/config";
import { newSeed } from "@/modules/compass/rng";
import type { AonExerciseId, AonMode, AonOutcome } from "@/modules/aon/types";
import { AonHub } from "@/components/aon/AonHub";
import { AonBriefing } from "@/components/aon/AonBriefing";
import { AonTutorial } from "@/components/aon/AonTutorial";
import { AonReport } from "@/components/aon/AonReport";
import { AON_EXERCISE_COMPONENTS, preloadAonExercise } from "@/components/aon/exercises";
import { SANS } from "@/components/aon/kit";
import { AonFxProvider } from "@/components/aon/fx";
import { AonCountdown } from "@/components/aon/AonCountdown";
import { gameAudio } from "@/lib/game-audio";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { premiarSesionModulo } from "@/lib/fp/client";
import {
  AON_OPEN_EVENT,
  clearAonOpen,
  peekAonOpen,
  type AonOpenRequest,
} from "@/lib/yaris-actions";
import { PlanLockNote } from "@/components/shared/PlanLockNote";

export const Route = createFileRoute("/dashboard/aon")({
  component: AonPage,
});

type Fase =
  | { t: "hub" }
  | { t: "briefing"; id: AonExerciseId; mode: AonMode }
  | { t: "tutorial"; id: AonExerciseId; mode: AonMode }
  | { t: "countdown"; id: AonExerciseId; mode: AonMode; level: number; seed: number; key: number }
  | { t: "run"; id: AonExerciseId; mode: AonMode; level: number; seed: number; key: number }
  | { t: "report"; record: AonSessionRecord; fresh: boolean };

/** Clic suave en los botones de las pantallas de menú. */
function clickSound(e: React.MouseEvent) {
  const el = (e.target as HTMLElement).closest("button, a");
  if (el && !(el as HTMLButtonElement).disabled) gameAudio.play("ui_click");
}

function AonPage() {
  const user = useSessionUser();
  const [fase, setFase] = useState<Fase>({ t: "hub" });
  const [level, setLevel] = useState(1);
  const runKey = useRef(0);
  const finished = useRef(false);
  /** Popup de Pro cuando el plan Básica pide algo bloqueado. */
  const [upgrade, setUpgrade] = useState<string | null>(null);

  const sessions = useStore(() => (user ? getAonSessions(user.id) : []));
  const stats = useStore(() => {
    if (!user) return null;
    return Object.fromEntries(
      AON_EXERCISES.map((e) => [e.id, aonExerciseStats(user.id, e.id)]),
    ) as Record<AonExerciseId, AonExerciseStats>;
  });

  // Cada cambio de pantalla vuelve arriba (el ejercicio debe verse completo).
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [fase.t]);

  // Música por pantalla: ambiente en el hub, foco en Práctica, tensión baja en Examen.
  const runMode = fase.t === "run" || fase.t === "countdown" ? fase.mode : null;
  useEffect(() => {
    gameAudio.music(runMode === "exam" ? "exam" : runMode === "practice" ? "practice" : "hub");
  }, [runMode]);
  useEffect(() => () => gameAudio.music(null), []);

  // Yaris puede abrir un ejercicio directamente («ábreme la práctica de Memoria»).
  const yarisOpen = useRef<(r: AonOpenRequest) => void>(() => {});
  const ready = !!user && !!stats;
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      const r = peekAonOpen();
      if (!r) return;
      clearAonOpen();
      yarisOpen.current(r);
    };
    run();
    window.addEventListener(AON_OPEN_EVENT, run);
    return () => window.removeEventListener(AON_OPEN_EVENT, run);
  }, [ready]);

  if (!user || !stats) return null;

  /**
   * Plan Básica: tutorial + Práctica en Nivel 1. El Examen y los niveles 2-5
   * se bloquean aquí (no sólo en los botones): `start` es la única puerta de
   * entrada a una sesión.
   */
  const paid = isPaid(user);
  const maxLevel = paid ? Infinity : BASICA_AON_MAX_LEVEL;
  const upgradeModal = (
    <UpgradeModal
      open={upgrade !== null}
      onClose={() => setUpgrade(null)}
      feature="AON completo"
      benefit={upgrade ?? undefined}
      userId={user.id}
    />
  );

  const open = (id: AonExerciseId, mode: AonMode) => {
    setLevel(Math.min(stats[id].suggestedLevel, maxLevel));
    preloadAonExercise(id);
    setFase({ t: "briefing", id, mode });
  };

  yarisOpen.current = ({ exercise, mode }) => {
    if (mode === "tutorial") {
      preloadAonExercise(exercise);
      setFase({ t: "tutorial", id: exercise, mode: "practice" });
    } else if (mode === "exam" && !paid) {
      setUpgrade(
        `El Examen de ${AON_EXERCISE_MAP[exercise].name} es parte de Pro. Con tu plan Básica tienes el tutorial y la Práctica en Nivel ${BASICA_AON_MAX_LEVEL}.`,
      );
    } else {
      open(exercise, mode);
    }
  };

  const start = (id: AonExerciseId, mode: AonMode, lvl: number) => {
    const gate = canStartAon({ user, mode, level: mode === "practice" ? lvl : undefined });
    if (!gate.allowed) {
      setUpgrade(gate.reason ?? null);
      return;
    }
    finished.current = false;
    runKey.current += 1;
    setFase({ t: "countdown", id, mode, level: lvl, seed: newSeed(), key: runKey.current });
  };

  const finish = (
    id: AonExerciseId,
    mode: AonMode,
    lvl: number,
    seed: number,
    outcome: AonOutcome,
  ) => {
    if (finished.current) return;
    finished.current = true;
    const record = saveAonSession({
      userId: user.id,
      exerciseId: id,
      mode,
      level: lvl,
      seed,
      outcome,
    });
    if (mode === "exam") gameAudio.play("exam_end");
    premiarSesionModulo();
    setFase({ t: "report", record, fresh: true });
  };

  // Defensa extra: un estado armado a mano no arranca un modo bloqueado.
  if (
    (fase.t === "countdown" || fase.t === "run") &&
    !canStartAon({
      user,
      mode: fase.mode,
      level: fase.mode === "practice" ? fase.level : undefined,
    }).allowed
  ) {
    return (
      <div className="ax-hub" style={{ fontFamily: SANS, maxWidth: 880 }}>
        <PlanLockNote
          feature={fase.mode === "exam" ? "aon_examen" : "aon_nivel"}
          userId={user.id}
          title="Esta sesión de AON es parte de Pro"
          text={`Tu plan Básica incluye el tutorial y la Práctica en Nivel ${BASICA_AON_MAX_LEVEL} de cada ejercicio.`}
        />
        <button type="button" className="ax-back" onClick={() => setFase({ t: "hub" })}>
          Volver al hub
        </button>
      </div>
    );
  }

  if (fase.t === "countdown") {
    const f = fase;
    return (
      <div style={{ fontFamily: SANS }}>
        <AonCountdown
          title={AON_EXERCISE_MAP[f.id].name}
          mode={f.mode}
          onDone={() => setFase({ ...f, t: "run" })}
        />
      </div>
    );
  }

  if (fase.t === "run") {
    const def = AON_EXERCISE_MAP[fase.id];
    const Exercise = AON_EXERCISE_COMPONENTS[fase.id];
    const shape = aonRunShape(def, fase.mode);
    return (
      <div style={{ fontFamily: SANS }}>
        <Suspense
          fallback={
            <div
              className="cx-stage ax-stage"
              role="status"
              style={{ textAlign: "center", padding: 40 }}
            >
              Preparando {def.name}…
            </div>
          }
        >
          <AonFxProvider key={fase.key} mode={fase.mode}>
            <Exercise
              mode={fase.mode}
              level={fase.level}
              seed={fase.seed}
              examSec={shape.examSec}
              sessionSec={shape.sessionSec}
              items={shape.items}
              onFinish={(o) => finish(fase.id, fase.mode, fase.level, fase.seed, o)}
              onQuit={() => {
                finished.current = true;
                gameAudio.play("ui_back");
                setFase({ t: "briefing", id: fase.id, mode: fase.mode });
              }}
            />
          </AonFxProvider>
        </Suspense>
      </div>
    );
  }

  if (fase.t === "briefing") {
    const def = AON_EXERCISE_MAP[fase.id];
    return (
      <div
        className="ax-hub"
        style={{ fontFamily: SANS, maxWidth: 880 }}
        onClickCapture={clickSound}
      >
        <AonBriefing
          def={def}
          mode={fase.mode}
          level={level}
          setLevel={setLevel}
          tutorialDone={stats[fase.id].tutorialDone}
          onBack={() => setFase({ t: "hub" })}
          onTutorial={() => setFase({ t: "tutorial", id: fase.id, mode: fase.mode })}
          onStart={() => start(fase.id, fase.mode, fase.mode === "practice" ? level : 0)}
          maxLevel={maxLevel}
          examLocked={!paid}
          onLocked={() =>
            setUpgrade(
              `Tu plan Básica incluye el tutorial y la Práctica en Nivel ${BASICA_AON_MAX_LEVEL}. Con Pro entrenas los niveles 1-5 y presentas el Examen de cada ejercicio.`,
            )
          }
          userId={user.id}
        />
        {upgradeModal}
      </div>
    );
  }

  if (fase.t === "tutorial") {
    const def = AON_EXERCISE_MAP[fase.id];
    return (
      <div
        className="ax-hub"
        style={{ fontFamily: SANS, maxWidth: 1000 }}
        onClickCapture={clickSound}
      >
        <AonTutorial
          def={def}
          context={fase.mode}
          level={level}
          alreadyDone={hasCompletedAonTutorial(user.id, fase.id)}
          onCompleted={() => markAonTutorialCompleted(user.id, fase.id)}
          onBack={() => setFase({ t: "briefing", id: fase.id, mode: fase.mode })}
          onStart={() => start(fase.id, fase.mode, fase.mode === "practice" ? level : 0)}
        />
        {upgradeModal}
      </div>
    );
  }

  if (fase.t === "report") {
    const r = fase.record;
    return (
      <div
        className="ax-hub"
        style={{ fontFamily: SANS, maxWidth: 900 }}
        onClickCapture={clickSound}
      >
        <AonReport
          record={r}
          fresh={fase.fresh}
          previous={aonPreviousAttempts(user.id, r)}
          onHub={() => setFase({ t: "hub" })}
          onRepeat={() => start(r.exerciseId, r.mode, r.mode === "practice" ? r.level : 0)}
          onPracticeWeak={r.mode === "exam" ? () => open(r.exerciseId, "practice") : undefined}
        />
        {upgradeModal}
      </div>
    );
  }

  return (
    <div style={{ fontFamily: SANS }} onClickCapture={clickSound}>
      <AonHub
        stats={stats}
        sessions={sessions}
        onOpen={open}
        onReport={(record) => setFase({ t: "report", record, fresh: false })}
        examLocked={!paid}
        onLocked={(id) =>
          setUpgrade(
            `El Examen de ${AON_EXERCISE_MAP[id].name} es parte de Pro. Con tu plan Básica tienes el tutorial y la Práctica en Nivel ${BASICA_AON_MAX_LEVEL}.`,
          )
        }
      />
      {upgradeModal}
    </div>
  );
}
