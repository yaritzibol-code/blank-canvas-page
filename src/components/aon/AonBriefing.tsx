/**
 * Pantalla previa de cada ejercicio AON.
 *
 * - Práctica: nombre, descripción, controles, niveles 1-5 y un botón
 *   independiente de TUTORIAL (nunca se abre solo ni es obligatorio).
 * - Examen: si el tutorial no se ha completado, se exige antes de empezar; si
 *   ya se completó, se muestra un recordatorio breve de reglas y la pantalla de
 *   preparación con START (el reloj arranca sólo al presionarlo).
 */
import { Icon } from "@/components/ui/fp-icon";
import { AON_LEVELS } from "@/modules/aon/levels";
import { aonDurationLabel, type AonExerciseDef } from "@/modules/aon/config";
import type { AonMode } from "@/modules/aon/types";
import { AonCover } from "./AonCover";
import { LockGlyph, PlanLockNote } from "@/components/shared/PlanLockNote";
import { CButton, CCard, Eyebrow } from "./kit";

function fmtMin(sec: number) {
  return sec >= 60 ? `${Math.round(sec / 60)} minutos` : `${sec} segundos`;
}

export function AonBriefing({
  def,
  mode,
  level,
  setLevel,
  tutorialDone,
  onBack,
  onTutorial,
  onStart,
  maxLevel = Infinity,
  examLocked = false,
  onLocked,
  userId,
}: {
  def: AonExerciseDef;
  mode: AonMode;
  level: number;
  setLevel: (n: number) => void;
  tutorialDone: boolean;
  onBack: () => void;
  onTutorial: () => void;
  onStart: () => void;
  /** Nivel más alto que permite el plan (Básica: 1). */
  maxLevel?: number;
  /** El plan no incluye el Examen (Básica). */
  examLocked?: boolean;
  /** Se pidió algo bloqueado por el plan (abre el popup de Pro). */
  onLocked?: () => void;
  userId?: string;
}) {
  const practice = mode === "practice";
  const locked = !practice && examLocked;
  const levelLocked = practice && level > maxLevel;
  const needsTutorial = !practice && !tutorialDone && !locked;
  return (
    <>
      <button type="button" className="ax-back" onClick={onBack}>
        <Icon n="chevL" size={14} /> Volver al hub
      </button>
      <CCard style={{ padding: 0 }}>
        <div className="ax-brief">
          <div className="cx-brief-head">
            <div>
              <Eyebrow>
                Briefing · {def.name} · {practice ? "Práctica" : "Examen"}
              </Eyebrow>
              <h2>{def.skill}</h2>
              <p>{def.description}</p>
            </div>
            <div className="cx-brief-cover">
              <AonCover id={def.id} />
            </div>
          </div>

          <div className="ax-info-grid">
            <div className="ax-info">
              <small>Controles</small>
              <ul>
                {def.tutorial.controls.map((c) => (
                  <li key={c.keys}>
                    <strong>{c.keys}:</strong> {c.action}
                  </li>
                ))}
              </ul>
            </div>
            <div className="ax-info">
              <small>{practice ? "Modo práctica" : "Modo examen"}</small>
              <div>
                {practice
                  ? def.practiceItems > 0
                    ? `Sesión corta de ${def.practiceItems} ${def.practiceUnit ?? "reactivos"}${def.practiceTimed ? ", con tiempo por respuesta como en el examen" : ", sin límite de tiempo estricto"}. Retroalimentación inmediata en cada respuesta. No afecta tu historial de evaluaciones.`
                    : `Sesión continua de ${fmtMin(def.practiceSec)} con indicaciones inmediatas. No afecta tu historial de evaluaciones.`
                  : `${fmtMin(def.examSec)}${def.examItems > 0 ? ` · ${def.examItems} reactivos` : " continuos"}. La dificultad sube de forma progresiva hasta un reto final. Sin pausa y sin retroalimentación hasta el reporte.`}
              </div>
            </div>
          </div>

          <div className="ax-tips">
            <small>Errores que cuestan puntos</small>
            <ul>
              {def.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>

          {practice ? (
            <div style={{ marginBottom: 20 }}>
              <Eyebrow>Nivel de dificultad</Eyebrow>
              <div className="cx-levels" role="radiogroup" aria-label="Nivel de dificultad">
                {AON_LEVELS.map((l) => {
                  const lvlLocked = l.n > maxLevel;
                  return (
                    <button
                      key={l.n}
                      type="button"
                      role="radio"
                      aria-checked={l.n === level}
                      aria-label={lvlLocked ? `Nivel ${l.n} (Pro)` : undefined}
                      title={lvlLocked ? `${l.name} · Pro` : l.name}
                      className={`cx-key${l.n === level ? " is-on" : ""}${lvlLocked ? " is-locked" : ""}`}
                      onClick={() => (lvlLocked ? onLocked?.() : setLevel(l.n))}
                    >
                      {lvlLocked && <LockGlyph />}
                      {l.n}
                    </button>
                  );
                })}
              </div>
              <div className="ax-level-note">
                <strong>
                  Nivel {level} · {AON_LEVELS[level - 1].name}:
                </strong>{" "}
                {def.levelNotes[level - 1]}
              </div>
              {Number.isFinite(maxLevel) && (
                <div className="ax-muted" style={{ marginTop: 8, fontSize: "0.78rem" }}>
                  Plan Básica: Práctica en Nivel {maxLevel} y tutorial. Los niveles {maxLevel + 1}-
                  {AON_LEVELS.length} y el Examen son de Pro.
                </div>
              )}
            </div>
          ) : locked ? (
            <PlanLockNote
              feature="aon_examen"
              userId={userId}
              title="El Examen de AON es parte de Pro"
              text={`Con tu plan Básica puedes hacer el tutorial y la Práctica en Nivel ${Number.isFinite(maxLevel) ? maxLevel : 1} de ${def.name}. El Examen con tiempo, la progresión 1→5 y el reto final se desbloquean con FlightPath Pro.`}
            />
          ) : needsTutorial ? (
            <div
              className="ax-info"
              style={{ marginBottom: 20, borderColor: "rgba(95,212,230,.45)" }}
            >
              <small>Tutorial requerido</small>
              <div>
                Antes de tu primer examen de <strong>{def.name}</strong> necesitas completar el
                tutorial: te explica el objetivo, los controles y te deja practicar un ejemplo
                guiado sin consumir tiempo de examen. Sólo se pide una vez.
              </div>
            </div>
          ) : (
            <div className="ax-info" style={{ marginBottom: 20 }}>
              <small>Preparación · recordatorio de reglas</small>
              <ul>
                {def.tutorial.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
                <li>
                  Reto final: {def.examFinal} No es un nivel seleccionable: es la última fase del
                  examen.
                </li>
                <li>
                  El cronómetro comienza únicamente al presionar START. Busca un lugar sin
                  interrupciones.
                </li>
              </ul>
            </div>
          )}

          <div className="ax-brief-actions">
            {practice && (
              <>
                <button type="button" className="ax-tutorial-btn" onClick={onTutorial}>
                  <Icon n="play" size={16} /> Tutorial
                </button>
                <span className="ax-muted">Opcional · guía interactiva sin tiempo</span>
              </>
            )}
            {!practice && tutorialDone && !locked && (
              <button type="button" className="ax-tutorial-btn" onClick={onTutorial}>
                <Icon n="play" size={16} /> Repasar tutorial
              </button>
            )}
            <span className="ax-spacer" />
            <CButton variant="ghost" onClick={onBack}>
              Cancelar
            </CButton>
            {locked ? null : levelLocked ? (
              <CButton onClick={() => onLocked?.()}>Desbloquear con Pro</CButton>
            ) : needsTutorial ? (
              <CButton onClick={onTutorial}>Hacer tutorial</CButton>
            ) : (
              <CButton onClick={onStart}>
                {practice ? "Empezar práctica" : `START · ${aonDurationLabel(def, "exam")}`}
              </CButton>
            )}
          </div>
        </div>
      </CCard>
    </>
  );
}
