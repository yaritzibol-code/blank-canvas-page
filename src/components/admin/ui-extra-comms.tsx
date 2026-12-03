/**
 * Piezas extra del panel admin para Comunicación y Configuración
 * (Notificaciones, Soporte, WhatsApp, Configuración interna).
 *
 * Complementan `ui.tsx` sin tocarlo: pasos numerados del compositor, opciones
 * grandes tipo radio, contador de caracteres, días de la semana y la barra
 * flotante de "cambios sin guardar". Estilos en `admin-comms.css` (`adm-cm-`).
 */
import { useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import "./admin-comms.css";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { Button, cx, toneAttrs } from "@/components/admin/ui";
import type { AdminTone } from "@/lib/admin/admin-presentation";
import { diasTexto } from "@/components/admin/comms-format";

/* ───────────── Pasos del compositor ───────────── */

export function ComposerSteps({ children }: { children: ReactNode }) {
  return (
    <ol className="adm-cm-steps" style={{ margin: 0, padding: 0, listStyle: "none" }}>
      {children}
    </ol>
  );
}

export function ComposerStep({
  n,
  title,
  aside,
  done,
  children,
  id,
}: {
  n: number;
  title: ReactNode;
  /** Texto a la derecha del título (estado del paso). */
  aside?: ReactNode;
  done?: boolean;
  children: ReactNode;
  id?: string;
}) {
  return (
    <li
      className={cx("adm-cm-step", done && "is-done")}
      aria-labelledby={id ? `${id}-t` : undefined}
    >
      <span className="adm-cm-step-num" aria-hidden="true">
        {done ? <Icon n="check" size={13} sw={2.4} /> : n}
      </span>
      <div className="adm-cm-step-body">
        <div className="adm-cm-step-head">
          <h3 className="adm-cm-step-title" id={id ? `${id}-t` : undefined}>
            <span className="adm-sr-only">Paso {n}: </span>
            {title}
          </h3>
          {aside && <span className="adm-cm-step-aside">{aside}</span>}
        </div>
        {children}
      </div>
    </li>
  );
}

/* ───────────── Opciones grandes (radiogroup) ───────────── */

export interface BigOption<T extends string> {
  value: T;
  title: ReactNode;
  sub?: ReactNode;
  icon?: FPIconName;
  /** Punto de color en vez de icono. */
  dot?: boolean;
  tone?: AdminTone;
  color?: string;
  count?: ReactNode;
}

/** Radio en tarjetas grandes con flechas (audiencia, tipo de mensaje). */
export function BigOptions<T extends string>({
  options,
  value,
  onChange,
  label,
  variant = "options",
}: {
  options: BigOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  variant?: "options" | "kinds";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: ReactKeyboardEvent, i: number) => {
    const d =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={variant === "kinds" ? "adm-cm-kinds" : "adm-cm-options"}
    >
      {options.map((o, i) => {
        const on = o.value === value;
        const t = o.color ? toneAttrs(null, o.color) : toneAttrs(o.tone ?? "gold");
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className={cx("adm-cm-option", t.className)}
            style={t.style}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {o.dot ? (
              <span className="adm-cm-kind-dot" aria-hidden="true" />
            ) : (
              o.icon && (
                <span className="adm-cm-option-icon" aria-hidden="true">
                  <Icon n={o.icon} size={17} />
                </span>
              )
            )}
            <span className="adm-cm-option-text">
              <span className="adm-cm-option-title">{o.title}</span>
              {o.sub && <span className="adm-cm-option-sub">{o.sub}</span>}
            </span>
            {o.count !== undefined && <span className="adm-cm-option-count">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── Contador de caracteres ───────────── */

export function CharCount({ value, max, id }: { value: string; max: number; id?: string }) {
  const near = value.length >= max * 0.9;
  return (
    <span
      id={id}
      className={cx("adm-cm-count", near && "is-near")}
      aria-live={near ? "polite" : undefined}
    >
      {value.length.toLocaleString("es-MX")}/{max.toLocaleString("es-MX")}
    </span>
  );
}

/* ───────────── Días de la semana ───────────── */

const DIAS = ["L", "M", "X", "J", "V", "S", "D"];
export function DayDots({ dias }: { dias: boolean[] }) {
  return (
    <span className="adm-cm-days" role="img" aria-label={`Días: ${diasTexto(dias)}`}>
      {DIAS.map((d, i) => (
        <span key={i} className={cx("adm-cm-day", dias[i] && "is-on")} aria-hidden="true">
          {d}
        </span>
      ))}
    </span>
  );
}

/* ───────────── Cambios sin guardar ───────────── */

export function ChangedMark({ label = "Modificado" }: { label?: string }) {
  return <span className="adm-cm-changed">{label}</span>;
}

/** Barra fija al pie con "N cambios sin guardar · Descartar · Guardar". */
export function SaveBar({
  count,
  errors,
  onDiscard,
  onSave,
  saving,
}: {
  count: number;
  errors: number;
  onDiscard: () => void;
  onSave: () => void;
  saving?: boolean;
}) {
  if (count === 0) return null;
  return (
    <div
      className={cx("adm-cm-savebar", errors > 0 && "has-errors")}
      role="region"
      aria-label="Cambios sin guardar"
    >
      <div className="adm-cm-savebar-text" aria-live="polite">
        <Icon
          n={errors > 0 ? "alert" : "edit"}
          size={17}
          color={errors > 0 ? "#f0826e" : "#e3c98a"}
        />
        <span>
          {count === 1 ? "1 cambio sin guardar" : `${count} cambios sin guardar`}
          <small>
            {errors > 0
              ? `Corrige ${errors === 1 ? "1 campo" : `${errors} campos`} marcado${errors === 1 ? "" : "s"} en rojo para guardar.`
              : "Se aplican al guardar. Descartar vuelve a lo último guardado."}
          </small>
        </span>
      </div>
      <div className="adm-btn-row">
        <Button variant="ghost" onClick={onDiscard} disabled={saving}>
          Descartar
        </Button>
        <Button
          variant="primary"
          icon="check"
          onClick={onSave}
          loading={saving}
          disabled={errors > 0}
        >
          Guardar cambios
        </Button>
      </div>
    </div>
  );
}
