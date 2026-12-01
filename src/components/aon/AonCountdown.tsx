/**
 * Conteo de inicio 3-2-1 antes de un ejercicio. En Examen, el reloj arranca
 * cuando termina el conteo (al montar el ejercicio), así que el tiempo sigue
 * empezando sólo después de START.
 */
import { useEffect, useState } from "react";
import { gameAudio } from "@/lib/game-audio";
import type { AonRunMode } from "@/modules/aon/types";
import "./aon.css";

export function AonCountdown({
  title,
  mode,
  onDone,
}: {
  title: string;
  mode: AonRunMode;
  onDone: () => void;
}) {
  const [n, setN] = useState(3);
  useEffect(() => {
    if (n === 0) {
      gameAudio.play("count_go");
      if (mode === "exam") gameAudio.play("exam_start", { volume: 0.8 });
      const t = window.setTimeout(onDone, 450);
      return () => window.clearTimeout(t);
    }
    gameAudio.play("count_tick");
    const t = window.setTimeout(() => setN((v) => v - 1), 700);
    return () => window.clearTimeout(t);
    // onDone es estable durante el conteo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  return (
    <section className="cx-stage ax-stage ax-countdown" role="status" aria-live="assertive">
      <div className="cx-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div style={{ textAlign: "center" }}>
        <div className="cx-count-label" style={{ marginBottom: 18 }}>
          {mode === "exam" ? "Examen" : mode === "tutorial" ? "Demostración" : "Práctica"} · {title}
        </div>
        <div className="cx-count" style={{ margin: "0 auto" }}>
          <span key={n}>{n === 0 ? "¡Ya!" : n}</span>
        </div>
        <div className="cx-count-label" style={{ marginTop: 18 }}>
          {mode === "exam" ? "El reloj arranca ahora" : "Prepárate"}
        </div>
      </div>
    </section>
  );
}
