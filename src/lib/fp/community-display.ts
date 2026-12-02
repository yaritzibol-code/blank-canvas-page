/**
 * Comunidad — cómo aparece cada persona en un ranking (lógica pura).
 *
 * La comparten el ranking de FlightPoints (`fp_leaderboard`) y el ranking por
 * ejercicio, para que la regla de privacidad sea UNA sola:
 *  - Quien eligió `privacidad = "nombre"` aparece con su nombre y su foto.
 *  - Cualquier otro valor (por defecto "folio") aparece sólo con su indicativo
 *    (callsign) e insignia: sin nombre y sin foto.
 *  - Las fotos sólo se firman (en el servidor) para quien muestra su nombre.
 *
 * Sin imports de servidor: se puede probar y empaquetar sin Supabase.
 */
import { generarCallsign } from "./callsign";
import type { FpRankingRow } from "./shared";

/** Lo mínimo que se necesita de una persona para pintarla en un ranking. */
export interface IdentidadComunidad {
  user_id: string;
  /** Nombre de la cuenta (perfil o parte local del correo). Sólo sale si es público. */
  nombre: string;
  folio: string;
  callsign: string | null;
  privacidad: string;
  /** Ruta de la foto dentro del bucket privado `avatars`. */
  avatar: string | null;
}

export type IdentidadPublica = Pick<
  FpRankingRow,
  "userId" | "display" | "callsign" | "anonimo" | "avatarUrl" | "esYo"
>;

/** Folio estable derivado del id (mismo algoritmo que el perfil de Comunidad). */
export function folioDe(userId: string): string {
  let h = 0;
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  let n = h;
  for (let i = 0; i < 5; i++) {
    s += abc[n % abc.length];
    n = Math.floor(n / abc.length) + 7;
  }
  return `FP-${s}`;
}

/** Aplica la regla de privacidad: nombre y foto sólo si la persona los publicó. */
export function identidadPublica(
  r: IdentidadComunidad,
  miId: string,
  fotos: Map<string, string>,
): IdentidadPublica {
  const anonimo = r.privacidad !== "nombre";
  const callsign = r.callsign ?? r.folio;
  return {
    userId: r.user_id,
    display: anonimo ? callsign : r.nombre,
    callsign,
    anonimo,
    avatarUrl: !anonimo && r.avatar ? (fotos.get(r.avatar) ?? null) : null,
    esYo: r.user_id === miId,
  };
}

/** Rutas de foto que el servidor puede firmar: sólo de quienes muestran su nombre. */
export function rutasAvatarPublicas(
  rows: { privacidad: string; avatar: string | null }[],
): string[] {
  return [
    ...new Set(rows.filter((r) => r.privacidad === "nombre" && r.avatar).map((r) => r.avatar!)),
  ];
}

/**
 * Identidad de alguien que todavía no tiene perfil de Comunidad: queda anónima
 * (privacidad por defecto) con el indicativo determinista que el servidor le
 * asignaría.
 */
export function identidadPorDefecto(userId: string, nombre = ""): IdentidadComunidad {
  return {
    user_id: userId,
    nombre,
    folio: folioDe(userId),
    callsign: generarCallsign(userId),
    privacidad: "folio",
    avatar: null,
  };
}
