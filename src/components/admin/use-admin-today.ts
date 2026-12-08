/**
 * Datos de "Hoy": lo que requiere atención, los contadores y el pulso.
 *
 * Lo usan la pantalla Hoy (`/admin`) y los contadores del menú lateral, así el
 * número del menú y la lista de Hoy salen de la misma regla. Fuentes:
 *  - store local (estudiantes, reportes, actividad) — siempre;
 *  - suscripciones de Stripe (`useAdminSubscriptions`, caché compartida);
 *  - `adminHoy` (disputas, eventos fallidos, salud, FlightPoints, MRR, IA),
 *    con caché de 2 min y fallo silencioso por fuente (el campo queda `null`
 *    y la fila se omite: nunca se inventa un cero).
 */
import { useEffect, useMemo, useState } from "react";
import { adminHoy, type AdminHoy } from "@/lib/admin-hoy.functions";
import { getAdminEnv } from "@/lib/admin-env";
import { useAdminSubscriptions, type AdminSubscriptions } from "./use-admin-subscriptions";
import {
  classifyStudent,
  computeStudentCounters,
  type StudentCounters,
} from "@/lib/admin/student-status";
import {
  countByDay,
  cumulative,
  sumSeries,
  uniqueByDay,
  type DayBucket,
} from "@/lib/admin/admin-presentation";
import {
  cloudEnabled,
  getActivity,
  getReports,
  getUsers,
  studentGeneralState,
  useStoreVersion,
} from "@/lib/store";
import type { AdminModuleId } from "./admin-modules";

export type AttentionSeverity = "danger" | "warning" | "info";

export interface AttentionRow {
  id: string;
  severity: AttentionSeverity;
  label: string;
  /** Detalle corto opcional (p. ej. fecha límite). */
  detail?: string;
  count: number;
  action: string;
  to: string;
  search?: Record<string, unknown>;
  /** Módulo donde se resuelve (para el contador del menú). */
  module: AdminModuleId;
}

export type ServerState = "demo" | "loading" | "ok" | "error";

export interface AdminHoyState {
  state: ServerState;
  data: AdminHoy | null;
  error: string | null;
}

/* ───────── Caché del agregado de servidor ───────── */

const TTL_MS = 120_000;
let cache: { at: number; env: string; value: AdminHoyState } | null = null;
let inflight: Promise<AdminHoyState> | null = null;

async function loadHoy(env: "live" | "sandbox"): Promise<AdminHoyState> {
  try {
    const r = await adminHoy({ data: { environment: env } });
    if ("error" in r) return { state: "error", data: null, error: r.error };
    return { state: "ok", data: r, error: null };
  } catch (e) {
    return {
      state: "error",
      data: null,
      error: e instanceof Error ? e.message : "Sin conexión",
    };
  }
}

export function useAdminHoyServer(): AdminHoyState {
  const [value, setValue] = useState<AdminHoyState>(() =>
    cache && Date.now() - cache.at < TTL_MS
      ? cache.value
      : { state: "loading", data: null, error: null },
  );
  useEffect(() => {
    if (!cloudEnabled()) {
      setValue({ state: "demo", data: null, error: null });
      return;
    }
    const env = getAdminEnv();
    if (cache && cache.env === env && Date.now() - cache.at < TTL_MS) {
      setValue(cache.value);
      return;
    }
    let alive = true;
    inflight ??= loadHoy(env).finally(() => {
      inflight = null;
    });
    void inflight.then((v) => {
      if (v.state === "ok") cache = { at: Date.now(), env, value: v };
      if (alive) setValue(v);
    });
    return () => {
      alive = false;
    };
  }, []);
  return value;
}

/* ───────── Reglas de atención ───────── */

const TREND_DAYS = 14;
const SEVERITY_ORDER: Record<AttentionSeverity, number> = { danger: 0, warning: 1, info: 2 };

export interface AdminToday {
  rows: AttentionRow[];
  counters: StudentCounters;
  subs: AdminSubscriptions;
  server: AdminHoyState;
  pulse: {
    /** Estudiantes con actividad de estudio registrada por día. */
    active: DayBucket[];
    signups: DayBucket[];
    accounts: DayBucket[];
  };
}

function daysUntilText(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return undefined;
  const d = Math.ceil((t - Date.now()) / 86400000);
  if (d < 0) return "evidencia vencida";
  if (d === 0) return "evidencia vence hoy";
  return `evidencia vence en ${d} ${d === 1 ? "día" : "días"}`;
}

export function useAdminToday(): AdminToday {
  const version = useStoreVersion();
  const subs = useAdminSubscriptions();
  const server = useAdminHoyServer();

  const local = useMemo(() => {
    const now = Date.now();
    const users = getUsers();
    const counters = computeStudentCounters(users, subs.subs, now);
    const seen = new Set<string>();
    const students = users.filter(
      (u) => u.role === "student" && !u.deactivatedAt && !seen.has(u.id) && seen.add(u.id),
    );
    let expiring = 0;
    let trialsEnding = 0;
    let failed = 0;
    let riesgo = 0;
    let cerca = 0;
    for (const u of students) {
      const sub = subs.subs ? (subs.subs.get(u.id) ?? null) : undefined;
      const k = classifyStudent(u, sub, now);
      const d = k.daysLeft;
      if (k.isPro && d !== null && d >= 0 && d <= 7 && k.segment !== "prueba_activa") expiring++;
      if (k.segment === "prueba_activa" && d !== null && d >= 0 && d <= 3) trialsEnding++;
      if (sub && (sub.status === "past_due" || sub.status === "unpaid")) failed++;
      const state = studentGeneralState(u);
      if (state === "En riesgo de abandono") riesgo++;
      else if (state === "Cerca del CIAAC") cerca++;
    }
    const ids = new Set(students.map((u) => u.id));
    const signups = countByDay(
      students.map((u) => u.createdAt),
      TREND_DAYS,
      now,
    );
    const pulse = {
      active: uniqueByDay(
        getActivity().filter((a) => ids.has(a.userId)),
        TREND_DAYS,
        now,
      ),
      signups,
      accounts: cumulative(signups, Math.max(0, students.length - sumSeries(signups))),
    };
    const pendingReports = getReports().filter(
      (r) => r.estado === "pendiente" || r.estado === "en_proceso",
    ).length;
    return { counters, expiring, trialsEnding, failed, riesgo, cerca, pulse, pendingReports };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, subs.subs]);

  const rows = useMemo(() => {
    const out: AttentionRow[] = [];
    const add = (r: AttentionRow) => {
      if (r.count > 0) out.push(r);
    };
    const s = server.data;
    if (s?.disputes)
      add({
        id: "disputas",
        severity: "danger",
        label: "Disputas que requieren respuesta",
        detail: daysUntilText(s.disputes.nextDueBy),
        count: s.disputes.needsResponse,
        action: "Defender",
        to: "/admin/ingresos/disputas",
        module: "ingresos",
      });
    if (subs.state === "ok")
      add({
        id: "pagos",
        severity: "danger",
        label: "Pagos fallidos en Stripe",
        detail: "Suscripción vencida o sin pagar",
        count: local.failed,
        action: "Revisar",
        to: "/admin/ingresos/stripe",
        module: "ingresos",
      });
    if (s && s.stripeFailed24h !== null)
      add({
        id: "eventos",
        severity: "danger",
        label: "Eventos de Stripe con error (24 h)",
        count: s.stripeFailed24h,
        action: "Revisar",
        to: "/admin/ingresos/stripe",
        search: { status: "failed" },
        module: "ingresos",
      });
    if (s?.health)
      add({
        id: "salud",
        severity: "danger",
        label: "Revisiones del sistema en rojo",
        detail: s.health.failing.slice(0, 2).join(", "),
        count: s.health.failing.length,
        action: "Revisar",
        to: "/admin/ajustes/sistema",
        module: "ajustes",
      });
    add({
      id: "vencen",
      severity: "warning",
      label: "Pro vence en 7 días",
      count: local.expiring,
      action: "Ver lista",
      to: "/admin/estudiantes/vencimientos",
      search: { win: "semana" },
      module: "estudiantes",
    });
    add({
      id: "sinverificar",
      severity: "warning",
      label: "Pro sin suscripción verificada",
      detail: "El perfil dice Pro, Stripe no lo confirma",
      count: local.counters.stripeKnown ? local.counters.proSinVerificar : 0,
      action: "Revisar",
      to: "/admin/estudiantes",
      search: { seg: "pro_sin_verificar" },
      module: "estudiantes",
    });
    add({
      id: "reportes",
      severity: "warning",
      label: "Reportes de soporte sin cerrar",
      detail: "Pendientes o en proceso",
      count: local.pendingReports,
      action: "Atender",
      to: "/admin/comunicacion",
      module: "comunicacion",
    });
    if (s && s.fpAlerts7d !== null)
      add({
        id: "fp",
        severity: "warning",
        label: "Alertas de FlightPoints (7 días)",
        count: s.fpAlerts7d,
        action: "Ver",
        to: "/admin/ajustes/flightpoints",
        search: { tab: "alertas" },
        module: "ajustes",
      });
    add({
      id: "pruebas",
      severity: "info",
      label: "Pruebas 14FLYFREE que terminan en 3 días",
      count: local.trialsEnding,
      action: "Ver lista",
      to: "/admin/estudiantes",
      search: { seg: "prueba_activa", orden: "vencimiento", dir: "asc" },
      module: "estudiantes",
    });
    add({
      id: "riesgo",
      severity: "info",
      label: "En riesgo de abandono",
      detail: "21+ días sin entrar",
      count: local.riesgo,
      action: "Ver inactivos",
      to: "/admin/estudiantes",
      search: { inactivos: true, orden: "actividad", dir: "asc" },
      module: "estudiantes",
    });
    add({
      id: "ciaac",
      severity: "info",
      label: "Examen CIAAC en 30 días",
      count: local.cerca,
      action: "Ver lista",
      to: "/admin/estudiantes",
      search: { ciaac: true },
      module: "estudiantes",
    });
    add({
      id: "datos",
      severity: "info",
      label: "Perfiles con plan y acceso que no cuadran",
      count: local.counters.withWarnings,
      action: "Ver",
      to: "/admin/estudiantes/vencimientos",
      module: "estudiantes",
    });
    return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }, [local, server.data, subs.state]);

  return { rows, counters: local.counters, subs, server, pulse: local.pulse };
}

/** Contador del menú por módulo: suma de filas urgentes (rojo/ámbar) de ese módulo. */
export function moduleBadges(
  rows: AttentionRow[],
): Partial<Record<AdminModuleId, { count: number; severity: AttentionSeverity }>> {
  const out: Partial<Record<AdminModuleId, { count: number; severity: AttentionSeverity }>> = {};
  const urgent = rows.filter((r) => r.severity !== "info");
  if (urgent.length > 0)
    out.hoy = {
      count: urgent.length,
      severity: urgent.some((r) => r.severity === "danger") ? "danger" : "warning",
    };
  for (const r of urgent) {
    if (r.module === "estudiantes" || r.module === "ajustes") continue;
    const cur = out[r.module];
    out[r.module] = {
      count: (cur?.count ?? 0) + r.count,
      severity: cur?.severity === "danger" || r.severity === "danger" ? "danger" : "warning",
    };
  }
  return out;
}
