export const EXTENSIONES_AUDIO = ["webm", "mp4"] as const;
export type ExtensionAudio = (typeof EXTENSIONES_AUDIO)[number];

export function extensionDe(mime: string): ExtensionAudio {
  return /mp4|m4a|aac/i.test(mime) ? "mp4" : "webm";
}

export function rutaMezcla(userId: string, sessionId: string, ext: ExtensionAudio): string {
  return `${userId}/${sessionId}.${ext}`;
}

export function rutaAlumno(userId: string, sessionId: string, ext: ExtensionAudio): string {
  return `${userId}/${sessionId}-alumno.${ext}`;
}

export function rutaItem(
  userId: string,
  sessionId: string,
  n: number,
  ext: ExtensionAudio,
): string {
  return `${userId}/${sessionId}/${String(n).padStart(2, "0")}.${ext}`;
}

export function carpetaItems(userId: string, sessionId: string): string {
  return `${userId}/${sessionId}`;
}

export function numeroDeItem(archivo: string): number | null {
  const m = /^(\d{2})\.(webm|mp4)$/.exec(archivo);
  return m ? Number(m[1]) : null;
}
