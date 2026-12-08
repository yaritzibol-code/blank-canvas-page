import { useEffect, useState } from "react";

export interface VueloVivo {
  id: string;
  vuelo: string;
  lat: number;
  lon: number;
  rumbo: number;
  altitud: number;
  velocidad: number;
  origen: string;
  destino: string;
  tipo: string;
  matricula?: string;
  aerolinea?: string;
  vertical?: number;
  eta?: number;
  ts: number;
}

export type FaseVuelo = "ascenso" | "descenso" | "crucero";

export function faseVuelo(v: VueloVivo): FaseVuelo {
  const vs = v.vertical ?? 0;
  if (vs > 300) return "ascenso";
  if (vs < -300) return "descenso";
  return "crucero";
}

export function nivelVuelo(altitud: number) {
  return altitud >= 18000 ? `FL${String(Math.round(altitud / 100)).padStart(3, "0")}` : `${altitud.toLocaleString("es-MX")} ft`;
}

const RAD = Math.PI / 180;
const RADIO_TIERRA_NM = 3440.065;
/** Más allá de esto la estimación ya no se parece al vuelo real. */
const MAX_EXTRAPOLACION_MS = 30 * 60 * 1000;

/** Posición estimada ahora: avanza por círculo máximo con rumbo y velocidad. */
export function posicionEstimada(v: VueloVivo, ahora = Date.now()) {
  const ms = Math.min(MAX_EXTRAPOLACION_MS, Math.max(0, ahora - v.ts));
  const distancia = (v.velocidad * ms) / 3_600_000 / RADIO_TIERRA_NM;
  if (!distancia) return { lat: v.lat, lon: v.lon };
  const la1 = v.lat * RAD,
    lo1 = v.lon * RAD,
    th = v.rumbo * RAD;
  const la2 = Math.asin(
    Math.sin(la1) * Math.cos(distancia) + Math.cos(la1) * Math.sin(distancia) * Math.cos(th),
  );
  const lo2 =
    lo1 +
    Math.atan2(
      Math.sin(th) * Math.sin(distancia) * Math.cos(la1),
      Math.cos(distancia) - Math.sin(la1) * Math.sin(la2),
    );
  return { lat: la2 / RAD, lon: ((((lo2 / RAD) % 360) + 540) % 360) - 180 };
}

export function etiquetaVuelo(v: VueloVivo) {
  const ruta = v.origen || v.destino ? `${v.origen || "?"}→${v.destino || "?"}` : "";
  const nivel = nivelVuelo(v.altitud);
  return [v.vuelo, ruta, nivel, v.velocidad ? `${v.velocidad} kt` : ""].filter(Boolean).join(" · ");
}

/** Pide los vuelos al servidor y vuelve a pedir cuando su cache expira. */
export function useVuelosVivos(activo = true): VueloVivo[] {
  const [vuelos, setVuelos] = useState<VueloVivo[]>([]);
  useEffect(() => {
    if (!activo) return;
    let cancelado = false;
    let timer = 0;
    const pedir = async () => {
      let espera = 600;
      try {
        const res = await fetch("/api/public/vuelos");
        if (res.ok) {
          const datos = (await res.json()) as { vuelos?: VueloVivo[]; ttl?: number };
          if (!cancelado) setVuelos(Array.isArray(datos.vuelos) ? datos.vuelos : []);
          espera = Number(datos.ttl) || espera;
        }
      } catch {
        /* sin vuelos: el globo se ve como siempre */
      }
      if (!cancelado) timer = window.setTimeout(pedir, Math.max(60, espera) * 1000);
    };
    void pedir();
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [activo]);
  return vuelos;
}
