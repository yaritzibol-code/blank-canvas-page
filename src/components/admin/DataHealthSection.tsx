/**
 * Salud de los datos: conexiones con la base (`BackendAudit`) y láminas de las
 * preguntas (`LaminasAudit`). Vivía al final del antiguo Resumen; ahora está
 * en Ajustes › General (fase 4: Ajustes › Sistema).
 */
import { BackendAudit } from "./BackendAudit";
import { LaminasAudit } from "./LaminasAudit";
import { HelpTip, Section } from "./ui";
import { getReports, getUsers, useStore } from "@/lib/store";

export function DataHealthSection() {
  const totalUsers = useStore(() => getUsers().length);
  const openReports = useStore(
    () => getReports().filter((r) => r.estado === "pendiente" || r.estado === "en_proceso").length,
  );
  return (
    <Section
      id="cfg-salud"
      title={
        <span className="adm-kpi-label-help">
          Salud de los datos
          <HelpTip size="sm" label="Qué revisa la salud de los datos">
            Conexiones con la base y láminas de las preguntas: compara lo que hay en la nube con lo
            cargado en el panel.
          </HelpTip>
        </span>
      }
    >
      <div>
        <BackendAudit localUsers={totalUsers} localReports={openReports} />
        <LaminasAudit />
      </div>
    </Section>
  );
}
