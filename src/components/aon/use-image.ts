/**
 * Precarga de imágenes para dibujar en canvas. Devuelve el mapa de imágenes ya
 * decodificadas (las que fallen quedan fuera, para que el ejercicio use su
 * dibujo vectorial de respaldo).
 */
import { useEffect, useState } from "react";

const cache = new Map<string, Promise<HTMLImageElement | null>>();

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

export function useImages<K extends string>(
  srcs: Record<K, string>,
): Partial<Record<K, HTMLImageElement>> {
  const [imgs, setImgs] = useState<Partial<Record<K, HTMLImageElement>>>({});
  const key = Object.values(srcs).join("|");
  useEffect(() => {
    let alive = true;
    const entries = Object.entries(srcs) as [K, string][];
    void Promise.all(entries.map(([k, s]) => loadImage(s).then((img) => [k, img] as const))).then(
      (res) => {
        if (!alive) return;
        const out: Partial<Record<K, HTMLImageElement>> = {};
        res.forEach(([k, img]) => {
          if (img) out[k] = img;
        });
        setImgs(out);
      },
    );
    return () => {
      alive = false;
    };
    // `key` resume el contenido de `srcs`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return imgs;
}
