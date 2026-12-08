/**
 * Agregado ligero para "Hoy" (inicio del panel admin) y los contadores del menú.
 *
 * Una sola llamada con conteos (no filas completas) en lugar de pedir el panel
 * de control, las disputas, la salud y FlightPoints por separado. Cada fuente
 * falla por su cuenta: si una consulta no responde, ese campo llega en `null`
 * y la pantalla la omite en vez de inventar un cero.
 *
 * Valida `is_admin()` server-side antes de tocar `supabaseAdmin`.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { disputeStatus, latestHealthByKey } from "@/lib/admin/ops-presentation";

type Res<T> = T | { error: string };
type Env = "live" | "sandbox";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertAdmin(supabase: any): Promise<string | null> {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) return `No se pudo validar rol admin: ${error.message}`;
  if (!data) return "Requiere rol admin.";
  return null;
}

export interface AdminHoy {
  environment: Env;
  /** MRR estimado a precio de lista (misma RPC que el panel de control). */
  mrr: number | null;
  disputes: {
    /** Abiertas que requieren respuesta (needs_response / warning_needs_response). */
    needsResponse: number;
    /** Abiertas en total (incluye "en revisión"). */
    open: number;
    /** Fecha límite de evidencia más próxima de las que requieren respuesta. */
    nextDueBy: string | null;
  } | null;
  /** Eventos de Stripe con estado `failed` en las últimas 24 h. */
  stripeFailed24h: number | null;
  health: {
    /** Revisiones distintas (último resultado de cada una). */
    total: number;
    failing: string[];
    lastAt: string | null;
  } | null;
  /** Alertas de FlightPoints de los últimos 7 días. */
  fpAlerts7d: number | null;
  /** IA de los últimos 7 días: costo real + tokens sin costo propio (se estiman). */
  ai7d: {
    calls: number;
    costUsd: number;
    tokensInEst: number;
    tokensOutEst: number;
  } | null;
}

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

export const adminHoy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment?: Env }) => ({
    environment: (data?.environment === "sandbox" ? "sandbox" : "live") as Env,
  }))
  .handler(async ({ data, context }): Promise<Res<AdminHoy>> => {
    const guard = await assertAdmin(context.supabase);
    if (guard) return { error: guard };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const env = data.environment;
    const now = Date.now();
    const since24h = new Date(now - 24 * 3600_000).toISOString();
    const since7d = new Date(now - 7 * 86400_000).toISOString();

    const [mrr, disputes, stripeFailed24h, health, fpAlerts7d, ai7d] = await Promise.all([
      safe(async () => {
        const r = await db.rpc("admin_mrr", { check_env: env });
        if (r.error) throw r.error;
        return Number(r.data ?? 0);
      }),
      safe(async () => {
        const r = await db
          .from("disputes")
          .select("status,evidence_due_by")
          .eq("environment", env)
          .order("created_at", { ascending: false })
          .limit(200);
        if (r.error) throw r.error;
        let open = 0;
        let needsResponse = 0;
        let nextDueBy: string | null = null;
        for (const d of (r.data ?? []) as {
          status: string | null;
          evidence_due_by: string | null;
        }[]) {
          const st = disputeStatus(d.status);
          if (!st.open) continue;
          open++;
          if (d.status === "needs_response" || d.status === "warning_needs_response") {
            needsResponse++;
            if (d.evidence_due_by && (!nextDueBy || d.evidence_due_by < nextDueBy))
              nextDueBy = d.evidence_due_by;
          }
        }
        return { open, needsResponse, nextDueBy };
      }),
      safe(async () => {
        const r = await db
          .from("stripe_events")
          .select("id", { count: "exact", head: true })
          .eq("environment", env)
          .eq("status", "failed")
          .gte("received_at", since24h);
        if (r.error) throw r.error;
        return Number(r.count ?? 0);
      }),
      safe(async () => {
        const r = await db
          .from("health_checks")
          .select("check_key,ok,created_at,message")
          .order("created_at", { ascending: false })
          .limit(60);
        if (r.error) throw r.error;
        const latest = latestHealthByKey(
          (r.data ?? []) as {
            check_key: string;
            ok: boolean;
            created_at: string;
            message: string | null;
          }[],
        );
        return {
          total: latest.length,
          failing: latest.filter((c) => !c.ok).map((c) => c.check_key),
          lastAt: latest.reduce<string | null>(
            (acc, c) => (!acc || c.created_at > acc ? c.created_at : acc),
            null,
          ),
        };
      }),
      safe(async () => {
        const r = await db
          .from("fp_alerts")
          .select("id", { count: "exact", head: true })
          .gte("created_at", since7d);
        if (r.error) throw r.error;
        return Number(r.count ?? 0);
      }),
      safe(async () => {
        const r = await db.rpc("admin_ai_daily", { days_back: 7 });
        if (r.error) throw r.error;
        const rows = (r.data ?? []) as Record<string, unknown>[];
        return rows.reduce<NonNullable<AdminHoy["ai7d"]>>(
          (acc, x) => ({
            calls: acc.calls + Number(x.calls ?? 0),
            costUsd: acc.costUsd + Number(x.cost_usd ?? 0),
            tokensInEst: acc.tokensInEst + Number(x.tokens_in_est ?? 0),
            tokensOutEst: acc.tokensOutEst + Number(x.tokens_out_est ?? 0),
          }),
          { calls: 0, costUsd: 0, tokensInEst: 0, tokensOutEst: 0 },
        );
      }),
    ]);

    return { environment: env, mrr, disputes, stripeFailed24h, health, fpAlerts7d, ai7d };
  });
