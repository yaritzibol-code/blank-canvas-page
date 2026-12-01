/**
 * Tutorial interactivo de un ejercicio AON, en cuatro etapas:
 *   1. Objetivo · 2. Controles · 3. Demostración guiada · 4. Resumen e inicio.
 *
 * La demostración corre el propio ejercicio en modo `tutorial`: usa ejemplos
 * fijos separados del banco real, sin reloj, y su resultado se descarta (no
 * consume tiempo de examen ni afecta estadísticas). El tutorial queda
 * registrado por usuario y ejercicio al llegar a la etapa 4.
 */
import { Suspense, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { aonDurationLabel, aonRunShape, type AonExerciseDef } from "@/modules/aon/config";
import type { AonMode } from "@/modules/aon/types";
import { AON_EXERCISE_COMPONENTS } from "./exercises";
import { CButton, CCard, Eyebrow } from "./kit";
import { AonFxProvider } from "./fx";

/** Seed fija de la demostración: los ejemplos del tutorial nunca salen del banco real. */
const TUTORIAL_SEED = 0x7a7051;

export function AonTutorial({
  def,
  context,
  level,
  alreadyDone,
  onCompleted,
  onBack,
  onStart,
}: {
  def: AonExerciseDef;
  /** Desde qué modalidad se abrió: define qué arranca START. */
  context: AonMode;
  level: number;
  alreadyDone: boolean;
  onCompleted: () => void;
  onBack: () => void;
  onStart: () => void;
}) {
  const [step, setStep] = useState(0);
  const [demoRun, setDemoRun] = useState(0);
  const [demoDone, setDemoDone] = useState(false);
  const Exercise = AON_EXERCISE_COMPONENTS[def.id];
  const shape = aonRunShape(def, "tutorial");
  const t = def.tutorial;

  const goSummary = () => {
    onCompleted();
    setStep(3);
  };

  if (step === 2) {
    return (
      <div>
        <Steps step={step} />
        <div className="ax-info" style={{ marginBottom: 12 }}>
          <small>Etapa 3 · Demostración guiada</small>
          <div>{t.demoIntro} Sin límite para responder y sin afectar tus estadísticas.</div>
        </div>
        {demoDone ? (
          <CCard style={{ textAlign: "center", padding: "28px 24px" }}>
            <Eyebrow>Demostración completada</Eyebrow>
            <p
              style={{
                margin: "0 auto 18px",
                maxWidth: 460,
                color: "var(--cx-ink-2)",
                lineHeight: 1.55,
              }}
            >
              Ya conoces la dinámica. Puedes repetir la demostración o continuar al resumen.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <CButton
                variant="ghost"
                onClick={() => {
                  setDemoDone(false);
                  setDemoRun((n) => n + 1);
                }}
              >
                Repetir demostración
              </CButton>
              <CButton onClick={goSummary}>Continuar</CButton>
            </div>
          </CCard>
        ) : (
          <Suspense fallback={<Loading />}>
            <AonFxProvider key={demoRun} mode="tutorial">
              <Exercise
                mode="tutorial"
                level={1}
                seed={TUTORIAL_SEED}
                examSec={null}
                sessionSec={shape.sessionSec}
                items={shape.items}
                onFinish={() => setDemoDone(true)}
                onQuit={() => setStep(1)}
              />
            </AonFxProvider>
          </Suspense>
        )}
        {alreadyDone && !demoDone && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
            <button type="button" className="ax-back" onClick={goSummary}>
              Omitir demostración <Icon n="chevR" size={14} />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <button type="button" className="ax-back" onClick={onBack}>
        <Icon n="chevL" size={14} /> Volver a la selección
      </button>
      <CCard style={{ padding: "clamp(20px, 3vw, 30px)" }}>
        <Steps step={step} />
        {step === 0 && (
          <>
            <Eyebrow>Tutorial · {def.name} · Etapa 1 · Objetivo</Eyebrow>
            <h2 className="ax-tut-title">{def.skill}</h2>
            <p className="ax-tut-text">{t.objective}</p>
            <div className="ax-info" style={{ marginTop: 16 }}>
              <small>Qué debes conseguir</small>
              <div>{t.goal}</div>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <Eyebrow>Tutorial · {def.name} · Etapa 2 · Controles</Eyebrow>
            <h2 className="ax-tut-title">Cómo se controla</h2>
            <div className="ax-controls">
              {t.controls.map((c) => (
                <div key={c.keys}>
                  <kbd>{c.keys}</kbd>
                  <span>{c.action}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <Eyebrow>Tutorial · {def.name} · Etapa 4 · Resumen e inicio</Eyebrow>
            <h2 className="ax-tut-title">Listo para empezar</h2>
            <div className="ax-info-grid" style={{ margin: "12px 0" }}>
              <div className="ax-info">
                <small>Reglas principales</small>
                <ul>
                  {t.rules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className="ax-info">
                <small>Duración</small>
                <ul>
                  <li>
                    Práctica: {aonDurationLabel(def, "practice")}, con el nivel que elijas y sin
                    calificación oficial.
                  </li>
                  <li>
                    Examen: {aonDurationLabel(def, "exam")} con dificultad progresiva y reto final.
                  </li>
                </ul>
              </div>
            </div>
            <p className="ax-muted" style={{ margin: 0 }}>
              Tutorial registrado: no tendrás que repetir la demostración para presentar el examen.
            </p>
          </>
        )}
        <div className="ax-brief-actions" style={{ marginTop: 22 }}>
          {step > 0 && (
            <CButton variant="ghost" onClick={() => setStep(step - 1)}>
              Atrás
            </CButton>
          )}
          <span className="ax-spacer" />
          {step < 3 ? (
            <CButton onClick={() => setStep(step + 1)}>
              {step === 1 ? "Ir a la demostración" : "Siguiente"}
            </CButton>
          ) : (
            <>
              <CButton variant="ghost" onClick={onBack}>
                Volver a la selección
              </CButton>
              <CButton onClick={onStart}>
                {context === "practice" ? `START · práctica nivel ${level}` : "START · examen"}
              </CButton>
            </>
          )}
        </div>
      </CCard>
    </>
  );
}

function Steps({ step }: { step: number }) {
  return (
    <div className="ax-steps" aria-label={`Etapa ${step + 1} de 4`}>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} className={i <= step ? "is-on" : ""} />
      ))}
    </div>
  );
}

function Loading() {
  return (
    <div className="ax-muted" role="status" style={{ padding: 30, textAlign: "center" }}>
      Cargando ejercicio…
    </div>
  );
}
