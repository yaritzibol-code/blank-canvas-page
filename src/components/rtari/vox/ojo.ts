import type { Base } from "./camara";

export type Vista = "cabina" | "torre";

export interface Ojo {
  base: Base | null;
  w: number;
  h: number;
  t: number;
  k: number;
  centro: number;
  lado: number;
  avance: number;
}

export const nuevoOjo = (): Ojo => ({
  base: null,
  w: 0,
  h: 0,
  t: 0,
  k: 0,
  centro: 0.5,
  lado: 0.5,
  avance: 0,
});

export const PILOTO = [
  [50.9, 140],
  [60.59, "050"],
  [70.35, 3000],
] as const;
