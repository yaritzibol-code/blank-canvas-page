/**
 * Expediente del estudiante para el panel admin.
 *
 * Reúne en una sola llamada TODO lo que hizo un estudiante: las colecciones
 * de estudio sincronizadas en `user_state` (cuestionarios, simuladores, AON,
 * Inglés, COMPASS, RTARI con transcripción y evaluación, bitácora, Pathy,
 * flashcards, clases, Learning Paths, biblioteca, logros), las vistas de
 * pantalla con su duración (`activity_events` / `activity_sessions`), las
 * grabaciones de RTARI (con enlace firmado) y los movimientos de
 * FlightPoints. Los chats con Yaris se paginan aparte con `adminYarisLogs`.
 *
 * Seguridad: valida `is_admin()` con el cliente del usuario ANTES de usar la
 * llave de servicio, y todas las consultas filtran por el `userId` pedido.
 * `user_state` tiene RLS de fila propia, por eso el navegador de la admin no
 * trae estos datos: se leen aquí, en el servidor.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DOSSIER_COLLECTIONS,
  normalizeUserState,
  type DossierFp,
  type DossierRecording,
  type DossierSession,
  type DossierView,
  type StudentDossier,
} from "@/lib/admin/dossier";
import { EXAMEN_TOTAL, type SeccionExamen } from "@/modules/rtari/examen-formato";
import { carpetaItems, numeroDeItem } from "@/modules/rtari/rutas";

type Res<T> = T | { error: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertAdmin(supabase: any): Promise<string | null> {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) return `No se pudo validar rol admin: ${error.message}`;
  if (!data) return "Requiere rol admin.";
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tope de vistas de pantalla leídas (páginas de 1000). */
const MAX_VIEWS = 5000;

export const adminStudentDossier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string; days?: number }) => {
    const userId = typeof data?.userId === "string" ? data.userId.trim() : "";
    if (!UUID.test(userId)) throw new Error("userId inválido.");
    return {
      userId,
      days: Math.min(Math.max(Math.round(Number(data?.days) || 180), 1), 365),
    };
  })
  .handler(async ({ data, context }): Promise<Res<StudentDossier>> => {
    const guard = await assertAdmin(context.supabase);
    if (guard) return { error: guard };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = data;
    const since = new Date(Date.now() - data.days * 86400000).toISOString();
    const errors: string[] = [];

    const stateQ = supabaseAdmin
      .from("user_state")
      .select("collection,data")
      .eq("user_id", userId)
      .in("collection", DOSSIER_COLLECTIONS as unknown as string[]);

    const viewsQ = (async (): Promise<DossierView[]> => {
      const out: DossierView[] = [];
      for (let from = 0; from < MAX_VIEWS; from += 1000) {
        const { data: rows, error } = await supabaseAdmin
          .from("activity_events")
          .select("id,created_at,path,label,duration_ms,session_id")
          .eq("user_id", userId)
          .eq("type", "view")
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .range(from, from + 999);
        if (error) {
          errors.push(`Vistas de pantalla: ${error.message}`);
          break;
        }
        for (const r of rows ?? [])
          out.push({
            id: r.id,
            at: r.created_at,
            path: r.path ?? "/",
            label: r.label ?? "",
            durationMs: r.duration_ms ?? 0,
            sessionId: r.session_id,
          });
        if (!rows || rows.length < 1000) break;
      }
      return out;
    })();

    const sessionsQ = supabaseAdmin
      .from("activity_sessions")
      .select(
        "id,started_at,last_seen_at,ended_at,engaged_ms,screen_count,device,entry_label,exit_label",
      )
      .eq("user_id", userId)
      .gte("started_at", since)
      .order("started_at", { ascending: false })
      .limit(1000);

    const fpQ = supabaseAdmin
      .from("fp_transactions")
      .select("id,occurred_at,amount,kind,activity_label,activity_type,rule_key,detail,status")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(500);

    const recQ = supabaseAdmin
      .from("rtari_grabaciones")
      .select(
        "id,created_at,duration_sec,nivel,nivel_global,local_session_id,session_id,storage_path",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);

    const [stateR, views, sessR, fpR, recR] = await Promise.all([
      stateQ,
      viewsQ,
      sessionsQ,
      fpQ,
      recQ,
    ]);

    if (stateR.error) return { error: `Estado del estudiante: ${stateR.error.message}` };
    const state = normalizeUserState(userId, stateR.data ?? []);

    if (sessR.error) errors.push(`Sesiones: ${sessR.error.message}`);
    const sessions: DossierSession[] = (sessR.data ?? []).map((s) => ({
      id: s.id,
      startedAt: s.started_at,
      lastSeenAt: s.last_seen_at,
      endedAt: s.ended_at,
      engagedMs: s.engaged_ms ?? 0,
      screenCount: s.screen_count ?? 0,
      device: s.device ?? "",
      entryLabel: s.entry_label,
      exitLabel: s.exit_label,
    }));

    if (fpR.error) errors.push(`FlightPoints: ${fpR.error.message}`);
    const fp: DossierFp[] = (fpR.data ?? []).map((f) => ({
      id: f.id,
      at: f.occurred_at,
      amount: Number(f.amount ?? 0),
      kind: f.kind,
      label: f.activity_label,
      activityType: f.activity_type,
      ruleKey: f.rule_key,
      detail: f.detail,
      status: f.status,
    }));

    if (recR.error) errors.push(`Grabaciones RTARI: ${recR.error.message}`);
    const recRows = recR.data ?? [];
    const paths = recRows.map((r) => r.storage_path).filter((p): p is string => !!p);
    const signed = new Map<string, string>();
    if (paths.length > 0) {
      const { data: urls, error } = await supabaseAdmin.storage
        .from("rtari-audio")
        .createSignedUrls(paths, 60 * 60);
      if (error) errors.push(`Audio RTARI: ${error.message}`);
      for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
    }
    const recordings: DossierRecording[] = recRows.map((r) => ({
      id: r.id,
      at: r.created_at,
      durationSec: r.duration_sec ?? 0,
      nivel: r.nivel,
      nivelGlobal: r.nivel_global,
      localSessionId: r.local_session_id,
      sessionId: r.session_id,
      audioUrl: r.storage_path ? (signed.get(r.storage_path) ?? null) : null,
    }));

    return {
      ...state,
      userId,
      generatedAt: new Date().toISOString(),
      since,
      views,
      sessions,
      fp,
      recordings,
      // Yaris se pagina aparte con `adminYarisLogs` (puede ser mucho texto).
      yaris: [],
      errors,
    };
  });

export interface AdminExamenItem {
  n: number;
  seccion: SeccionExamen | null;
  consigna: string;
  oyo: string | null;
  estimuloUrl: string | null;
  imagen: string | null;
  tarjeta: string[];
  respuestaUrl: string | null;
}

export const adminRtariExamen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string; sessionId: string; itemIds?: string[] }) => {
    if (!UUID.test(data?.userId ?? "")) throw new Error("userId inválido.");
    if (!UUID.test(data?.sessionId ?? "")) throw new Error("sessionId inválido.");
    const itemIds = Array.isArray(data.itemIds)
      ? data.itemIds.filter((x) => typeof x === "string" && x.length <= 60).slice(0, EXAMEN_TOTAL)
      : [];
    return { userId: data.userId, sessionId: data.sessionId, itemIds };
  })
  .handler(async ({ data, context }): Promise<Res<{ items: AdminExamenItem[] }>> => {
    const guard = await assertAdmin(context.supabase);
    if (guard) return { error: guard };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { cargarBancoExamen } = await import("@/lib/rtari-examen.server");
    const { armarExamen } = await import("@/modules/rtari/examen");
    const bucket = supabaseAdmin.storage.from("rtari-audio");
    const carpeta = carpetaItems(data.userId, data.sessionId);
    const [archivos, banco] = await Promise.all([
      bucket.list(carpeta, { limit: 100 }),
      data.itemIds.length === EXAMEN_TOTAL ? cargarBancoExamen() : null,
    ]);
    if (archivos.error) return { error: `Audio del examen: ${archivos.error.message}` };
    const rutas = new Map<number, string>();
    for (const f of archivos.data ?? []) {
      const n = numeroDeItem(f.name);
      if (n !== null) rutas.set(n, `${carpeta}/${f.name}`);
    }
    const firmadas = new Map<string, string>();
    if (rutas.size > 0) {
      const { data: urls, error } = await bucket.createSignedUrls([...rutas.values()], 60 * 60);
      if (error) return { error: `Audio del examen: ${error.message}` };
      for (const u of urls ?? []) if (u.path && u.signedUrl) firmadas.set(u.path, u.signedUrl);
    }
    const armados = banco ? armarExamen(data.itemIds, banco) : null;
    const numeros = armados
      ? armados.map((x) => x.publico.n)
      : [...rutas.keys()].sort((a, b) => a - b);
    return {
      items: numeros.map((n) => {
        const x = armados?.[n - 1];
        return {
          n,
          seccion: x?.publico.seccion ?? null,
          consigna: x?.clave.tarea ?? "",
          oyo: x?.clave.oiste ?? null,
          estimuloUrl: x?.publico.radio?.audio ?? null,
          imagen: x?.publico.imagen ?? null,
          tarjeta: x
            ? [
                ...(x.publico.indicativo ? [x.publico.indicativo] : []),
                ...(x.publico.tarjeta ?? []),
                ...(x.publico.datos ?? []),
              ]
            : [],
          respuestaUrl: firmadas.get(rutas.get(n) ?? "") ?? null,
        };
      }),
    };
  });
