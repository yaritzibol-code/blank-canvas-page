/**
 * Acciones de acceso de una estudiante, compartidas (fase 4):
 * - `AccessActionsMenu`: el menú "⋯" que se usa en Estudiantes › Lista,
 *   Estudiantes › Vencimientos y el Perfil. Muestra solo las acciones que la
 *   pantalla le pasa y las que tienen sentido para el estado del acceso.
 * - `useAccessActions`: la lógica de extender 30 días, activar, pausar /
 *   reactivar y cancelar (antes en Accesos y membresías), con el diálogo de
 *   confirmación y la casilla "Cancelar también en Stripe" de la fase 1
 *   (`StripeCancelOption`). El Perfil conserva sus diálogos más completos
 *   (días y motivo, garantía, fechas…) y solo usa el menú.
 */
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { adminAccessStatusFor } from "@/lib/admin/student-status";
import { logAccessChange, updateUser, type User } from "@/lib/store";
import { StripeCancelOption, useStripeCancel } from "./StripeCancelOption";
import type { AdminSubscriptions } from "./use-admin-subscriptions";
import { buttonClass, ConfirmDialog, cx } from "./ui";

/* ───────────────────────── Menú "⋯" ───────────────────────── */

export interface AccessMenuHandlers {
  /** Extender (en listas: 30 días; en el Perfil abre su diálogo). */
  onExtend?: () => void;
  extendLabel?: string;
  onGarantia?: () => void;
  onChangePlan?: () => void;
  onEditDates?: () => void;
  /** Activar un acceso cancelado o vencido. */
  onActivate?: () => void;
  /** Pausar (pide confirmación) o reactivar si está en pausa. */
  onPauseToggle?: () => void;
  /** Cancelar (pide confirmación). */
  onCancel?: () => void;
  onWhatsApp?: () => void;
  onResetPassword?: () => void;
  /** Enlace "Abrir perfil" (se omite dentro del propio perfil). */
  profileId?: string;
}

type Item =
  | {
      kind: "action";
      key: string;
      label: string;
      icon: FPIconName;
      danger?: boolean;
      run: () => void;
    }
  | { kind: "link"; key: string; label: string; icon: FPIconName; id: string }
  | { kind: "sep"; key: string };

function menuItems(u: User, h: AccessMenuHandlers): Item[] {
  const isOff = u.accessStatus === "cancelado" || u.accessStatus === "vencido";
  const isPaused = u.accessStatus === "pausado";
  const grant: Item[] = [];
  if (h.onExtend)
    grant.push({
      kind: "action",
      key: "extend",
      label: h.extendLabel ?? "Extender 30 días",
      icon: "calendar",
      run: h.onExtend,
    });
  if (h.onGarantia)
    grant.push({
      kind: "action",
      key: "garantia",
      label: "Garantía",
      icon: "shield",
      run: h.onGarantia,
    });
  if (h.onChangePlan)
    grant.push({
      kind: "action",
      key: "plan",
      label: "Cambiar plan",
      icon: "refresh",
      run: h.onChangePlan,
    });
  if (h.onEditDates)
    grant.push({
      kind: "action",
      key: "fechas",
      label: "Editar fechas",
      icon: "pencil",
      run: h.onEditDates,
    });
  if (isOff && h.onActivate)
    grant.push({
      kind: "action",
      key: "activate",
      label: "Activar acceso",
      icon: "play",
      run: h.onActivate,
    });
  if (!isOff && isPaused && h.onPauseToggle)
    grant.push({
      kind: "action",
      key: "resume",
      label: "Reactivar acceso",
      icon: "play",
      run: h.onPauseToggle,
    });

  const contact: Item[] = [];
  if (h.onWhatsApp)
    contact.push({ kind: "action", key: "wa", label: "WhatsApp", icon: "chat", run: h.onWhatsApp });
  if (h.onResetPassword)
    contact.push({
      kind: "action",
      key: "reset",
      label: "Resetear contraseña",
      icon: "lock",
      run: h.onResetPassword,
    });
  if (h.profileId)
    contact.push({
      kind: "link",
      key: "perfil",
      label: "Abrir perfil",
      icon: "user",
      id: h.profileId,
    });

  const risk: Item[] = [];
  if (!isOff && !isPaused && h.onPauseToggle)
    risk.push({
      kind: "action",
      key: "pause",
      label: "Pausar acceso…",
      icon: "pause",
      danger: true,
      run: h.onPauseToggle,
    });
  if (u.accessStatus !== "cancelado" && h.onCancel)
    risk.push({
      kind: "action",
      key: "cancel",
      label: "Cancelar acceso…",
      icon: "close",
      danger: true,
      run: h.onCancel,
    });

  const out: Item[] = [];
  for (const [i, group] of [grant, contact, risk].entries()) {
    if (group.length === 0) continue;
    if (out.length > 0) out.push({ kind: "sep", key: `sep-${i}` });
    out.push(...group);
  }
  return out;
}

/** Menú "⋯" con las acciones de acceso de una estudiante. */
export function AccessActionsMenu({
  user,
  size = "sm",
  triggerLabel,
  ...handlers
}: AccessMenuHandlers & {
  user: User;
  size?: "sm" | "md";
  /** Texto visible junto a "⋯" (p. ej. "Acciones" en el Perfil). */
  triggerLabel?: string;
}) {
  const items = menuItems(user, handlers);
  if (items.length === 0) return null;
  const name = user.nombre || user.email;
  const container =
    typeof document !== "undefined" ? document.querySelector<HTMLElement>(".adm-root") : null;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={
            triggerLabel
              ? buttonClass("secondary", size, "adm-access-trigger")
              : cx("adm-icon-btn", size === "sm" && "is-sm", "adm-access-trigger")
          }
          // El nombre accesible empieza con el texto visible ("Más"), WCAG 2.5.3.
          aria-label={
            triggerLabel
              ? `${triggerLabel} acciones de acceso de ${name}`
              : `Acciones de acceso de ${name}`
          }
          title="Acciones de acceso"
        >
          {triggerLabel && <span>{triggerLabel}</span>}
          <span className="adm-access-dots" aria-hidden="true">
            ⋯
          </span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={container ?? undefined}>
        <DropdownMenu.Content
          className="adm-access-menu"
          align="end"
          sideOffset={6}
          collisionPadding={12}
        >
          {items.map((it) =>
            it.kind === "sep" ? (
              <DropdownMenu.Separator key={it.key} className="adm-access-sep" />
            ) : it.kind === "link" ? (
              <DropdownMenu.Item key={it.key} asChild className="adm-access-item">
                <Link to="/admin/estudiantes/perfil" search={{ id: it.id }}>
                  <Icon n={it.icon} size={15} />
                  {it.label}
                </Link>
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.Item
                key={it.key}
                className={cx("adm-access-item", it.danger && "is-danger")}
                onSelect={() => it.run()}
              >
                <Icon n={it.icon} size={15} />
                {it.label}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/* ───────────────────────── Lógica compartida ───────────────────────── */

type Pending = { kind: "cancel" | "pause"; u: User } | null;

/**
 * Extender 30 días, activar, pausar/reactivar y cancelar, con el diálogo de
 * confirmación (y "Cancelar también en Stripe"). Renderiza `dialog` una vez.
 */
export function useAccessActions({
  subs,
  onFlash,
  origin,
}: {
  subs: AdminSubscriptions;
  onFlash: (msg: string, error?: boolean) => void;
  /** Dónde se hizo (queda en el historial), p. ej. "desde Vencimientos". */
  origin: string;
}): {
  extend30: (u: User) => void;
  activate: (u: User) => void;
  pauseToggle: (u: User) => void;
  askCancel: (u: User) => void;
  /** Handlers listos para `AccessActionsMenu`. */
  handlersFor: (u: User) => AccessMenuHandlers;
  dialog: ReactNode;
} {
  const [pending, setPending] = useState<Pending>(null);
  const pendingSub = pending && subs.subs ? (subs.subs.get(pending.u.id) ?? null) : undefined;
  const stripeCancel = useStripeCancel(pending?.u.id, pendingSub, subs.environment);
  const askAccess = (p: NonNullable<Pending>) => {
    stripeCancel.reset();
    setPending(p);
  };

  const extend30 = (u: User) => {
    // Desde hoy si ya venció (antes podía seguir vencido tras "extender") y
    // con plan de pago: sin eso una cuenta Básica no recibía nada.
    const base =
      u.accessEnd && Date.parse(u.accessEnd) > Date.now() ? new Date(u.accessEnd) : new Date();
    updateUser(u.id, {
      plan: "paga",
      ...(u.plan !== "paga" ? { planNombre: "FlightPath Pro (extendido)" } : {}),
      accessEnd: new Date(base.getTime() + 30 * 86400000).toISOString(),
      accessStatus: "extendido",
    });
    logAccessChange(u.id, "Extender acceso", `30 días — ${origin}`);
    onFlash(`Acceso de ${u.nombre.split(" ")[0] || u.email} extendido 30 días`);
  };

  const doPauseToggle = (u: User, cancelledInStripe = false) => {
    const paused = u.accessStatus === "pausado";
    updateUser(u.id, { accessStatus: paused ? adminAccessStatusFor(u.plan) : "pausado" });
    logAccessChange(
      u.id,
      paused ? "Reactivar acceso" : "Pausar acceso",
      (paused ? "Acceso reactivado" : "Acceso pausado") +
        (cancelledInStripe ? " · suscripción cancelada en Stripe" : ""),
    );
    onFlash(
      paused
        ? "Acceso reactivado"
        : cancelledInStripe
          ? "Acceso pausado y suscripción cancelada en Stripe"
          : "Acceso pausado",
    );
  };

  const activate = (u: User) => {
    updateUser(u.id, { accessStatus: adminAccessStatusFor(u.plan) });
    logAccessChange(u.id, "Activar acceso", "Acceso activado por la administradora");
    onFlash("Acceso activado");
  };

  const doCancel = (u: User, cancelledInStripe = false) => {
    updateUser(u.id, { accessStatus: "cancelado" });
    logAccessChange(
      u.id,
      "Cancelar acceso",
      "Acceso cancelado por la administradora" +
        (cancelledInStripe ? " · suscripción cancelada en Stripe" : ""),
    );
    onFlash(
      cancelledInStripe ? "Acceso cancelado y suscripción cancelada en Stripe" : "Acceso cancelado",
      true,
    );
  };

  // Reactivar no pide confirmación; pausar sí (puede cancelar en Stripe).
  const pauseToggle = (u: User) =>
    u.accessStatus === "pausado" ? doPauseToggle(u) : askAccess({ kind: "pause", u });
  const askCancel = (u: User) => askAccess({ kind: "cancel", u });

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      danger
      title={pending?.kind === "cancel" ? "Cancelar acceso" : "Pausar acceso"}
      body={
        pending ? (
          <>
            ¿{pending.kind === "cancel" ? "Cancelar" : "Pausar"} el acceso de{" "}
            <strong>{pending.u.nombre || pending.u.email}</strong>? Pierde Pro de inmediato.
            <StripeCancelOption
              state={stripeCancel}
              sub={pendingSub}
              kind={pending.kind}
              environment={subs.environment}
            />
            {subs.state === "ok" && !stripeCancel.available
              ? " No tiene una suscripción de Stripe activa que cancelar."
              : ""}
          </>
        ) : null
      }
      confirmLabel={
        pending?.kind === "cancel"
          ? stripeCancel.available && stripeCancel.checked
            ? "Cancelar acceso y Stripe"
            : "Sí, cancelar"
          : stripeCancel.available && stripeCancel.checked
            ? "Pausar y cancelar Stripe"
            : "Sí, pausar"
      }
      busy={stripeCancel.busy}
      onCancel={() => {
        if (!stripeCancel.busy) setPending(null);
      }}
      onConfirm={() => {
        const p = pending;
        if (!p) return;
        void stripeCancel.run().then(({ proceed, cancelledInStripe }) => {
          if (!proceed) return;
          if (p.kind === "cancel") doCancel(p.u, cancelledInStripe);
          else doPauseToggle(p.u, cancelledInStripe);
          setPending(null);
        });
      }}
    />
  );

  return {
    extend30,
    activate,
    pauseToggle,
    askCancel,
    handlersFor: (u) => ({
      onExtend: () => extend30(u),
      onActivate: () => activate(u),
      onPauseToggle: () => pauseToggle(u),
      onCancel: () => askCancel(u),
      profileId: u.id,
    }),
    dialog,
  };
}
