export type Vec3 = [number, number, number];

export const LUCES_APROX = 20;
export const PASO_APROX = 52;
export const PISTA_LARGO = 3200;
export const PISTA_MEDIO = 34;
export const TORRE: Vec3 = [640, 66, 1500];
export const CORTES_APROX = [8, 14, 20];

export const zDeItem = (n: number) => -(LUCES_APROX - n + 1) * PASO_APROX;

type RGB = Vec3;

const BLANCO: RGB = [1, 0.96, 0.88];
const FRIO: RGB = [0.78, 0.9, 1];
const AMBAR: RGB = [1, 0.62, 0.24];
const ORO: RGB = [1, 0.78, 0.42];
const ROJO: RGB = [1, 0.16, 0.1];
const VERDE: RGB = [0.2, 1, 0.5];
const AZUL: RGB = [0.16, 0.36, 1];
const CIAN: RGB = [0.37, 0.83, 0.9];

export const Luz = {
  Fija: 0,
  Ciudad: 1,
  Destello: 2,
  Obstaculo: 3,
  Auto: 4,
  Item: 5,
} as const;
type Tipo = (typeof Luz)[keyof typeof Luz];

export const CAMPOS = 11;

function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function mundo(densidad: number): { datos: Float32Array; total: number; mojadas: number } {
  const r = azar(90417);
  const pista: number[] = [];
  const resto: number[] = [];
  const luz = (
    a: number[],
    p: Vec3,
    c: RGB,
    tam: number,
    tipo: Tipo,
    fase = 0,
    item = 0,
    brillo = 1,
  ) => {
    a.push(p[0], p[1], p[2], c[0], c[1], c[2], tam, tipo, fase, item, brillo);
  };

  for (let z = 0; z <= PISTA_LARGO; z += 60) {
    const c = z > PISTA_LARGO - 600 ? AMBAR : BLANCO;
    luz(pista, [-PISTA_MEDIO, 1, z], c, 9, Luz.Fija);
    luz(pista, [PISTA_MEDIO, 1, z], c, 9, Luz.Fija);
  }
  for (let z = 30; z <= PISTA_LARGO; z += 30)
    luz(pista, [0, 0.6, z], z > PISTA_LARGO - 900 && (z / 30) % 2 ? ROJO : BLANCO, 4, Luz.Fija);
  for (let z = 30; z <= 900; z += 60)
    for (const x of [-22, -18, -14, 14, 18, 22]) luz(pista, [x, 0.6, z], BLANCO, 4.5, Luz.Fija);
  for (let i = 0; i <= 24; i++) {
    const x = -PISTA_MEDIO - 8 + (i / 24) * (PISTA_MEDIO * 2 + 16);
    luz(pista, [x, 1, -4], VERDE, 8, Luz.Fija);
    luz(pista, [x, 1, PISTA_LARGO + 6], ROJO, 7, Luz.Fija);
  }
  for (let i = 0; i < 4; i++)
    luz(pista, [-62 - i * 11, 2, 330], i < 2 ? ROJO : BLANCO, 13, Luz.Fija, 0, 0, 1.2);
  for (let n = 1; n <= LUCES_APROX; n++) {
    const z = zDeItem(n);
    const ancho = CORTES_APROX.includes(n) || n === 9 || n === 15 ? 22 : 9;
    const paso = ancho > 10 ? 4.4 : 3;
    for (let x = -ancho; x <= ancho; x += paso) luz(pista, [x, 3, z], BLANCO, 8, Luz.Item, 0, n);
    luz(pista, [0, 4, z], FRIO, 30, Luz.Destello, n / LUCES_APROX, n);
  }

  const calle = (x0: number, z0: number, x1: number, z1: number, c: RGB, paso = 48) => {
    const d = Math.hypot(x1 - x0, z1 - z0);
    for (let s = 0; s <= d; s += paso)
      luz(pista, [x0 + ((x1 - x0) * s) / d, 0.8, z0 + ((z1 - z0) * s) / d], c, 6.5, Luz.Fija);
  };
  for (const x of [186, 214]) calle(x, -20, x, PISTA_LARGO + 20, AZUL);
  calle(200, 0, 200, PISTA_LARGO, VERDE, 70);
  for (const z of [10, 620, 1240, 1860, 2480, 3180]) {
    calle(PISTA_MEDIO + 12, z - 14, 186, z - 14, AZUL, 34);
    calle(PISTA_MEDIO + 12, z + 14, 186, z + 14, AZUL, 34);
  }
  for (const z of [900, 1500, 2100]) {
    calle(214, z - 13, 330, z - 13, AZUL, 36);
    calle(214, z + 13, 330, z + 13, AZUL, 36);
  }

  for (let i = 0; i < 17; i++) luz(pista, [500, 21, 780 + i * 104], ORO, 24, Luz.Fija, 0, 0, 0.75);
  for (let i = 0; i < 31; i++) {
    const z = 806 + i * 52;
    luz(resto, [430, 5, z - 18], ROJO, 3.4, Luz.Fija, 0, 0, 0.9);
    luz(resto, [430, 5, z + 18], VERDE, 3.4, Luz.Fija, 0, 0, 0.9);
    luz(resto, [419, 11, z], BLANCO, 3, Luz.Fija, 0, 0, 0.8);
    if (i % 3 === 0) luz(resto, [440, 7, z], ROJO, 16, Luz.Destello, r());
    for (let k = 0; k < 2; k++)
      luz(
        resto,
        [390 + r() * 30, 2, z - 24 + r() * 48],
        r() < 0.5 ? ORO : FRIO,
        3 + r() * 2,
        Luz.Fija,
        0,
        0,
        0.7,
      );
  }
  for (let x = 700; x <= 880; x += 45)
    for (let z = 720; z <= 1340; z += 62) luz(resto, [x, 9, z], FRIO, 6, Luz.Fija, 0, 0, 0.42);

  const enCampo = (x: number, z: number) =>
    x > -560 && x < 960 && z > -LUCES_APROX * PASO_APROX - 420 && z < PISTA_LARGO + 500;
  const campana = () => (r() + r() + r()) / 1.5 - 1;
  const suelta = (x: number, z: number, tam: number, brillo: number) => {
    if (enCampo(x, z)) return;
    const k = r();
    luz(
      resto,
      [x, 4 + r() * r() * 30, z],
      k < 0.62 ? AMBAR : k < 0.84 ? ORO : k < 0.96 ? FRIO : CIAN,
      tam,
      Luz.Ciudad,
      r(),
      0,
      brillo,
    );
  };
  const avenidas = Math.round(96 * densidad);
  for (let i = 0; i < avenidas; i++) {
    const a = 0.32 + (r() < 0.55 ? 0 : Math.PI / 2) + campana() * 0.12;
    const x = campana() * 9500;
    const z = -3200 + Math.pow(r(), 1.3) * 19000;
    const largo = 900 + r() * 3600;
    const paso = 52 + z * 0.006;
    const fuerza = 0.5 + r() * 0.5;
    for (let s = -largo / 2; s < largo / 2; s += paso)
      suelta(x + Math.cos(a) * s, z + Math.sin(a) * s, 9 + r() * 5, fuerza);
  }
  const barrios = Array.from({ length: 30 }, () => ({
    x: campana() * 9000,
    z: 2400 + r() * 15000,
    g: 700 + r() * 1700,
  }));
  for (let i = 0; i < 6200 * densidad; i++) {
    const c = barrios[i % barrios.length]!;
    const d = Math.pow(r(), 0.62) * c.g;
    const t = r() * Math.PI * 2;
    suelta(c.x + Math.cos(t) * d, c.z + Math.sin(t) * d * 1.6, 7 + r() * 9, 0.45 + r() * 0.55);
  }
  for (let i = 0; i < 2400 * densidad; i++)
    luz(
      resto,
      [(r() - 0.5) * 42000, 10 + r() * 60, 13000 + r() * 11000],
      r() < 0.8 ? AMBAR : FRIO,
      24 + r() * 22,
      Luz.Ciudad,
      r(),
      0,
      0.5,
    );
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2;
    const d = 2600 + r() * 6000;
    luz(
      resto,
      [Math.cos(a) * d, 60 + r() * 120, 1500 + Math.sin(a) * d],
      ROJO,
      26,
      Luz.Obstaculo,
      r(),
    );
  }
  for (let i = 0; i < 260 * densidad; i++)
    luz(
      resto,
      [i % 2 ? -900 : -930, 6, 0],
      i % 2 ? BLANCO : ROJO,
      9,
      Luz.Auto,
      r(),
      i % 2 ? 1 : -1,
      0.8,
    );

  const datos = new Float32Array([...pista, ...resto]);
  return { datos, total: datos.length / CAMPOS, mojadas: pista.length / CAMPOS };
}

const FINAL = 1500;

export interface Avion {
  y: number;
  z: number;
  s: number;
  largo: number;
}

export function enFinal(t: number, n: number, i: number): Avion {
  const largo = Math.max(n, 5) * FINAL + 3600;
  const s = (t * 64 + i * FINAL) % largo;
  const z = s - (largo - 3300);
  return { y: z < 300 ? 4 + (300 - z) * 0.056 : 4, z, s, largo };
}
