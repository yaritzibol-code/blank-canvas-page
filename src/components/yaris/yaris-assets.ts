/**
 * Ilustración de Yaris de cuerpo completo. Para cambiar a Yaris basta con
 * reemplazar este archivo en `public/` (PNG vertical con fondo transparente).
 */
export const YARIS_FULL_BODY = "/img/yaris-full.png";

export const introKey = (userId: string) => `fp.yaris.intro.v2.${userId}`;

/** ¿Ya vio esta persona la presentación de la nueva Yaris? */
export function yarisIntroSeen(userId: string) {
  try {
    return localStorage.getItem(introKey(userId)) === "1";
  } catch {
    return true;
  }
}
