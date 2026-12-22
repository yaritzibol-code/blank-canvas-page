import { useEffect, useMemo, useState } from "react";
import { adminSenalesEnVivo } from "@/lib/admin.functions";
import {
  combinarEnVivo,
  observarPresencia,
  presenciaActual,
  presenciaConectada,
  type PresenciaUsuario,
  type SenalActividad,
} from "@/lib/presence";
import { cloudEnabled } from "@/lib/store";

const CONSULTA_MS = 10_000;

export interface EnVivo {
  lista: PresenciaUsuario[];
  estudiantesActivos: number;
  conectado: boolean;
  error: string | null;
}

export function useEnVivo(): EnVivo {
  const [canal, setCanal] = useState<PresenciaUsuario[]>([]);
  const [canalListo, setCanalListo] = useState(false);
  const [senales, setSenales] = useState<SenalActividad[]>([]);
  const [senalesListas, setSenalesListas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const refrescar = () => {
      const listo = presenciaConectada();
      setCanalListo(listo);
      setCanal(listo ? presenciaActual() : []);
    };
    const off = observarPresencia(refrescar);
    refrescar();
    const id = window.setInterval(refrescar, CONSULTA_MS);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!cloudEnabled()) return;
    let vigente = true;
    let consultando = false;
    const consultar = async () => {
      if (consultando || document.visibilityState !== "visible") return;
      consultando = true;
      try {
        const r = await adminSenalesEnVivo();
        if (!vigente) return;
        if ("error" in r) throw new Error(r.error);
        setSenales(r);
        setSenalesListas(true);
        setError(null);
      } catch (e) {
        if (!vigente) return;
        setSenales([]);
        setSenalesListas(false);
        setError(e instanceof Error ? e.message : "Sin conexión");
      } finally {
        consultando = false;
      }
    };
    const alVolver = () => void consultar();
    void consultar();
    const id = window.setInterval(alVolver, CONSULTA_MS);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vigente = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, []);

  return useMemo(() => {
    const lista = combinarEnVivo(canal, senales);
    return {
      lista,
      estudiantesActivos: lista.filter((p) => p.role !== "admin" && !p.inactivo).length,
      conectado: canalListo || senalesListas,
      error,
    };
  }, [canal, senales, canalListo, senalesListas, error]);
}
