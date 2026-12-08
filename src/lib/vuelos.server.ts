/**
 * Vuelos reales para el globo del Director, desde la API oficial de
 * Flightradar24 (https://fr24api.flightradar24.com, de pago).
 *
 * - La llave vive solo en el servidor: `FR24_API_TOKEN`.
 * - Cada consulta gasta créditos del plan, así que se cachea en memoria y en
 *   la Cache API del worker. `FR24_CACHE_SECONDS` (por defecto 600) y
 *   `FR24_LIMITE` (por defecto 20) controlan el gasto.
 * - Entre consultas el navegador mueve los aviones con su rumbo y velocidad.
 * - Sin llave, o si la API falla, responde una lista vacía y el globo se ve
 *   como siempre.
 */

export interface Vuelo {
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
  matricula: string;
  /** Código ICAO de la aerolínea que opera el vuelo. */
  aerolinea: string;
  /** Pies por minuto; positivo asciende. */
  vertical: number;
  /** Epoch en ms de la llegada estimada, o 0. */
  eta: number;
  /** Epoch en ms de la posición. */
  ts: number;
}

export interface RespuestaVuelos {
  disponible: boolean;
  vuelos: Vuelo[];
  /** Segundos hasta que valga la pena volver a pedir. */
  ttl: number;
}

const API = "https://fr24api.flightradar24.com/api/live/flight-positions/full";
// Norte, sur, oeste, este: América, donde están los destinos del Director.
const BOUNDS = "50,-35,-125,-35";
const CACHE_KEY = "https://cache.interno/vuelos-fr24";

let memoria: { hasta: number; datos: RespuestaVuelos } | null = null;
let enCurso: Promise<RespuestaVuelos> | null = null;

function numero(valor: unknown, defecto: number): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : defecto;
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

export function normalizarVuelo(crudo: Record<string, unknown>): Vuelo | null {
  const lat = Number(crudo.lat);
  const lon = Number(crudo.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const id = texto(crudo.fr24_id) || texto(crudo.hex);
  if (!id) return null;
  const ts = Date.parse(texto(crudo.timestamp));
  const eta = Date.parse(texto(crudo.eta));
  return {
    id,
    vuelo: texto(crudo.flight) || texto(crudo.callsign) || texto(crudo.reg) || "—",
    lat,
    lon,
    rumbo: numero(crudo.track, 0),
    altitud: numero(crudo.alt, 0),
    velocidad: numero(crudo.gspeed, 0),
    origen: texto(crudo.orig_iata) || texto(crudo.orig_icao),
    destino: texto(crudo.dest_iata) || texto(crudo.dest_icao),
    tipo: texto(crudo.type),
    matricula: texto(crudo.reg),
    aerolinea: texto(crudo.operating_as) || texto(crudo.painted_as),
    vertical: numero(crudo.vspeed, 0),
    eta: Number.isFinite(eta) ? eta : 0,
    ts: Number.isFinite(ts) ? ts : Date.now(),
  };
}

function cacheWorker(): Cache | null {
  const c = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return c?.default ?? null;
}

async function consultar(token: string, ttl: number, limite: number): Promise<RespuestaVuelos> {
  const url = `${API}?bounds=${BOUNDS}&limit=${limite}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "Accept-Version": "v1",
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error("[vuelos] Flightradar24 respondió", res.status);
    return { disponible: false, vuelos: [], ttl: Math.min(ttl, 120) };
  }
  const body = (await res.json()) as { data?: Record<string, unknown>[] };
  const vuelos = (body.data ?? [])
    .map(normalizarVuelo)
    .filter((v): v is Vuelo => v !== null && v.altitud > 1000)
    .slice(0, limite);
  return { disponible: true, vuelos, ttl };
}

export async function obtenerVuelos(): Promise<RespuestaVuelos> {
  const token = (process.env.FR24_API_TOKEN ?? "").trim();
  const ttl = Math.max(30, numero(process.env.FR24_CACHE_SECONDS, 600));
  const limite = Math.min(60, Math.max(1, numero(process.env.FR24_LIMITE, 20)));
  if (!token) return { disponible: false, vuelos: [], ttl: 3600 };

  const ahora = Date.now();
  if (memoria && memoria.hasta > ahora) {
    return { ...memoria.datos, ttl: Math.ceil((memoria.hasta - ahora) / 1000) };
  }

  const cache = cacheWorker();
  if (cache) {
    try {
      const guardada = await cache.match(CACHE_KEY);
      if (guardada) {
        const datos = (await guardada.json()) as RespuestaVuelos & { hasta: number };
        if (datos.hasta > ahora) {
          memoria = { hasta: datos.hasta, datos };
          return { ...datos, ttl: Math.ceil((datos.hasta - ahora) / 1000) };
        }
      }
    } catch {
      /* sin cache compartida: sigue con la consulta */
    }
  }

  if (!enCurso) {
    enCurso = consultar(token, ttl, limite)
      .catch((error) => {
        console.error("[vuelos]", error);
        return { disponible: false, vuelos: [], ttl: 120 } as RespuestaVuelos;
      })
      .then(async (datos) => {
        const hasta = Date.now() + datos.ttl * 1000;
        memoria = { hasta, datos };
        if (cache) {
          await cache
            .put(
              CACHE_KEY,
              new Response(JSON.stringify({ ...datos, hasta }), {
                headers: { "Cache-Control": `max-age=${datos.ttl}` },
              }),
            )
            .catch(() => {});
        }
        return datos;
      })
      .finally(() => {
        enCurso = null;
      });
  }
  return enCurso;
}
