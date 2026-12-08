/**
 * Estudio calculado en la base de datos (`adminResumen`): cuestionarios,
 * simuladores, reactivos respondidos, acierto promedio y las materias con
 * menor desempeño. Vivía en el antiguo Resumen; desde la fase 5 se integra en
 * Analítica › Estudio como una segunda fuente ("Base de datos") de la misma
 * sección, junto a las cifras calculadas con los datos del panel.
 * Sin nube (demo) no hay base que consultar: `cloud` es `false`.
 */
import { useEffect, useState } from "react";
import { adminResumen, type AdminResumen } from "@/lib/admin.functions";
import { MATERIAS_DEF } from "@/lib/store/materias";
import { cloudEnabled } from "@/lib/store";

export const materiaNombre = (slug: string) =>
  MATERIAS_DEF.find((m) => m.slug === slug)?.name ?? slug;

export interface EstudioBaseRealState {
  /** Hay base que consultar (no es demo). */
  cloud: boolean;
  /** Cifras de la base (null mientras carga o si falló). */
  real: AdminResumen | null;
  /** Error al leer la base. */
  error: string | null;
}

/** Lee `adminResumen` una vez (solo con nube). */
export function useEstudioBaseReal(): EstudioBaseRealState {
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

  return { cloud, real, error };
}
