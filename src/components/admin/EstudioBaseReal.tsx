/**
 * Estudio calculado en la base de datos (`adminResumen`): cuestionarios,
 * simuladores, reactivos respondidos, acierto promedio y las 3 materias con
 * menor desempeño. Vivía en el antiguo Resumen; ahora está en Analítica ›
 * Estudio, junto a las mismas cifras calculadas con los datos del panel.
 * Sin nube (demo) no se muestra: no hay base que consultar.
 */
import { useEffect, useState } from "react";
import { adminResumen, type AdminResumen } from "@/lib/admin.functions";
import { MATERIAS_DEF } from "@/lib/store/materias";
import { cloudEnabled } from "@/lib/store";
import { scoreTone } from "@/lib/admin/admin-presentation";
import { EmptyState, HelpTip, KpiGrid, KpiTile, Meter, Notice, Panel } from "./ui";

const materiaNombre = (slug: string) => MATERIAS_DEF.find((m) => m.slug === slug)?.name ?? slug;

export function EstudioBaseReal() {
  const [real, setReal] = useState<AdminResumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cloud, setCloud] = useState(false);

  useEffect(() => {
    if (!cloudEnabled()) return;
    setCloud(true);
    let cancel = false;
    adminResumen()
      .then((r) => {
        if (cancel) return;
        if ("error" in r) setError(r.error);
        else setReal(r);
      })
      .catch((e: unknown) => {
        if (!cancel) setError(e instanceof Error ? e.message : "Error desconocido");
      });
    return () => {
      cancel = true;
    };
  }, []);

  if (!cloud) return null;
  if (error)
    return (
      <Notice tone="warn" title="Métricas académicas de la base sin conexión">
        No se pudieron leer de la base ({error}). Las cifras de esta pantalla se calculan con los
        datos cargados en el panel.
      </Notice>
    );

  const weakest = real
    ? real.weakest_materias.slice(0, 3).map((m) => ({ name: materiaNombre(m.name), avg: m.avg }))
    : [];

  return (
    <Panel
      icon="book"
      title="Calculado en la base de datos"
      actions={
        <HelpTip size="sm" label="Diferencia con las otras cifras">
          Estas cifras salen directo de la base (todas las cuentas de estudiante). Las del resto de
          la pantalla usan los datos cargados en el panel. El acierto promedio aquí es de
          cuestionarios, promediado por alumno.
        </HelpTip>
      }
    >
      <div className="adm-stack">
        <KpiGrid compact>
          <KpiTile
            compact
            icon="help"
            tone="info"
            label="Cuestionarios"
            value={real ? real.quiz_count.toLocaleString("es-MX") : "—"}
          />
          <KpiTile
            compact
            icon="sim"
            tone="info"
            label="Simuladores"
            value={real ? real.sim_count.toLocaleString("es-MX") : "—"}
          />
          <KpiTile
            compact
            icon="chart"
            tone="neutral"
            label="Reactivos respondidos"
            value={real ? real.answered.toLocaleString("es-MX") : "—"}
          />
          <KpiTile
            compact
            icon="target"
            tone="gold"
            label="Acierto promedio"
            value={real ? `${real.avg_score}%` : "—"}
            hint="Cuestionarios, promedio por alumno"
          />
        </KpiGrid>
        {real && weakest.length === 0 ? (
          <EmptyState compact icon="book" title="Aún sin datos suficientes por materia" />
        ) : (
          <ol className="adm-weak-list">
            {weakest.map((m, i) => (
              <li key={m.name}>
                <span className="adm-num adm-muted">{i + 1}</span>
                <span className="adm-truncate">{m.name}</span>
                <Meter value={m.avg} tone={scoreTone(m.avg)} label={`Acierto en ${m.name}`} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </Panel>
  );
}
