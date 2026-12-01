/**
 * Hooks de cliente para la promoción "sin costo de inscripción".
 *
 * `useEnrollmentWaived()` se actualiza solo cuando la promoción termina
 * (`ENROLLMENT_WAIVER_UNTIL`), así los precios cambian sin recargar la página.
 * `useCountdown()` alimenta el contador del banner: devuelve `null` durante el
 * SSR y el primer render del cliente (se pinta un marcador fijo) y empieza a
 * contar tras hidratar, para no provocar diferencias de hidratación.
 *
 * Esto sólo cambia lo que se VE: el cobro lo decide el servidor con su hora.
 */
import { useEffect, useState } from "react";
import { enrollmentWaiverEndMs, isEnrollmentWaived } from "@/lib/pricing";

/** setTimeout no admite más de ~24.8 días: se reprograma en tramos. */
const MAX_TIMEOUT_MS = 2_147_000_000;

/** ¿Está vigente la promoción? Cambia a `false` en vivo al llegar el fin. */
export function useEnrollmentWaived(): boolean {
  const [waived, setWaived] = useState(() => isEnrollmentWaived());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined;
    const revisar = () => {
      const vigente = isEnrollmentWaived();
      setWaived(vigente);
      const end = enrollmentWaiverEndMs();
      if (!vigente || end === null) return;
      id = setTimeout(revisar, Math.min(Math.max(end - Date.now() + 1, 0), MAX_TIMEOUT_MS));
    };
    revisar();
    return () => clearTimeout(id);
  }, []);
  return waived;
}

export interface CountdownParts {
  ms: number;
  dias: number;
  horas: number;
  minutos: number;
  segundos: number;
}

/** Descompone milisegundos restantes en días, horas, minutos y segundos. */
export function countdownParts(ms: number): CountdownParts {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    ms: Math.max(0, ms),
    dias: Math.floor(total / 86_400),
    horas: Math.floor(total / 3600) % 24,
    minutos: Math.floor(total / 60) % 60,
    segundos: total % 60,
  };
}

/**
 * Cuenta regresiva hasta `endMs`, con un tic por segundo. `null` hasta que el
 * componente se monta en el navegador (y si no hay fecha de fin).
 */
export function useCountdown(endMs: number | null): CountdownParts | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (endMs === null) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t > endMs) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [endMs]);
  if (endMs === null || now === null) return null;
  return countdownParts(endMs - now);
}
