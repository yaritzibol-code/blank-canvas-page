/**
 * Piezas del perfil de estudiante que comparten la lista (cajón de vista
 * rápida) y la página de perfil completo, para que ambas muestren lo mismo.
 */
import { useEffect, useState } from "react";
import { Badge, fmtDate, fmtDateTime } from "./AdminShell";
import { Field, fieldGridStyle, Notice } from "./ui";
import type { AdminSubscriptions } from "./use-admin-subscriptions";
import {
  ACCESS_STATUS_LABEL,
  adminAccessStatusFor,
  couponRedemptions,
  enrollmentInfo,
  nextCharge,
  SOURCE_LABEL,
  STRIPE_STATUS_LABEL,
  type StudentClassification,
  type SubscriptionSummary,
} from "@/lib/admin/student-status";
import { adminCommunityDirectory, type AdminComunidadFila } from "@/lib/fp/fp.functions";
import { formatPrice, planById, type PlanId } from "@/lib/pricing";
import { cloudEnabled, logAccessChange, planLabel, updateUser, type User } from "@/lib/store";

/* ───────────────────────── Badge de segmento ───────────────────────── */

export function SegmentBadge({ k }: { k: StudentClassification }) {
  return <Badge text={k.label} color={k.color} title={SOURCE_LABEL[k.source]} />;
}

/** "Vence en 5 días" / "Venció hace 2 días" / "Sin vencimiento". */
export function daysLeftText(k: Pick<StudentClassification, "daysLeft" | "endsAt">): string {
  if (k.daysLeft === null) return k.endsAt ? "—" : "Sin vencimiento";
  if (k.daysLeft > 1) return `Vence en ${k.daysLeft} días`;
  if (k.daysLeft === 1) return "Vence mañana";
  if (k.daysLeft === 0) return "Vence hoy";
  return `Venció hace ${-k.daysLeft} ${k.daysLeft === -1 ? "día" : "días"}`;
}

export function daysLeftColor(k: Pick<StudentClassification, "daysLeft">): string {
  if (k.daysLeft === null) return "#93A4BF";
  if (k.daysLeft < 0) return "#ff8a7d";
  if (k.daysLeft <= 3) return "#f3c26b";
  return "#B8C5DA";
}

export function WarningsNotice({ k }: { k: StudentClassification }) {
  if (k.warnings.length === 0) return null;
  return (
    <Notice tone="warn">
      <strong>Revisa estos datos:</strong>
      <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
        {k.warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </Notice>
  );
}

/* ───────────────────────── Plan y acceso ───────────────────────── */

export function PlanAccessFields({ u, k }: { u: User; k: StudentClassification }) {
  const insc = enrollmentInfo(u);
  const cupones = couponRedemptions(u);
  return (
    <div style={fieldGridStyle}>
      <Field label="Plan">
        {planLabel(u)}
        {planLabel(u) !== u.planNombre && (
          <span style={{ display: "block", fontSize: ".7rem", color: "var(--adm-text-3)" }}>
            Guardado: {u.planNombre}
          </span>
        )}
      </Field>
      <Field label="Acceso hoy">
        <span
          style={{ color: k.isPro ? "var(--adm-success)" : "var(--adm-text-2)", fontWeight: 700 }}
        >
          {k.isPro ? "Pro" : "Básica (sin Pro)"}
        </span>
      </Field>
      <Field label="Fuente">{SOURCE_LABEL[k.source]}</Field>
      <Field label="Estado guardado">{ACCESS_STATUS_LABEL[u.accessStatus] ?? u.accessStatus}</Field>
      <Field label="Inicio">{fmtDate(u.accessStart)}</Field>
      <Field label="Fin">{k.endsAt ? fmtDate(k.endsAt) : "Sin vencimiento"}</Field>
      <Field label="Días restantes">
        <span style={{ color: daysLeftColor(k), fontWeight: 700 }}>{daysLeftText(k)}</span>
      </Field>
      <Field label="Inscripción">
        <span title={insc.detail}>
          {insc.label}
          <span style={{ display: "block", fontSize: ".7rem", color: "var(--adm-text-3)" }}>
            {insc.detail}
          </span>
        </span>
      </Field>
      <Field label="Cupones canjeados">
        {cupones.length === 0
          ? "Ninguno"
          : cupones.map((c) => (
              <span key={c.code} style={{ display: "block" }}>
                {c.code}
                {c.legacy ? " (código anterior)" : ""}
                <span style={{ color: "var(--adm-text-3)", fontSize: ".72rem" }}>
                  {" "}
                  · {c.redeemedAt ? fmtDate(c.redeemedAt) : "sin fecha"}
                  {c.days ? ` · ${c.days} días` : ""}
                </span>
              </span>
            ))}
      </Field>
    </div>
  );
}

/* ───────────────────────── Stripe ───────────────────────── */

export function StripeFields({
  sub,
  subs,
}: {
  sub: SubscriptionSummary | null | undefined;
  subs: AdminSubscriptions;
}) {
  if (subs.state === "demo")
    return (
      <p style={{ fontSize: ".8rem", color: "var(--adm-text-3)" }}>
        Sin datos de Stripe en modo demo.
      </p>
    );
  if (subs.state === "loading")
    return <p style={{ fontSize: ".8rem", color: "var(--adm-text-3)" }}>Consultando Stripe…</p>;
  if (subs.state === "error")
    return (
      <p style={{ fontSize: ".8rem", color: "var(--adm-danger)" }}>
        Sin datos: no se pudo leer Stripe ({subs.error}).
      </p>
    );
  if (!sub)
    return (
      <p style={{ fontSize: ".8rem", color: "var(--adm-text-3)" }}>
        Sin suscripción en Stripe ({subs.environment}).
      </p>
    );
  const next = nextCharge(sub);
  return (
    <div style={fieldGridStyle}>
      <Field label="Estado en Stripe">
        {STRIPE_STATUS_LABEL[sub.status] ?? sub.status}
        {sub.grantsPro ? "" : " · no da Pro"}
      </Field>
      <Field label="Periodo actual hasta">{fmtDateTime(sub.currentPeriodEnd)}</Field>
      <Field label="Próximo cargo">
        {next ? (
          <>
            {fmtDate(next.date)} · {formatPrice(next.amount)}{" "}
            <span style={{ fontSize: ".66rem", color: "var(--adm-warning)", fontWeight: 700 }}>
              ESTIMADO
            </span>
          </>
        ) : sub.cancelAtPeriodEnd ? (
          "No se renovará (cancelación programada)"
        ) : (
          "Sin cargo programado"
        )}
      </Field>
      <Field label="Suscripciones registradas">{sub.rows}</Field>
    </div>
  );
}

/* ───────────────────────── Comunidad ───────────────────────── */

let communityCache: { at: number; rows: Map<string, AdminComunidadFila> } | null = null;

/** Directorio de Comunidad (indicativo ↔ alumno). Solo admin, en el servidor. */
export function useCommunityDirectory(): {
  rows: Map<string, AdminComunidadFila>;
  state: "demo" | "loading" | "ok" | "error";
} {
  const [value, setValue] = useState<{
    rows: Map<string, AdminComunidadFila>;
    state: "demo" | "loading" | "ok" | "error";
  }>(() =>
    communityCache && Date.now() - communityCache.at < 60_000
      ? { rows: communityCache.rows, state: "ok" }
      : { rows: new Map(), state: "loading" },
  );
  useEffect(() => {
    if (!cloudEnabled()) {
      setValue({ rows: new Map(), state: "demo" });
      return;
    }
    if (communityCache && Date.now() - communityCache.at < 60_000) return;
    let alive = true;
    void adminCommunityDirectory()
      .then((lista) => {
        const rows = new Map(lista.map((f) => [f.userId, f]));
        communityCache = { at: Date.now(), rows };
        if (alive) setValue({ rows, state: "ok" });
      })
      .catch(() => {
        if (alive) setValue({ rows: new Map(), state: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return value;
}

/* ───────────────────────── Acción: cambiar plan ───────────────────────── */

/**
 * Asigna un plan del catálogo a mano. Un Pro puesto por la administración se
 * guarda como "extendido" (no "activo", que es el estado de Stripe) para que
 * el panel y la conciliación con Stripe distingan la fuente. Queda en el
 * historial de accesos.
 */
export function applyPlanChange(user: User, id: PlanId, origen: string): string {
  const def = planById(id);
  updateUser(user.id, {
    plan: def.tier,
    planNombre: def.nombre,
    accessStatus: adminAccessStatusFor(def.tier, def.id === "prueba"),
    accessEnd: def.dias === null ? null : new Date(Date.now() + def.dias * 86400000).toISOString(),
  });
  logAccessChange(user.id, "Cambio de plan", `${def.nombre} — ${origen}`);
  return def.nombre;
}
