/**
 * Design system del panel admin de FlightPath (componentes `adm-`).
 *
 * Todas las piezas se pintan con las clases de `admin.css` (tokens de la
 * FlightDeck: azul marino, vidrio, dorado, Instrument Serif y JetBrains Mono).
 * Guía de uso con props y un esqueleto de página: docs/admin-design-system.md
 *
 * Las exportaciones marcadas como "heredadas" (`tableStyle`, `StatCard`,
 * `Field`…) siguen funcionando para las páginas que aún no se rediseñan; las
 * nuevas páginas deben usar los componentes.
 */
import { Link } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { SparkChart } from "./SparkChart";
import {
  initialsOf,
  TONE_HEX,
  toneFromColor,
  type AdminTone,
} from "@/lib/admin/admin-presentation";

export type { AdminTone } from "@/lib/admin/admin-presentation";

/* ═════════════════════════ Utilidades ═════════════════════════ */

/** Une clases ignorando falsy. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Clase + estilo de tono. Con `tone` usa la paleta semántica; con un `color`
 * heredado lo traduce a la paleta si lo conoce, o lo usa tal cual.
 */
export function toneAttrs(
  tone?: AdminTone | null,
  color?: string | null,
): { className?: string; style?: CSSProperties } {
  const t = tone ?? toneFromColor(color);
  if (t) return { className: `adm-tone-${t}` };
  if (color) return { style: { ["--tone" as string]: color } as CSSProperties };
  return {};
}

/** Elemento raíz del panel (para portales) o `body`. */
function portalHost(): Element | null {
  if (typeof document === "undefined") return null;
  return document.querySelector(".adm-root") ?? document.body;
}

/**
 * Renderiza encima de todo, dentro de `.adm-root` (conserva los tokens) pero
 * fuera de cualquier contenedor que pudiera recortar un `position: fixed`.
 */
export function AdminPortal({ children }: { children: ReactNode }) {
  const host = portalHost();
  return host ? createPortal(children, host) : null;
}

/** Preferencia por visitante en localStorage (tolerante a almacenamiento bloqueado). */
export function useLocalPref<T extends string | boolean>(
  key: string,
  initial: T,
): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {
      /* sin almacenamiento: se queda el valor inicial */
    }
  }, [key]);
  const set = (v: T) => {
    setValue(v);
    try {
      window.localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* ignorado */
    }
  };
  return [value, set];
}

/** "/" enfoca `ref` desde cualquier parte de la página (salvo si ya se escribe en un campo). */
export function useSlashFocus(ref: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      if (document.querySelector("[data-adm-dialog]")) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ref, enabled]);
}

/* ───────── Diálogos: Escape, trampa de foco, bloqueo de scroll, pila ───────── */

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const dialogStack: number[] = [];
let dialogSeq = 0;

/**
 * Comportamiento accesible de cualquier capa modal: foco inicial (el elemento
 * con `data-autofocus`, el primero enfocable o el panel), Tab/Shift+Tab
 * atrapados, Escape cierra SOLO la capa superior, scroll de la página
 * bloqueado y foco devuelto al cerrar.
 */
export function useDialogBehavior(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const id = ++dialogSeq;
    dialogStack.push(id);
    const prev = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = ref.current;
    const items = () =>
      node
        ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
            (el) => el.getClientRects().length > 0,
          )
        : [];
    const raf = requestAnimationFrame(() => {
      if (!node || node.contains(document.activeElement)) return;
      const auto = node.querySelector<HTMLElement>("[data-autofocus]");
      (auto ?? items()[0] ?? node).focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== id) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !node) return;
      const list = items();
      if (list.length === 0) {
        e.preventDefault();
        node.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !node.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !node.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      const i = dialogStack.indexOf(id);
      if (i >= 0) dialogStack.splice(i, 1);
      if (dialogStack.length === 0) document.body.style.overflow = prevOverflow;
      if (prev && document.contains(prev)) prev.focus?.();
    };
  }, [open, ref]);
}

/* ═════════════════════════ Tipografía y piezas mínimas ═════════════════════════ */

export function Eyebrow({
  children,
  quiet,
  as: Tag = "span",
  className,
}: {
  children: ReactNode;
  quiet?: boolean;
  as?: "span" | "p" | "div" | "h2" | "h3";
  className?: string;
}) {
  return <Tag className={cx("adm-eyebrow", quiet && "is-quiet", className)}>{children}</Tag>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="adm-kbd">{children}</kbd>;
}

/** Número legible: mono, cifras tabulares y separador de miles es-MX. */
export function Num({
  value,
  suffix,
  className,
}: {
  value: number | string | null | undefined;
  suffix?: string;
  className?: string;
}) {
  const text =
    typeof value === "number"
      ? Number.isFinite(value)
        ? value.toLocaleString("es-MX")
        : "—"
      : (value ?? "—");
  return (
    <span className={cx("adm-num", className)}>
      {text}
      {suffix && value !== null && value !== undefined && value !== "—" ? suffix : ""}
    </span>
  );
}

/* ═════════════════════════ Encabezado de página y secciones ═════════════════════════ */

export function PageHeader({
  eyebrow,
  title,
  description,
  help,
  helpLabel,
  actions,
  back,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Subtítulo visible: una línea corta. Lo largo va en `help`. */
  description?: ReactNode;
  /** Explicación de la pantalla, detrás de un "?" junto al título. */
  help?: ReactNode;
  /** Nombre accesible del "?" (por defecto, el título si es texto). */
  helpLabel?: string;
  actions?: ReactNode;
  back?: { label: string; to: string };
}) {
  return (
    <header className="adm-page-header">
      <div className="adm-page-header-main">
        {back && (
          <Link to={back.to as "/admin"} className="adm-page-back">
            <Icon n="chevL" size={14} /> {back.label}
          </Link>
        )}
        {eyebrow && <Eyebrow as="p">{eyebrow}</Eyebrow>}
        <div className="adm-page-title-row">
          <h1 className="adm-page-title">{title}</h1>
          {help && (
            <HelpTip
              label={`Qué es ${helpLabel ?? (typeof title === "string" ? title : "esta pantalla")}`}
            >
              {help}
            </HelpTip>
          )}
        </div>
        {description && <p className="adm-page-desc">{description}</p>}
      </div>
      {actions && <div className="adm-page-actions">{actions}</div>}
    </header>
  );
}

export function Section({
  eyebrow,
  title,
  description,
  help,
  actions,
  children,
  id,
  className,
}: {
  eyebrow?: ReactNode;
  title?: ReactNode;
  /** Subtítulo visible: una línea corta. Lo largo va en `help`. */
  description?: ReactNode;
  /** Explicación de la sección, detrás de un "?" junto al título. */
  help?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  const auto = useId();
  const headingId = id ? `${id}-title` : `${auto}-title`;
  return (
    <section
      id={id}
      className={className}
      aria-labelledby={title ? headingId : undefined}
      style={{ minWidth: 0 }}
    >
      {(title || eyebrow || actions) && (
        <div className="adm-section-head">
          <div style={{ minWidth: 0 }}>
            {eyebrow && <Eyebrow as="p">{eyebrow}</Eyebrow>}
            {title && (
              <h2 id={headingId} className="adm-section-title">
                {title}
                {help && (
                  <HelpTip
                    size="sm"
                    label={`Qué es ${typeof title === "string" ? title : "esta sección"}`}
                  >
                    {help}
                  </HelpTip>
                )}
              </h2>
            )}
            {description && <p className="adm-section-desc">{description}</p>}
          </div>
          {actions && <div className="adm-panel-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export type PanelTone = "default" | "highlight" | "warning" | "danger" | "flat";

export function Panel({
  title,
  subtitle,
  help,
  eyebrow,
  icon,
  iconTone,
  actions,
  tone = "default",
  body = "default",
  footer,
  children,
  id,
  className,
  style,
  as: Tag = "section",
}: {
  title?: ReactNode;
  /** Subtítulo visible: una línea corta. Lo largo va en `help`. */
  subtitle?: ReactNode;
  /** Explicación del panel, detrás de un "?" junto al título. */
  help?: ReactNode;
  eyebrow?: ReactNode;
  icon?: FPIconName;
  iconTone?: AdminTone;
  actions?: ReactNode;
  tone?: PanelTone;
  /** "flush": sin padding lateral (listas/tablas a sangre); "none": sin envoltorio. */
  body?: "default" | "flush" | "tight" | "none";
  footer?: ReactNode;
  children?: ReactNode;
  id?: string;
  className?: string;
  style?: CSSProperties;
  as?: "section" | "div" | "article" | "aside" | "header";
}) {
  const auto = useId();
  const headingId = `${id ?? auto}-title`;
  const hasHead = title || eyebrow || actions || icon;
  return (
    <Tag
      id={id}
      className={cx("adm-panel", tone !== "default" && `is-${tone}`, className)}
      aria-labelledby={title ? headingId : undefined}
      style={style}
    >
      {hasHead && (
        <div className="adm-panel-head">
          <div className="adm-panel-head-main">
            {icon && (
              <span className={cx("adm-panel-icon", iconTone && `adm-tone-${iconTone}`)}>
                <Icon n={icon} size={16} />
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              {eyebrow && <Eyebrow as="p">{eyebrow}</Eyebrow>}
              {title && (
                <h2 id={headingId} className="adm-panel-title">
                  {title}
                  {help && (
                    <HelpTip
                      size="sm"
                      label={`Qué es ${typeof title === "string" ? title : "este panel"}`}
                    >
                      {help}
                    </HelpTip>
                  )}
                </h2>
              )}
              {subtitle && <p className="adm-panel-sub">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="adm-panel-actions">{actions}</div>}
        </div>
      )}
      {body === "none" ? (
        children
      ) : (
        <div
          className={cx(
            "adm-panel-body",
            body === "flush" && "is-flush",
            body === "tight" && "is-tight",
          )}
        >
          {children}
        </div>
      )}
      {footer && <div className="adm-panel-foot">{footer}</div>}
    </Tag>
  );
}

/* ═════════════════════════ KPI ═════════════════════════ */

export interface KpiTrend {
  /** Cambio absoluto o porcentual ya calculado (positivo = sube). */
  value: number;
  /** Texto corto tras el número: "esta semana", "vs. ayer"… */
  label?: string;
  /** Qué dirección es buena (por defecto "up"). */
  good?: "up" | "down" | "none";
  /** Sufijo del valor ("%", " pts"). */
  suffix?: string;
}

export function TrendBadge({ trend }: { trend: KpiTrend }) {
  const dir = trend.value > 0 ? "up" : trend.value < 0 ? "down" : "flat";
  const tone: AdminTone =
    dir === "flat" || trend.good === "none"
      ? "neutral"
      : dir === (trend.good ?? "up")
        ? "success"
        : "danger";
  const sign = trend.value > 0 ? "+" : trend.value < 0 ? "−" : "±";
  return (
    <span className={cx("adm-trend", `adm-tone-${tone}`)}>
      {dir !== "flat" && <Icon n={dir === "up" ? "arrowUp" : "arrowDown"} size={11} sw={2.2} />}
      {sign}
      {Math.abs(trend.value).toLocaleString("es-MX")}
      {trend.suffix ?? ""}
      {trend.label && <span style={{ opacity: 0.75, fontWeight: 500 }}>&nbsp;{trend.label}</span>}
    </span>
  );
}

export function KpiTile({
  label,
  value,
  unit,
  icon,
  tone = "gold",
  color,
  hint,
  trend,
  spark,
  sparkLabel,
  estimate,
  onClick,
  active,
  to,
  search,
  compact,
  title,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  icon?: FPIconName;
  tone?: AdminTone;
  /** Color heredado (se traduce a la paleta si se conoce). Tiene prioridad sobre `tone`. */
  color?: string;
  hint?: ReactNode;
  trend?: KpiTrend;
  /** Serie para la mini-gráfica (reutiliza SparkChart en modo compacto). */
  spark?: number[];
  sparkLabel?: string;
  estimate?: boolean;
  /** Hace el KPI un botón (p. ej. filtro). Usa `active` para el estado. */
  onClick?: () => void;
  active?: boolean;
  /** Hace el KPI un enlace. */
  to?: string;
  search?: Record<string, unknown>;
  compact?: boolean;
  title?: string;
}) {
  const t = color ? toneAttrs(null, color) : toneAttrs(tone);
  const colorTone = color ? toneFromColor(color) : null;
  const sparkHex = color ? (colorTone ? TONE_HEX[colorTone] : color) : TONE_HEX[tone];
  const className = cx(
    "adm-kpi",
    compact && "is-compact",
    t.className,
    active && !onClick && "is-active",
  );
  const body = (
    <>
      <span className="adm-kpi-head">
        {icon && (
          <span className="adm-kpi-icon" aria-hidden="true">
            <Icon n={icon} size={14} />
          </span>
        )}
        <span className="adm-kpi-label">{label}</span>
      </span>
      <span className="adm-kpi-value-row">
        <span className="adm-kpi-value">{value}</span>
        {unit && <span className="adm-kpi-unit">{unit}</span>}
        {estimate && <span className="adm-estimate">estimado</span>}
        {trend && <TrendBadge trend={trend} />}
      </span>
      {hint && <span className="adm-kpi-hint">{hint}</span>}
      {spark && spark.length > 1 && (
        <span className="adm-kpi-spark">
          <SparkChart
            compact
            height={38}
            points={spark.map((v, i) => ({ label: String(i), value: v }))}
            color={sparkHex}
            fill={`${sparkHex}24`}
            ariaLabel={sparkLabel}
          />
        </span>
      )}
    </>
  );
  if (onClick)
    return (
      <button
        type="button"
        className={className}
        style={t.style}
        onClick={onClick}
        aria-pressed={active}
        title={title}
      >
        {body}
      </button>
    );
  if (to)
    return (
      <Link
        to={to as "/admin"}
        search={search as never}
        className={className}
        style={t.style}
        title={title}
      >
        {body}
      </Link>
    );
  return (
    <div className={className} style={t.style} title={title}>
      {body}
    </div>
  );
}

export function KpiGrid({ children, compact }: { children: ReactNode; compact?: boolean }) {
  return <div className={cx("adm-kpi-grid", compact && "is-compact")}>{children}</div>;
}

/* ═════════════════════════ Pills / badges ═════════════════════════ */

export function Pill({
  children,
  tone = "neutral",
  color,
  dot,
  icon,
  size,
  mono,
  title,
}: {
  children: ReactNode;
  tone?: AdminTone;
  /** Color heredado: se traduce a la paleta semántica si se conoce. */
  color?: string;
  dot?: boolean;
  icon?: FPIconName;
  size?: "sm";
  mono?: boolean;
  title?: string;
}) {
  const t = color ? toneAttrs(null, color) : toneAttrs(tone);
  return (
    <span
      className={cx("adm-pill", size === "sm" && "is-sm", mono && "is-mono", t.className)}
      style={t.style}
      title={title}
    >
      {dot && <i className="adm-pill-dot" aria-hidden="true" />}
      {icon && <Icon n={icon} size={12} />}
      <span>{children}</span>
    </span>
  );
}

export function Dot({ tone = "neutral", color }: { tone?: AdminTone; color?: string }) {
  const t = color ? toneAttrs(null, color) : toneAttrs(tone);
  return <i className={cx("adm-dot", t.className)} style={t.style} aria-hidden="true" />;
}

/* ═════════════════════════ Botones ═════════════════════════ */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";

/** Clase de botón para aplicar a un `<Link>` o `<a>`. */
export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: "sm" | "md" | "lg" = "md",
  extra?: string,
): string {
  return cx("adm-btn", `adm-btn-${variant}`, size !== "md" && `is-${size}`, extra);
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  iconRight,
  loading,
  block,
  solid,
  className,
  children,
  type = "button",
  disabled,
  ...rest
}: ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  icon?: FPIconName;
  iconRight?: FPIconName;
  loading?: boolean;
  block?: boolean;
  /** Para `danger`: relleno sólido (confirmaciones destructivas). */
  solid?: boolean;
}) {
  return (
    <button
      type={type}
      className={buttonClass(
        variant,
        size,
        cx(block && "is-block", solid && "is-solid", className),
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span className="adm-spinner" aria-hidden="true" />
      ) : (
        icon && <Icon n={icon} size={size === "sm" ? 14 : 16} />
      )}
      {children}
      {iconRight && <Icon n={iconRight} size={size === "sm" ? 13 : 15} />}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  size = "md",
  ghost,
  className,
  type = "button",
  ...rest
}: Omit<ComponentPropsWithRef<"button">, "children"> & {
  icon: FPIconName;
  /** Obligatorio: nombre accesible (y tooltip). */
  label: string;
  size?: "sm" | "md";
  ghost?: boolean;
}) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx("adm-icon-btn", size === "sm" && "is-sm", ghost && "is-ghost", className)}
      {...rest}
    >
      <Icon n={icon} size={size === "sm" ? 15 : 17} />
    </button>
  );
}

/* ═════════════════════════ Formularios ═════════════════════════ */

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: ReactNode;
  /** id del control. Sin él, el campo se envuelve en <label> (asociación implícita). */
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const labelText = (
    <span className="adm-label">
      {label}
      {required && (
        <span className="adm-req" aria-hidden="true">
          *
        </span>
      )}
    </span>
  );
  const extra = (
    <>
      {hint && !error && <span className="adm-hint">{hint}</span>}
      {error && (
        <span className="adm-error-text" role="alert">
          {error}
        </span>
      )}
    </>
  );
  if (!htmlFor)
    return (
      <label className={cx("adm-field", className)}>
        {labelText}
        {children}
        {extra}
      </label>
    );
  return (
    <div className={cx("adm-field", className)}>
      <label htmlFor={htmlFor} className="adm-label">
        {label}
        {required && (
          <span className="adm-req" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {extra}
    </div>
  );
}

export function TextInput({
  icon,
  invalid,
  className,
  end,
  ...rest
}: ComponentPropsWithRef<"input"> & { icon?: FPIconName; invalid?: boolean; end?: ReactNode }) {
  const input = (
    <input className={cx("adm-input", className)} aria-invalid={invalid || undefined} {...rest} />
  );
  if (!icon && !end) return input;
  return (
    <span className={cx("adm-input-wrap", end ? "has-end" : null)}>
      {icon && (
        <span className="adm-input-icon" aria-hidden="true">
          <Icon n={icon} size={15} />
        </span>
      )}
      {input}
      {end && <span className="adm-input-end">{end}</span>}
    </span>
  );
}

export function TextArea({
  invalid,
  className,
  ...rest
}: ComponentPropsWithRef<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      className={cx("adm-textarea", className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}

export function SelectInput({ className, children, ...rest }: ComponentPropsWithRef<"select">) {
  return (
    <select className={cx("adm-select", className)} {...rest}>
      {children}
    </select>
  );
}

/** Interruptor accesible (role="switch"). */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="adm-toggle"
      onClick={() => onChange(!checked)}
    >
      <span className="adm-toggle-track" aria-hidden="true" />
      <span className="adm-toggle-text">
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
    </button>
  );
}

/* ═════════════════════════ Toolbar / filtros ═════════════════════════ */

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("adm-toolbar", className)}>{children}</div>;
}

/**
 * Búsqueda con atajo "/" (enfoca desde cualquier parte), Escape para limpiar
 * y botón de borrar. `onEnter` permite abrir el único resultado, etc.
 */
export function SearchInput({
  value,
  onChange,
  placeholder = "Buscar…",
  label = "Buscar",
  shortcut = true,
  onEnter,
  inputRef,
  autoFocus,
  id,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
  shortcut?: boolean;
  onEnter?: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  id?: string;
  className?: string;
}) {
  const own = useRef<HTMLInputElement | null>(null);
  const ref = inputRef ?? own;
  useSlashFocus(ref, shortcut);
  return (
    <span className={cx("adm-input-wrap has-end", className)}>
      <span className="adm-input-icon" aria-hidden="true">
        <Icon n="search" size={15} />
      </span>
      <input
        ref={ref}
        id={id}
        type="search"
        className="adm-input"
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={label}
        aria-keyshortcuts={shortcut ? "/" : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
          if (e.key === "Enter") onEnter?.();
        }}
      />
      <span className="adm-input-end">
        {value ? (
          <IconButton
            icon="close"
            size="sm"
            ghost
            label="Borrar búsqueda"
            onClick={() => {
              onChange("");
              ref.current?.focus();
            }}
          />
        ) : (
          shortcut && <Kbd>/</Kbd>
        )}
      </span>
    </span>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number | null;
  icon?: FPIconName;
}

/** Control segmentado (radiogroup con flechas, Inicio y Fin). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: ReactKeyboardEvent, i: number) => {
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % options.length;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      next = (i - 1 + options.length) % options.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx("adm-seg", className)}>
      {options.map((o, i) => {
        const on = o.value === value;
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
            className="adm-seg-btn"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {o.icon && <Icon n={o.icon} size={13} />}
            {o.label}
            {o.count !== undefined && o.count !== null && (
              <span className="adm-seg-count">{o.count.toLocaleString("es-MX")}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Chip de filtro conmutable (aria-pressed). Con `onRemove` muestra una ×. */
export function FilterChip({
  pressed,
  onClick,
  children,
  count,
  tone,
  icon,
  onRemove,
}: {
  pressed?: boolean;
  onClick?: () => void;
  children: ReactNode;
  count?: number | null;
  tone?: AdminTone;
  icon?: FPIconName;
  /** Chip de filtro activo: el clic lo quita. */
  onRemove?: () => void;
}) {
  return (
    <button
      type="button"
      className={cx("adm-chip", tone && `adm-tone-${tone}`)}
      aria-pressed={onRemove ? true : !!pressed}
      onClick={onRemove ?? onClick}
      aria-label={
        onRemove && typeof children === "string" ? `Quitar filtro: ${children}` : undefined
      }
    >
      {icon && <Icon n={icon} size={13} />}
      {children}
      {count !== undefined && count !== null && (
        <span className="adm-chip-count">{count.toLocaleString("es-MX")}</span>
      )}
      {onRemove && (
        <span className="adm-chip-x" aria-hidden="true">
          <Icon n="close" size={12} />
        </span>
      )}
    </button>
  );
}

/** Orden: select de campo + botón de dirección. */
export function SortControl<K extends string>({
  options,
  value,
  dir,
  onChange,
  label = "Ordenar por",
}: {
  options: Record<K, string>;
  value: K;
  dir: "asc" | "desc";
  onChange: (value: K, dir: "asc" | "desc" | undefined) => void;
  label?: string;
}) {
  return (
    <span style={{ display: "inline-flex", gap: 6, minWidth: 0 }}>
      <SelectInput
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value as K, undefined)}
        style={{ minWidth: 0 }}
      >
        {(Object.keys(options) as K[]).map((k) => (
          <option key={k} value={k}>
            Orden: {options[k]}
          </option>
        ))}
      </SelectInput>
      <IconButton
        icon={dir === "asc" ? "arrowUp" : "arrowDown"}
        label={
          dir === "asc"
            ? "Orden ascendente; cambiar a descendente"
            : "Orden descendente; cambiar a ascendente"
        }
        onClick={() => onChange(value, dir === "asc" ? "desc" : "asc")}
        style={{ height: 38, width: 38 }}
      />
    </span>
  );
}

/* ═════════════════════════ Tabla de datos ═════════════════════════ */

export interface SortState {
  key: string;
  dir: "asc" | "desc";
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  /** Muestra el encabezado como botón de orden (llama a `onSort(key)`). */
  sortable?: boolean;
  align?: "left" | "right" | "center";
  /** Cifras mono tabulares. */
  numeric?: boolean;
  width?: number | string;
  /** Permite saltos de línea en la celda. */
  wrap?: boolean;
  /** Oculta visualmente el encabezado (se sigue leyendo). */
  srHeader?: boolean;
  /** Los clics dentro de la celda no activan la fila (botones/enlaces). */
  stopRowClick?: boolean;
  /**
   * Dato secundario: no ocupa columna; se ve al expandir la fila (botón ▸ en
   * la primera celda). Así la tabla muestra ≤6 columnas sin perder datos.
   */
  detail?: boolean;
}

/**
 * Tabla única del panel: encabezado fijo, orden por teclado (los
 * encabezados son botones y llevan aria-sort), fila clicable/seleccionada,
 * modo denso, scroll horizontal DENTRO del contenedor y tarjetas en móvil
 * (`renderCard`), con estados de carga, error y vacío integrados. Las
 * columnas `detail` se muestran en un expansor bajo la fila (y, si hay
 * tarjetas, en un "Más datos" plegable dentro de cada tarjeta).
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  sort,
  onSort,
  onRowClick,
  rowLabel,
  selectedKey,
  dense,
  loading,
  error,
  empty,
  renderCard,
  cardDetails = true,
  minWidth = 720,
  caption,
  maxHeight,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  sort?: SortState | null;
  onSort?: (key: string) => void;
  onRowClick?: (row: T) => void;
  /** Nombre accesible de la fila clicable ("Abrir a María…"). */
  rowLabel?: (row: T) => string;
  selectedKey?: string | null;
  dense?: boolean;
  loading?: boolean;
  error?: ReactNode;
  empty?: { title: string; text?: ReactNode; icon?: FPIconName; action?: ReactNode };
  /** Tarjeta para ≤760 px. Sin ella, la tabla hace scroll dentro de su caja. */
  renderCard?: (row: T) => ReactNode;
  /** Añade "Más datos" (columnas `detail`) a cada tarjeta; `false` si la tarjeta ya los pinta. */
  cardDetails?: boolean;
  minWidth?: number;
  caption?: string;
  /** Alto máximo con scroll vertical y encabezado fijo (p. ej. "60vh"). */
  maxHeight?: string;
}) {
  const showEmpty = !loading && !error && rows.length === 0;
  const detailCols = columns.filter((c) => c.detail);
  const mainCols = detailCols.length ? columns.filter((c) => !c.detail) : columns;
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const detailBaseId = useId();
  const toggleRow = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const detailList = (r: T, i: number) => (
    <dl className="adm-row-detail-list">
      {detailCols.map((c) => (
        <div key={c.key} className="adm-row-detail-item">
          <dt>{c.header}</dt>
          <dd className={cx(c.numeric && "is-num")}>{c.cell(r, i)}</dd>
        </div>
      ))}
    </dl>
  );
  const state = loading ? (
    <SkeletonRows rows={5} />
  ) : error ? (
    <Notice tone="error">{error}</Notice>
  ) : showEmpty ? (
    <EmptyState
      icon={empty?.icon ?? "search"}
      title={empty?.title ?? "Sin resultados"}
      text={empty?.text}
      action={empty?.action}
    />
  ) : null;

  return (
    <div className={cx("adm-table-wrap", renderCard && "has-cards")}>
      <div
        className={cx("adm-table-scroll", maxHeight && "is-sticky")}
        style={
          maxHeight ? ({ ["--adm-table-max-h" as string]: maxHeight } as CSSProperties) : undefined
        }
      >
        <table className={cx("adm-table", dense && "is-dense")} style={{ minWidth }}>
          {caption && <caption className="adm-sr-only">{caption}</caption>}
          <thead>
            <tr>
              {mainCols.map((c) => {
                const sorted = sort && sort.key === c.key ? sort.dir : null;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    className={cx(
                      c.align === "right" && "is-right",
                      c.align === "center" && "is-center",
                    )}
                    style={c.width ? { width: c.width } : undefined}
                    aria-sort={
                      c.sortable || sorted
                        ? sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : "none"
                        : undefined
                    }
                  >
                    {c.sortable && onSort ? (
                      <button type="button" className="adm-th-sort" onClick={() => onSort(c.key)}>
                        {c.header}
                        <span className="adm-th-arrow" aria-hidden="true">
                          <Icon n={sorted === "asc" ? "arrowUp" : "arrowDown"} size={11} sw={2} />
                        </span>
                      </button>
                    ) : c.srHeader ? (
                      <span className="adm-sr-only">{c.header}</span>
                    ) : sorted ? (
                      // Orden fijo (no conmutable): se indica igual.
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          color: "var(--adm-gold-2)",
                        }}
                      >
                        {c.header}
                        <Icon n={sorted === "asc" ? "arrowUp" : "arrowDown"} size={11} sw={2} />
                      </span>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {state ? (
              <tr>
                <td
                  colSpan={mainCols.length}
                  className="adm-table-state"
                  style={{ whiteSpace: "normal" }}
                >
                  {state}
                </td>
              </tr>
            ) : (
              rows.map((r, i) => {
                const key = rowKey(r);
                const click = onRowClick ? () => onRowClick(r) : undefined;
                const isOpen = detailCols.length > 0 && expanded.has(key);
                const detailId = `${detailBaseId}-${i}`;
                return (
                  <Fragment key={key}>
                    <tr
                      data-expanded={isOpen ? "true" : undefined}
                      className={cx(click && "is-clickable")}
                      data-selected={selectedKey === key ? "true" : undefined}
                      tabIndex={click ? 0 : undefined}
                      aria-label={click && rowLabel ? rowLabel(r) : undefined}
                      onClick={click}
                      onKeyDown={
                        click
                          ? (e) => {
                              if (e.target !== e.currentTarget) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                click();
                              }
                            }
                          : undefined
                      }
                    >
                      {mainCols.map((c, ci) => (
                        <td
                          key={c.key}
                          className={cx(
                            c.align === "right" && "is-right",
                            c.align === "center" && "is-center",
                            c.numeric && "is-num",
                            c.wrap && "is-wrap",
                          )}
                          onClick={c.stopRowClick ? (e) => e.stopPropagation() : undefined}
                        >
                          {ci === 0 && detailCols.length > 0 ? (
                            <span className="adm-row-exp-cell">
                              <button
                                type="button"
                                className="adm-row-exp"
                                aria-expanded={isOpen}
                                aria-controls={detailId}
                                aria-label={isOpen ? "Ocultar más datos" : "Ver más datos"}
                                title={isOpen ? "Ocultar más datos" : "Ver más datos"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleRow(key);
                                }}
                              >
                                <Icon n="chevR" size={13} sw={2} />
                              </button>
                              <span className="adm-row-exp-main">{c.cell(r, i)}</span>
                            </span>
                          ) : (
                            c.cell(r, i)
                          )}
                        </td>
                      ))}
                    </tr>
                    {detailCols.length > 0 && (
                      <tr id={detailId} className="adm-row-detail" hidden={!isOpen}>
                        <td colSpan={mainCols.length}>{isOpen && detailList(r, i)}</td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {renderCard && (
        <div className="adm-cards">
          {state ? (
            <div className="adm-panel">{state}</div>
          ) : (
            rows.map((r, i) => {
              const key = rowKey(r);
              const click = onRowClick ? () => onRowClick(r) : undefined;
              const more =
                cardDetails && detailCols.length > 0 ? (
                  <details
                    className="adm-card-more"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <summary>Más datos</summary>
                    {detailList(r, i)}
                  </details>
                ) : null;
              return click ? (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  className="adm-card-row is-clickable"
                  data-selected={selectedKey === key ? "true" : undefined}
                  aria-label={rowLabel ? rowLabel(r) : undefined}
                  onClick={click}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      click();
                    }
                  }}
                >
                  {renderCard(r)}
                  {more}
                </div>
              ) : (
                <div key={key} className="adm-card-row">
                  {renderCard(r)}
                  {more}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/** Siguiente estado de orden al pulsar un encabezado: misma columna invierte; nueva columna usa su dirección natural. */
export function nextSort(
  current: SortState | null | undefined,
  key: string,
  naturalDir: "asc" | "desc" = "asc",
): SortState {
  if (current && current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: naturalDir };
}

/* ═════════════════════════ Estados: vacío, carga, error, esqueletos ═════════════════════════ */

const NOTICE_TONE: Record<"info" | "warn" | "error" | "ok", { tone: AdminTone; icon: FPIconName }> =
  {
    info: { tone: "info", icon: "info" },
    warn: { tone: "warning", icon: "alert" },
    error: { tone: "danger", icon: "alert" },
    ok: { tone: "success", icon: "checkCircle" },
  };

export function Notice({
  tone = "info",
  title,
  children,
  action,
  style,
  className,
}: {
  tone?: "info" | "warn" | "error" | "ok";
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  style?: CSSProperties;
  className?: string;
}) {
  const t = NOTICE_TONE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("adm-notice", `adm-tone-${t.tone}`, className)}
      style={style}
    >
      <span className="adm-notice-icon" aria-hidden="true">
        <Icon n={t.icon} size={16} />
      </span>
      <div className="adm-notice-body">
        {title && <strong className="adm-notice-title">{title}</strong>}
        {children}
      </div>
      {action && <div className="adm-notice-action">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon = "search",
  title,
  text,
  action,
  compact,
}: {
  icon?: FPIconName;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx("adm-empty", compact && "is-compact")}>
      <span className="adm-empty-icon" aria-hidden="true">
        <Icon n={icon} size={20} />
      </span>
      <div className="adm-empty-title">{title}</div>
      {text && <div className="adm-empty-text">{text}</div>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "No se pudieron cargar los datos",
  detail,
  onRetry,
}: {
  title?: string;
  detail?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <Notice
      tone="error"
      title={title}
      action={
        onRetry && (
          <Button size="sm" icon="refresh" onClick={onRetry}>
            Reintentar
          </Button>
        )
      }
    >
      {detail}
    </Notice>
  );
}

export function LoadingLine({ text = "Cargando…" }: { text?: string }) {
  return (
    <div role="status" className="adm-loading">
      <span className="adm-spinner" aria-hidden="true" />
      {text}
    </div>
  );
}

export function Skeleton({
  width = "100%",
  height = 12,
  radius,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  style?: CSSProperties;
}) {
  return (
    <span
      className="adm-skeleton"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  const widths = ["62%", "48%", "71%", "55%", "66%", "44%"];
  return (
    <div role="status" aria-label="Cargando" style={{ display: "grid", gap: 14, padding: "8px 0" }}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Skeleton width={32} height={32} radius="50%" />
          <div style={{ flex: 1, display: "grid", gap: 7 }}>
            <Skeleton width={widths[i % widths.length]} height={11} />
            <Skeleton width="30%" height={9} />
          </div>
          <Skeleton width={64} height={20} radius={999} />
        </div>
      ))}
    </div>
  );
}

/* ═════════════════════════ Datos clave/valor ═════════════════════════ */

export interface DescItem {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  key?: string;
}

/** Lista descriptiva (<dl>): rejilla adaptable o filas etiqueta↔valor. */
export function DescriptionList({
  items,
  layout = "grid",
  min = 170,
}: {
  items: DescItem[];
  layout?: "grid" | "rows";
  /** Ancho mínimo de columna en la rejilla. */
  min?: number;
}) {
  return (
    <dl
      className={cx("adm-dl", layout === "rows" && "is-rows")}
      style={{ ["--adm-dl-min" as string]: `${min}px` } as CSSProperties}
    >
      {items.map((it, i) => (
        <div className="adm-dl-item" key={it.key ?? (typeof it.label === "string" ? it.label : i)}>
          <dt>{it.label}</dt>
          <dd>
            {it.value}
            {it.hint && <span className="adm-dl-hint">{it.hint}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ═════════════════════════ Línea de tiempo / actividad ═════════════════════════ */

export interface TimelineItem {
  id: string;
  title: ReactNode;
  icon?: FPIconName;
  tone?: AdminTone;
  meta?: ReactNode;
  body?: ReactNode;
  time?: ReactNode;
  /** Contenido a la derecha (p. ej. una calificación). */
  aside?: ReactNode;
}

export function Timeline({ items, empty }: { items: TimelineItem[]; empty?: ReactNode }) {
  if (items.length === 0)
    return (
      <>{empty ?? <EmptyState compact icon="clock" title="Sin actividad registrada todavía" />}</>
    );
  return (
    <ol className="adm-timeline">
      {items.map((it) => (
        <li
          key={it.id}
          className={cx("adm-tl-item", !it.icon && "is-dot", `adm-tone-${it.tone ?? "neutral"}`)}
        >
          {it.icon ? (
            <span className="adm-tl-icon" aria-hidden="true">
              <Icon n={it.icon} size={15} />
            </span>
          ) : (
            <span className="adm-tl-dot" aria-hidden="true" />
          )}
          <div className="adm-tl-main">
            <span className="adm-tl-title">{it.title}</span>
            {it.meta && <span className="adm-tl-meta">{it.meta}</span>}
            {it.body && <div className="adm-tl-body">{it.body}</div>}
          </div>
          {(it.aside || it.time) && (
            <div className="adm-tl-aside">
              {it.aside}
              {it.time && <span className="adm-tl-time">{it.time}</span>}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/* ═════════════════════════ Avatar y progreso ═════════════════════════ */

export function Avatar({
  name,
  size = 34,
  variant = "navy",
  ring,
}: {
  name: string | null | undefined;
  size?: number;
  variant?: "navy" | "gold";
  ring?: boolean;
}) {
  return (
    <span
      className={cx("adm-avatar", variant === "gold" && "is-gold", ring && "is-ring")}
      style={{ ["--size" as string]: `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

/** Barra de progreso 0–100 con valor mono. */
export function Meter({
  value,
  tone = "gold",
  label,
  showValue = true,
  width,
}: {
  value: number | null | undefined;
  tone?: AdminTone;
  /** Nombre accesible (p. ej. "Avance del curso"). */
  label?: string;
  showValue?: boolean;
  width?: number | string;
}) {
  const v =
    typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  return (
    <span className={cx("adm-meter", `adm-tone-${tone}`)} style={width ? { width } : undefined}>
      <span
        className="adm-meter-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v ?? undefined}
      >
        <span className="adm-meter-fill" style={{ width: `${v ?? 0}%` }} />
      </span>
      {showValue && (
        <span className="adm-meter-value">{v === null ? "—" : `${Math.round(v)}%`}</span>
      )}
    </span>
  );
}

/** Barra apilada (distribuciones); el texto alternativo describe los segmentos. */
export function StackBar({
  segments,
  label,
}: {
  segments: { value: number; tone?: AdminTone; color?: string; label: string }[];
  label: string;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const desc = segments.map((s) => `${s.label}: ${s.value}`).join(", ");
  return (
    <div className="adm-stackbar" role="img" aria-label={`${label}. ${desc}`}>
      {total > 0 &&
        segments
          .filter((s) => s.value > 0)
          .map((s) => {
            const t = s.color ? toneAttrs(null, s.color) : toneAttrs(s.tone ?? "neutral");
            return (
              <span
                key={s.label}
                className={t.className}
                style={{ ...t.style, flexGrow: s.value, flexBasis: 0 }}
                title={`${s.label}: ${s.value}`}
              />
            );
          })}
    </div>
  );
}

/* ═════════════════════════ Lista de opciones (radio en tarjetas) ═════════════════════════ */

export interface ChoiceOption<T extends string> {
  value: T;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
}

/** Radiogroup en tarjetas (flechas para moverse). Para elegir plan, motivo, etc. */
export function ChoiceList<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="radiogroup" aria-label={label} className="adm-choice-list">
      {options.map((o, i) => {
        const on = o.value === value;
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
            className="adm-choice"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const d =
                e.key === "ArrowDown" || e.key === "ArrowRight"
                  ? 1
                  : e.key === "ArrowUp" || e.key === "ArrowLeft"
                    ? -1
                    : 0;
              if (!d) return;
              e.preventDefault();
              const n = (i + d + options.length) % options.length;
              onChange(options[n].value);
              refs.current[n]?.focus();
            }}
          >
            <span className="adm-choice-head">
              <span className="adm-choice-radio" aria-hidden="true" />
              <span className="adm-choice-title">{o.title}</span>
              {o.meta && <span className="adm-choice-meta">{o.meta}</span>}
            </span>
            {o.description && (
              <span className="adm-choice-desc" style={{ display: "block" }}>
                {o.description}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Grupo de acciones con título y explicación (perfil, configuración…). */
export function ActionGroup({
  title,
  description,
  danger,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cx("adm-action-group", danger && "is-danger")}
      role="group"
      aria-label={typeof title === "string" ? title : undefined}
    >
      <Eyebrow>{title}</Eyebrow>
      {description && <p>{description}</p>}
      <div className="adm-btn-row">{children}</div>
    </div>
  );
}

/* ═════════════════════════ Pestañas ═════════════════════════ */

export interface TabDef<T extends string> {
  id: T;
  label: ReactNode;
  icon?: FPIconName;
  count?: number | null;
}

/** Pestañas WAI-ARIA con activación automática (flechas, Inicio, Fin). */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idBase,
}: {
  tabs: TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /** Prefijo de ids para enlazar pestañas y paneles (`TabPanel` usa el mismo). */
  idBase: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: ReactKeyboardEvent, i: number) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="adm-tabs">
      {tabs.map((t, i) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${t.id}`}
            aria-selected={on}
            aria-controls={`${idBase}-panel-${t.id}`}
            tabIndex={on ? 0 : -1}
            className="adm-tab"
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.icon && (
              <span className="adm-tab-icon" aria-hidden="true">
                <Icon n={t.icon} size={14} />
              </span>
            )}
            {t.label}
            {t.count !== undefined && t.count !== null && (
              <span className="adm-tab-count">{t.count.toLocaleString("es-MX")}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  id,
  idBase,
  active,
  children,
}: {
  id: string;
  idBase: string;
  active: boolean;
  children: ReactNode;
}) {
  if (!active) return null;
  return (
    <div
      role="tabpanel"
      id={`${idBase}-panel-${id}`}
      aria-labelledby={`${idBase}-tab-${id}`}
      tabIndex={0}
      className="adm-tabpanel"
    >
      {children}
    </div>
  );
}

/* ═════════════════════════ Diálogos ═════════════════════════ */

const DIALOG_W = { sm: 400, md: 480, lg: 640 } as const;

/**
 * Modal accesible: título serif, descripción, cuerpo y pie de acciones.
 * Escape/clic fuera cierran; foco atrapado y devuelto al cerrar.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  icon,
  tone = "gold",
  danger,
  size = "md",
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: FPIconName;
  tone?: AdminTone;
  danger?: boolean;
  size?: keyof typeof DIALOG_W;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
  useDialogBehavior(open, ref, onClose);
  if (!open) return null;
  return (
    <AdminPortal>
      <div
        className="adm-dialog-layer is-top"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${id}-t`}
          aria-describedby={description ? `${id}-d` : undefined}
          tabIndex={-1}
          data-adm-dialog=""
          className={cx("adm-dialog", danger && "is-danger")}
          style={{ ["--adm-dialog-w" as string]: `${DIALOG_W[size]}px` } as CSSProperties}
        >
          <div className="adm-dialog-head">
            {icon && (
              <span
                className={cx("adm-dialog-icon", `adm-tone-${danger ? "danger" : tone}`)}
                aria-hidden="true"
              >
                <Icon n={icon} size={18} />
              </span>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 id={`${id}-t`} className="adm-dialog-title">
                {title}
              </h2>
              {description && (
                <div id={`${id}-d`} className="adm-dialog-desc">
                  {description}
                </div>
              )}
            </div>
            <IconButton
              icon="close"
              label="Cerrar"
              size="sm"
              ghost
              className="adm-dialog-close"
              onClick={onClose}
            />
          </div>
          {children && <div className="adm-dialog-body">{children}</div>}
          {footer && <div className="adm-dialog-foot">{footer}</div>}
        </div>
      </div>
    </AdminPortal>
  );
}

/** Confirmación (alertdialog). El botón de confirmar recibe el foco. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = "Volver",
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
  useDialogBehavior(open, ref, onCancel);
  if (!open) return null;
  return (
    <AdminPortal>
      <div
        className="adm-dialog-layer is-top"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div
          ref={ref}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`${id}-t`}
          aria-describedby={`${id}-d`}
          tabIndex={-1}
          data-adm-dialog=""
          className={cx("adm-dialog", danger && "is-danger")}
          style={{ ["--adm-dialog-w" as string]: "440px" } as CSSProperties}
        >
          <div className="adm-dialog-head">
            <span
              className={cx("adm-dialog-icon", danger ? "adm-tone-danger" : "adm-tone-gold")}
              aria-hidden="true"
            >
              <Icon n={danger ? "alert" : "help"} size={18} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 id={`${id}-t`} className="adm-dialog-title">
                {title}
              </h2>
              <div id={`${id}-d`} className="adm-dialog-desc">
                {body}
              </div>
            </div>
          </div>
          <div className="adm-dialog-foot" style={{ borderTop: 0, paddingTop: 18 }}>
            <Button onClick={onCancel}>{cancelLabel}</Button>
            <Button
              variant={danger ? "danger" : "primary"}
              solid={danger}
              loading={busy}
              onClick={onConfirm}
              data-autofocus=""
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </AdminPortal>
  );
}

/**
 * Modal heredado: solo el marco (las páginas antiguas ponen su propio título
 * con `modalTitleStyle` y botones). Las páginas nuevas deben usar `Dialog`.
 */
export function Modal({
  open,
  onClose,
  maxWidth = 440,
  children,
  label,
}: {
  open: boolean;
  onClose: () => void;
  maxWidth?: number;
  children: ReactNode;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useDialogBehavior(open, ref, onClose);
  if (!open) return null;
  return (
    <AdminPortal>
      <div
        className="adm-dialog-layer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          data-adm-dialog=""
          className="adm-dialog"
          style={
            {
              ["--adm-dialog-w" as string]: `${maxWidth}px`,
              padding: 22,
              overflowY: "auto",
            } as CSSProperties
          }
        >
          {children}
        </div>
      </div>
    </AdminPortal>
  );
}

/** Cajón lateral (vista rápida). */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
  width = 480,
  label,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** Nombre accesible si `title` no es texto. */
  label?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
  useDialogBehavior(open, ref, onClose);
  if (!open) return null;
  return (
    <AdminPortal>
      <div className="adm-drawer-layer">
        <div className="adm-overlay" onClick={onClose} />
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={label ? undefined : `${id}-t`}
          aria-label={label}
          tabIndex={-1}
          data-adm-dialog=""
          className="adm-drawer"
          style={{ ["--adm-drawer-w" as string]: `${width}px` } as CSSProperties}
        >
          <div className="adm-drawer-head">
            <div id={`${id}-t`} className="adm-drawer-title">
              {title}
            </div>
            <IconButton icon="close" label="Cerrar" onClick={onClose} />
          </div>
          <div className="adm-drawer-body">{children}</div>
          {footer && <div className="adm-drawer-foot">{footer}</div>}
        </div>
      </div>
    </AdminPortal>
  );
}

/** Sección dentro de un cajón: eyebrow + contenido, separadas por una línea. */
export function DrawerSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="adm-drawer-section">
      <Eyebrow as="h3">{title}</Eyebrow>
      {children}
    </section>
  );
}

/* ═════════════════════════ Toast ═════════════════════════ */

export interface FlashMsg {
  msg: string;
  error?: boolean;
}

/** Aviso flotante temporal: `showFlash("Guardado")` / `showFlash("Falló", true)`. */
export function useFlash(): {
  flash: FlashMsg | null;
  showFlash: (msg: string, error?: boolean) => void;
} {
  const [flash, setFlash] = useState<FlashMsg | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  const showFlash = (msg: string, error = false) => {
    setFlash({ msg, error });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash(null), error ? 5200 : 3400);
  };
  return { flash, showFlash };
}

export function Flash({ flash }: { flash: FlashMsg | null }) {
  if (!flash) return null;
  return (
    <AdminPortal>
      <div
        role={flash.error ? "alert" : "status"}
        aria-live={flash.error ? "assertive" : "polite"}
        className={cx("adm-toast", flash.error ? "adm-tone-danger" : "adm-tone-success")}
      >
        <span className="adm-toast-icon" aria-hidden="true">
          <Icon n={flash.error ? "alert" : "check"} size={13} sw={2.2} />
        </span>
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{flash.msg}</span>
      </div>
    </AdminPortal>
  );
}

/* ═════════════════════════ Paginación ═════════════════════════ */

export function Pager({
  page,
  totalPages,
  onPage,
  total,
  pageSize,
  noun = "resultados",
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  /** Con `total` y `pageSize` muestra "1–25 de 80". */
  total?: number;
  pageSize?: number;
  noun?: string;
}) {
  if (totalPages <= 1) return null;
  const from = total !== undefined && pageSize ? page * pageSize + 1 : null;
  const to = total !== undefined && pageSize ? Math.min(total, (page + 1) * pageSize) : null;
  return (
    <nav aria-label="Paginación" className="adm-pager">
      <span className="adm-pager-info">
        {from !== null && to !== null && total !== undefined ? (
          <>
            <strong>
              {from}–{to}
            </strong>{" "}
            de <strong>{total.toLocaleString("es-MX")}</strong> {noun}
          </>
        ) : null}
      </span>
      <span className="adm-pager-ctrl">
        <Button
          size="sm"
          icon="chevL"
          onClick={() => onPage(Math.max(0, page - 1))}
          disabled={page === 0}
        >
          Anterior
        </Button>
        <span className="adm-pager-page" aria-live="polite">
          {page + 1} / {totalPages}
        </span>
        <Button
          size="sm"
          iconRight="chevR"
          onClick={() => onPage(Math.min(totalPages - 1, page + 1))}
          disabled={page >= totalPages - 1}
        >
          Siguiente
        </Button>
      </span>
    </nav>
  );
}

/* ═════════════════════════ Accesos rápidos y alertas ═════════════════════════ */

export function QuickLink({
  to,
  search,
  icon,
  title,
  text,
  tone = "gold",
}: {
  to: string;
  search?: Record<string, unknown>;
  icon: FPIconName;
  title: string;
  text?: string;
  tone?: AdminTone;
}) {
  return (
    <Link to={to as "/admin"} search={search as never} className="adm-quicklink">
      <span className={cx("adm-panel-icon", `adm-tone-${tone}`)} aria-hidden="true">
        <Icon n={icon} size={16} />
      </span>
      <span className="adm-quicklink-main">
        <strong>{title}</strong>
        {text && <small>{text}</small>}
      </span>
      <span className="adm-quicklink-go" aria-hidden="true">
        <Icon n="chevR" size={16} />
      </span>
    </Link>
  );
}

export interface AlertItem {
  id: string;
  tone: AdminTone;
  count: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
}

/** Lista de alertas accionables ("Requiere atención"). */
export function AlertList({ items, empty }: { items: AlertItem[]; empty?: ReactNode }) {
  if (items.length === 0) return <>{empty ?? null}</>;
  return (
    <ul className="adm-alert-list">
      {items.map((a) => (
        <li key={a.id} className={cx("adm-alert-row", `adm-tone-${a.tone}`)}>
          <span className="adm-alert-count">{a.count}</span>
          <span className="adm-alert-main">
            <strong>{a.title}</strong>
            {a.text && <small>{a.text}</small>}
          </span>
          {a.action}
        </li>
      ))}
    </ul>
  );
}

/* ═════════════════════════ Heredado (páginas aún sin rediseñar) ═════════════════════════
   Mismos nombres y firmas que antes, ahora con los tokens del design system.
   Las páginas nuevas deben usar DataTable, Button, KpiTile, DescriptionList… */

/** @deprecated Usa `<DataTable>`. Contenedor: el scroll horizontal queda DENTRO. */
export const tableWrapStyle: CSSProperties = {
  background: "linear-gradient(180deg, rgba(8,26,53,.74), rgba(5,15,34,.74))",
  borderRadius: 10,
  border: "1px solid var(--adm-line, rgba(255,255,255,.085))",
  overflowX: "auto",
  maxWidth: "100%",
};

/** @deprecated Usa `<DataTable>`. */
export const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
};

/** @deprecated Usa `<DataTable>`. */
export const thStyle: CSSProperties = {
  padding: "11px 14px",
  fontFamily: "var(--adm-mono, 'JetBrains Mono', monospace)",
  fontSize: "10px",
  fontWeight: 600,
  color: "var(--adm-text-3, #8fa3c2)",
  textTransform: "uppercase",
  letterSpacing: ".14em",
  textAlign: "left",
  whiteSpace: "nowrap",
  borderBottom: "1px solid var(--adm-line-2, rgba(255,255,255,.16))",
  background: "#071733",
};

/** @deprecated Usa `<DataTable>`. */
export const tdStyle: CSSProperties = {
  padding: "12px 14px",
  fontSize: "13px",
  color: "var(--adm-text, #f4f6fa)",
  verticalAlign: "middle",
  borderBottom: "1px solid var(--adm-line, rgba(255,255,255,.085))",
  whiteSpace: "nowrap",
};

/** @deprecated Usa `<Button size="sm">`. */
export const smallBtnStyle: CSSProperties = {
  minHeight: 31,
  padding: "0 11px",
  background: "rgba(255,255,255,.04)",
  border: "1px solid var(--adm-line-2, rgba(255,255,255,.16))",
  borderRadius: 7,
  fontSize: "12px",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "var(--adm-font, Manrope, sans-serif)",
  color: "var(--adm-text, #f4f6fa)",
  whiteSpace: "nowrap",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
};

/** @deprecated Usa `<Button size="sm" variant="danger">`. */
export const dangerBtnStyle: CSSProperties = {
  ...smallBtnStyle,
  color: "var(--adm-danger, #f0826e)",
  background: "rgba(240,130,110,.08)",
  borderColor: "rgba(240,130,110,.35)",
};

/** @deprecated Usa `<PageHeader description>` (o la prop `description` de AdminShell). */
export function PageIntro({ text, children }: { text: ReactNode; children?: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 18,
      }}
    >
      <p className="adm-page-desc" style={{ marginTop: 0 }}>
        {text}
      </p>
      {children && <div className="adm-btn-row">{children}</div>}
    </div>
  );
}

/** @deprecated Usa `<KpiTile>`. Se mantiene con la misma firma (ahora como KPI compacto). */
export function StatCard({
  icon,
  value,
  label,
  hint,
  color = "#C7A052",
  estimate,
  onClick,
  active,
}: {
  icon: FPIconName;
  value: ReactNode;
  label: string;
  hint?: ReactNode;
  color?: string;
  /** Muestra la etiqueta "estimado" junto al número. */
  estimate?: boolean;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <KpiTile
      compact
      icon={icon}
      value={value}
      label={label}
      hint={hint}
      color={color}
      estimate={estimate}
      onClick={onClick}
      active={active}
    />
  );
}

/** @deprecated Usa `<KpiGrid compact>`. */
export const statGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 160px), 1fr))",
  gap: 10,
  marginBottom: 18,
};

/** Par etiqueta/valor (heredado; equivale a un elemento de `DescriptionList`). */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="adm-dl-item">
      <div className="adm-dl-label">{label}</div>
      <div className="adm-dl-value">{children}</div>
    </div>
  );
}

/** Rejilla para `Field` (heredado; equivale a `DescriptionList`). */
export const fieldGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 160px), 1fr))",
  gap: "16px 20px",
};

/* ═════════════════════════ Ayuda contextual ("?") ═════════════════════════ */

/**
 * Botón "?" que abre una nota breve: sustituye las descripciones largas bajo
 * los títulos. Se abre con clic/Enter, se cierra con Escape, clic fuera o al
 * volver a pulsar. La nota queda enlazada al botón (aria-controls/expanded).
 */
export function HelpTip({
  label,
  children,
  size = "md",
  trigger,
  tone,
}: {
  /** Nombre accesible del botón, p. ej. "Qué significa Activos hoy". */
  label: string;
  children: ReactNode;
  size?: "sm" | "md";
  /** Texto del botón en lugar de "?" (se pinta como chip, p. ej. "Demo"). */
  trigger?: ReactNode;
  tone?: AdminTone;
}) {
  const [open, setOpen] = useState(false);
  const [alignEnd, setAlignEnd] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setAlignEnd(r.left + 300 > window.innerWidth - 12);
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className={cx("adm-help", size === "sm" && "is-sm")}>
      <button
        ref={btnRef}
        type="button"
        className={cx(trigger ? "adm-env-chip" : "adm-help-btn", tone && `adm-tone-${tone}`)}
        aria-label={trigger ? undefined : label}
        title={trigger ? label : undefined}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger ?? "?"}
      </button>
      <span id={id} role="note" hidden={!open} className={cx("adm-help-pop", alignEnd && "is-end")}>
        {children}
      </span>
    </span>
  );
}

/* ═════════════════════════ Pestañas de módulo (navegación) ═════════════════════════ */

export interface ModuleTabLink {
  label: string;
  to: string;
  active: boolean;
  count?: number | null;
  /** Ruta que exige recarga completa. */
  reload?: boolean;
}

/**
 * Pestañas de un módulo que enlazan pantallas (rutas) distintas. Son enlaces
 * de navegación, no `role="tab"`: cada una cambia de URL.
 */
export function ModuleTabs({ label, tabs }: { label: string; tabs: ModuleTabLink[] }) {
  if (tabs.length < 2) return null;
  return (
    <nav className="adm-modtabs" aria-label={label}>
      <ul>
        {tabs.map((t) => (
          <li key={t.to}>
            <Link
              to={t.to as "/admin"}
              reloadDocument={t.reload}
              activeOptions={{ exact: true, includeSearch: false }}
              className="adm-modtab"
              aria-current={t.active ? "page" : undefined}
            >
              {t.label}
              {typeof t.count === "number" && t.count > 0 && (
                <span className="adm-modtab-count">{t.count.toLocaleString("es-MX")}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
