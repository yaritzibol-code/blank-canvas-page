/**
 * Piezas de interfaz compartidas del panel admin: una sola tabla, una sola
 * tarjeta de métrica, avisos de carga/vacío/error, cajón lateral y diálogo de
 * confirmación. Mismo lenguaje visual que AdminShell (azul marino + dorado).
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { cancelBtnStyle, confirmBtnStyle, modalSubStyle, modalTitleStyle } from "./AdminShell";

/* ───────────────────────── Tabla única ───────────────────────── */

/** Contenedor de tabla: el scroll horizontal queda DENTRO, nunca en la página. */
export const tableWrapStyle: CSSProperties = {
  background: "#0A1B33",
  borderRadius: 8,
  border: "1px solid rgba(199,160,82,.22)",
  overflowX: "auto",
  maxWidth: "100%",
};

export const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
};

export const thStyle: CSSProperties = {
  padding: "10px 12px",
  fontSize: ".66rem",
  fontWeight: 700,
  color: "#93A4BF",
  textTransform: "uppercase",
  letterSpacing: ".6px",
  textAlign: "left",
  whiteSpace: "nowrap",
  borderBottom: "1px solid rgba(199,160,82,.14)",
  background: "rgba(5,15,34,.35)",
};

export const tdStyle: CSSProperties = {
  padding: "11px 12px",
  fontSize: ".8rem",
  color: "#FFFFFF",
  verticalAlign: "middle",
  borderBottom: "1px solid rgba(147,164,191,.08)",
  whiteSpace: "nowrap",
};

export const smallBtnStyle: CSSProperties = {
  padding: "6px 11px",
  background: "#0A1B33",
  border: "1.5px solid rgba(199,160,82,.28)",
  borderRadius: 7,
  fontSize: ".74rem",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "'Manrope', sans-serif",
  color: "#B8C5DA",
  whiteSpace: "nowrap",
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
};

export const dangerBtnStyle: CSSProperties = {
  ...smallBtnStyle,
  color: "#ff8a7d",
  borderColor: "rgba(231,76,60,.4)",
};

/* ───────────────────────── Encabezado de página ───────────────────────── */

export function PageIntro({ text, children }: { text: ReactNode; children?: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 16,
      }}
    >
      <p
        style={{ fontSize: ".84rem", color: "#93A4BF", lineHeight: 1.5, maxWidth: 680, margin: 0 }}
      >
        {text}
      </p>
      {children && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{children}</div>}
    </div>
  );
}

/* ───────────────────────── Tarjeta de métrica ───────────────────────── */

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
  const body = (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: `${color}1f`,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon n={icon} size={15} color={color} />
        </span>
        <span style={{ fontSize: ".72rem", color: "#B8C5DA", fontWeight: 600, lineHeight: 1.25 }}>
          {label}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 8 }}>
        <span
          style={{
            fontFamily: "'Instrument Serif', serif",
            fontSize: "1.75rem",
            color: "#FFFFFF",
            lineHeight: 1,
          }}
        >
          {value}
        </span>
        {estimate && (
          <span
            style={{
              fontSize: ".62rem",
              fontWeight: 700,
              color: "#f3c26b",
              textTransform: "uppercase",
            }}
          >
            estimado
          </span>
        )}
      </div>
      {hint && (
        <div style={{ fontSize: ".68rem", color: "#93A4BF", marginTop: 5, lineHeight: 1.4 }}>
          {hint}
        </div>
      )}
    </>
  );
  const style: CSSProperties = {
    background: "#0A1B33",
    borderRadius: 8,
    padding: "14px 16px",
    border: `1px solid ${active ? color : "rgba(199,160,82,.22)"}`,
    boxShadow: active ? `0 0 0 1px ${color}` : undefined,
    textAlign: "left",
    fontFamily: "'Manrope', sans-serif",
    minWidth: 0,
  };
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        style={{ ...style, cursor: "pointer" }}
      >
        {body}
      </button>
    );
  return <div style={style}>{body}</div>;
}

export const statGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
  gap: 10,
  marginBottom: 18,
};

/* ───────────────────────── Avisos: carga / vacío / error ───────────────────────── */

const NOTICE_TONE: Record<"info" | "warn" | "error" | "ok", { c: string; icon: FPIconName }> = {
  info: { c: "#5A86CB", icon: "help" },
  warn: { c: "#f39c12", icon: "alert" },
  error: { c: "#e74c3c", icon: "alert" },
  ok: { c: "#2ecc71", icon: "check" },
};

export function Notice({
  tone = "info",
  children,
  style,
}: {
  tone?: "info" | "warn" | "error" | "ok";
  children: ReactNode;
  style?: CSSProperties;
}) {
  const t = NOTICE_TONE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        background: `${t.c}14`,
        border: `1px solid ${t.c}55`,
        borderRadius: 8,
        padding: "10px 12px",
        fontSize: ".8rem",
        color: "#DCE4F0",
        lineHeight: 1.5,
        marginBottom: 14,
        ...style,
      }}
    >
      <span style={{ flexShrink: 0, marginTop: 1 }}>
        <Icon n={t.icon} size={16} color={t.c} />
      </span>
      <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>{children}</div>
    </div>
  );
}

export function EmptyState({
  icon = "search",
  title,
  text,
}: {
  icon?: FPIconName;
  title: string;
  text?: ReactNode;
}) {
  return (
    <div style={{ textAlign: "center", padding: "28px 16px", color: "#93A4BF" }}>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}>
        <Icon n={icon} size={22} color="#93A4BF" />
      </div>
      <div style={{ fontSize: ".88rem", fontWeight: 700, color: "#DCE4F0" }}>{title}</div>
      {text && <div style={{ fontSize: ".78rem", marginTop: 4 }}>{text}</div>}
    </div>
  );
}

export function LoadingLine({ text = "Cargando…" }: { text?: string }) {
  return (
    <div role="status" style={{ fontSize: ".8rem", color: "#93A4BF", padding: "8px 0" }}>
      {text}
    </div>
  );
}

/* ───────────────────────── Datos clave/valor ───────────────────────── */

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: ".66rem",
          fontWeight: 700,
          color: "#93A4BF",
          textTransform: "uppercase",
          letterSpacing: ".4px",
          marginBottom: 3,
        }}
      >
        {label}
      </div>
      <div
        style={{ fontSize: ".84rem", color: "#FFFFFF", overflowWrap: "anywhere", lineHeight: 1.4 }}
      >
        {children}
      </div>
    </div>
  );
}

export const fieldGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
  gap: "12px 16px",
};

/* ───────────────────────── Cajón lateral ───────────────────────── */

export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 300 }}>
      <div
        onClick={onClose}
        style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.5)" }}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(460px, 100vw)",
          background: "#081A35",
          borderLeft: "1px solid rgba(199,160,82,.28)",
          display: "flex",
          flexDirection: "column",
          outline: "none",
          boxShadow: "-20px 0 40px rgba(0,0,0,.35)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "14px 16px",
            borderBottom: "1px solid rgba(199,160,82,.18)",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            style={{ ...smallBtnStyle, padding: 6 }}
          >
            <Icon n="close" size={16} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>{children}</div>
        {footer && (
          <div style={{ padding: "12px 16px", borderTop: "1px solid rgba(199,160,82,.18)" }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Confirmación ───────────────────────── */

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,.55)",
        zIndex: 350,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        style={{
          background: "#0A1B33",
          borderRadius: 12,
          padding: 22,
          maxWidth: 420,
          width: "100%",
          border: `1px solid ${danger ? "rgba(231,76,60,.45)" : "rgba(199,160,82,.28)"}`,
        }}
      >
        <h2 style={modalTitleStyle}>
          <Icon n={danger ? "alert" : "help"} size={20} color={danger ? "#e74c3c" : "#C7A052"} />{" "}
          {title}
        </h2>
        <div style={modalSubStyle}>{body}</div>
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" onClick={onCancel} style={cancelBtnStyle}>
            Volver
          </button>
          <button
            type="button"
            autoFocus
            onClick={onConfirm}
            style={{
              ...confirmBtnStyle,
              ...(danger ? { background: "#e74c3c", color: "#fff" } : {}),
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Paginación ───────────────────────── */

export function Pager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav
      aria-label="Paginación"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        marginTop: 14,
      }}
    >
      <button
        type="button"
        onClick={() => onPage(Math.max(0, page - 1))}
        disabled={page === 0}
        style={{ ...smallBtnStyle, opacity: page === 0 ? 0.45 : 1 }}
      >
        ← Anterior
      </button>
      <span style={{ fontSize: ".78rem", color: "#93A4BF", fontWeight: 700 }}>
        Página {page + 1} de {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPage(Math.min(totalPages - 1, page + 1))}
        disabled={page >= totalPages - 1}
        style={{ ...smallBtnStyle, opacity: page >= totalPages - 1 ? 0.45 : 1 }}
      >
        Siguiente →
      </button>
    </nav>
  );
}
