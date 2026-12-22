import { supabase } from "@/integrations/supabase/client";
import { subirAudio } from "@/lib/rtari-grabaciones";
import type { RtariDebrief } from "@/modules/rtari/debrief";
import type { ExamenPublico } from "@/modules/rtari/examen-formato";
import { rutaItem } from "@/modules/rtari/rutas";
import type { ClipGrabado } from "@/lib/rtari-examen-grabador";
import type { RtariClipRecord } from "@/lib/store/rtari";

export type FalloExamen =
  "sin_sesion" | "requiere_pro" | "sin_minutos" | "sin_banco" | "limite" | "red" | "servidor";

async function pedir<T>(
  ruta: string,
  cuerpo: unknown,
  opciones: RequestInit = {},
): Promise<{ ok: true; body: T } | { ok: false; fallo: FalloExamen }> {
  let token: string | undefined;
  try {
    token = (await supabase.auth.getSession()).data.session?.access_token;
  } catch {
    token = undefined;
  }
  if (!token) return { ok: false, fallo: "sin_sesion" };
  let res: Response;
  try {
    res = await fetch(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(cuerpo),
      ...opciones,
    });
  } catch {
    return { ok: false, fallo: "red" };
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { ok: true, body: body as T };
  if (res.status === 402) return { ok: false, fallo: "requiere_pro" };
  if (body.error === "sin_minutos") return { ok: false, fallo: "sin_minutos" };
  if (res.status === 429) return { ok: false, fallo: "limite" };
  if (body.error === "sin_banco") return { ok: false, fallo: "sin_banco" };
  return { ok: false, fallo: "servidor" };
}

export function iniciarExamen(evitar: string[]) {
  return pedir<{ sessionId: string; examen: ExamenPublico }>("/api/rtari/examen/iniciar", {
    evitar: evitar.slice(0, 120),
  });
}

export async function evaluarExamen(input: {
  sessionId: string;
  itemIds: string[];
  clips: RtariClipRecord[];
}): Promise<{ ok: true; debrief: RtariDebrief } | { ok: false; fallo: FalloExamen }> {
  const r = await pedir<{ debrief?: RtariDebrief }>("/api/rtari/examen/evaluar", input);
  if (!r.ok) return r;
  return r.body.debrief ? { ok: true, debrief: r.body.debrief } : { ok: false, fallo: "servidor" };
}

export function avisarSalida(sessionId: string, durationSec: number, token: string): void {
  try {
    void fetch("/api/rtari/settle", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        sessionId,
        model: "examen",
        durationSec: Math.round(durationSec),
        usage: {},
      }),
    }).catch(() => {});
  } catch {
    return;
  }
}

export async function tokenActual(): Promise<string> {
  try {
    return (await supabase.auth.getSession()).data.session?.access_token ?? "";
  } catch {
    return "";
  }
}

export async function subirClip(
  userId: string,
  sessionId: string,
  n: number,
  clip: ClipGrabado,
): Promise<boolean> {
  if (!clip.blob || clip.blob.size === 0) return false;
  for (let intento = 0; intento < 3; intento++) {
    const ok = await subirAudio(
      rutaItem(userId, sessionId, n, clip.ext),
      clip.blob,
      clip.blob.type || "audio/webm",
    ).catch(() => false);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 800 * (intento + 1)));
  }
  return false;
}

export async function enlaceClip(
  userId: string,
  sessionId: string,
  clip: RtariClipRecord,
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("rtari-audio")
    .createSignedUrl(rutaItem(userId, sessionId, clip.n, clip.ext), 3600);
  return error ? null : (data?.signedUrl ?? null);
}
