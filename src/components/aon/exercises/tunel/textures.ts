/**
 * AON · Túnel 3D — texturas procedurales pequeñas (CanvasTexture) para brillos,
 * máscaras y el panel metálico de las compuertas. Se crean una vez por escena.
 */
import * as THREE from "three";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("Canvas 2D no disponible");
  return [c, g];
}

/** Punto de luz radial (blanco → transparente), para sprites aditivos. */
export function makeGlowTexture(size = 128): THREE.CanvasTexture {
  const [c, g] = canvas(size, size);
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.85)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.28)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Degradado transversal para cintas de brillo: v = 0 opaco → v = 1 transparente. */
export function makeRibbonGlowTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(4, 64);
  // En la textura, v = 0 es la fila inferior (flipY por defecto).
  const grad = g.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.38)");
  grad.addColorStop(0.6, "rgba(255,255,255,0.1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Máscara radial (alphaMap, canal verde) para recortar el núcleo en un disco suave. */
export function makeRadialMask(size = 256, inner = 0.15, outer = 0.5): THREE.CanvasTexture {
  const [c, g] = canvas(size, size);
  const r = size / 2;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  const grad = g.createRadialGradient(r, r, size * inner, r, r, size * outer);
  grad.addColorStop(0, "#fff");
  grad.addColorStop(1, "#000");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/**
 * Panel metálico oscuro de las compuertas: placas con juntas tenues y remaches.
 * Bajo contraste a propósito: los únicos trazos brillantes de una compuerta son
 * sus bordes (la geometría exacta de la abertura).
 */
export function makeGatePanelTexture(size = 512): THREE.CanvasTexture {
  const [c, g] = canvas(size, size);
  g.fillStyle = "#1a2c40";
  g.fillRect(0, 0, size, size);
  // Variación de placas.
  const cells = 4;
  const cell = size / cells;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const l = 18 + Math.round(rnd() * 8);
      g.fillStyle = `hsl(210, 34%, ${l}%)`;
      g.fillRect(i * cell + 2, j * cell + 2, cell - 4, cell - 4);
      // Brillo diagonal suave.
      const sh = g.createLinearGradient(i * cell, j * cell, (i + 1) * cell, (j + 1) * cell);
      sh.addColorStop(0, "rgba(255,255,255,0.05)");
      sh.addColorStop(1, "rgba(0,0,0,0.12)");
      g.fillStyle = sh;
      g.fillRect(i * cell + 2, j * cell + 2, cell - 4, cell - 4);
    }
  }
  // Juntas.
  g.strokeStyle = "rgba(4,10,20,0.85)";
  g.lineWidth = 3;
  for (let i = 0; i <= cells; i++) {
    g.beginPath();
    g.moveTo(i * cell, 0);
    g.lineTo(i * cell, size);
    g.moveTo(0, i * cell);
    g.lineTo(size, i * cell);
    g.stroke();
  }
  // Líneas finas de detalle y remaches.
  g.strokeStyle = "rgba(120,170,200,0.10)";
  g.lineWidth = 1;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const x = i * cell;
      const y = j * cell;
      g.strokeRect(x + 12, y + 12, cell - 24, cell - 24);
      g.fillStyle = "rgba(160,200,220,0.22)";
      for (const [dx, dy] of [
        [8, 8],
        [cell - 8, 8],
        [8, cell - 8],
        [cell - 8, cell - 8],
      ]) {
        g.beginPath();
        g.arc(x + dx, y + dy, 2, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}
