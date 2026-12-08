/** Cómo quiere cada estudiante que le hable Yaris (onboarding y Configuración). */
export type YarisTono = "formal" | "normal" | "amiga";

export const YARIS_TONOS: { key: YarisTono; label: string; ejemplo: string }[] = [
  {
    key: "formal",
    label: "Formal",
    ejemplo: "“Le explico: la MEA garantiza separación de obstáculos y recepción de señal.”",
  },
  {
    key: "normal",
    label: "Normal",
    ejemplo: "“Va, te lo explico claro: la MEA te asegura obstáculos y señal.”",
  },
  {
    key: "amiga",
    label: "Amiga Yaris",
    ejemplo: "“Ok, ese tema pega feo, pero míralo así: la MEA es obstáculos + señal.”",
  },
];
