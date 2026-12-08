/** Claves locales de la presentación de Yaris. Sus videos e imágenes viven en `public/yaris/`. */

export const introKey = (userId: string) => `fp.yaris.intro.v2.${userId}`;

/** ¿Ya vio esta persona la presentación de la nueva Yaris? */
export function yarisIntroSeen(userId: string) {
  try {
    return localStorage.getItem(introKey(userId)) === "1";
  } catch {
    return true;
  }
}
