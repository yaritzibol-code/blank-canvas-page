/**
 * Carga (una vez por estudiante) el expediente completo desde el servidor.
 *
 * Se usa en el perfil admin para la pestaña Expediente y para que la pestaña
 * Actividad deje de depender del store local (que no tiene los datos de
 * estudio de otras cuentas). Sin nube (modo demo) queda en `demo`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { adminStudentDossier } from "@/lib/admin-dossier.functions";
import type { StudentDossier } from "@/lib/admin/dossier";
import { cloudEnabled } from "@/lib/store/cloud";

export type DossierLoad =
  | { status: "idle" }
  | { status: "demo" }
  | { status: "loading"; data?: StudentDossier }
  | { status: "ok"; data: StudentDossier }
  | { status: "error"; error: string };

export function useStudentDossier(userId: string, enabled: boolean) {
  const [state, setState] = useState<DossierLoad>({ status: "idle" });
  const [nonce, setNonce] = useState(0);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    loadedFor.current = null;
    setState({ status: "idle" });
  }, [userId]);

  useEffect(() => {
    if (!enabled) return;
    const key = `${userId}#${nonce}`;
    if (loadedFor.current === key) return;
    loadedFor.current = key;
    if (!cloudEnabled()) {
      setState({ status: "demo" });
      return;
    }
    let alive = true;
    let done = false;
    setState((prev) => ({
      status: "loading",
      data: prev.status === "ok" ? prev.data : undefined,
    }));
    adminStudentDossier({ data: { userId } })
      .then((r) => {
        done = true;
        if (!alive) return;
        if ("error" in r) setState({ status: "error", error: r.error });
        else setState({ status: "ok", data: r });
      })
      .catch((e: unknown) => {
        done = true;
        if (alive)
          setState({
            status: "error",
            error: e instanceof Error ? e.message : "No se pudo leer el expediente.",
          });
      });
    return () => {
      alive = false;
      // Si el efecto se desmonta antes de terminar, permite reintentar.
      if (!done && loadedFor.current === key) loadedFor.current = null;
    };
  }, [userId, enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const data =
    state.status === "ok" ? state.data : state.status === "loading" ? state.data : undefined;
  return { state, data, reload };
}
