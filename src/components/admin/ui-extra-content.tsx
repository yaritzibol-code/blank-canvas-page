/**
 * Piezas extra del panel admin para contenido (Banco de preguntas y Clases y
 * materiales): diálogo amplio para el editor, vista previa de una pregunta tal
 * como la verá la alumna, lista de revisión y píldora de estado.
 *
 * También carga `ui-extra-content.css`, del que dependen los estilos de
 * `QuestionImageEditor` (que no puede importar CSS por su test).
 */
import "./ui-extra-content.css";
import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { AdminPortal, cx, Eyebrow, IconButton, Pill, useDialogBehavior } from "./ui";

/* ───────────────────────── Estado de contenido ───────────────────────── */

const STATUS: Record<
  string,
  { label: string; tone: "success" | "warning" | "neutral"; icon: FPIconName }
> = {
  publicada: { label: "Publicada", tone: "success", icon: "eye" },
  borrador: { label: "Borrador", tone: "warning", icon: "pencil" },
  oculta: { label: "Oculta", tone: "neutral", icon: "eyeOff" },
};

export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "neutral" as const, icon: "info" as const };
  return (
    <Pill size="sm" tone={s.tone} dot>
      {s.label}
    </Pill>
  );
}

/* ───────────────────────── Diálogo amplio ───────────────────────── */

/**
 * Modal amplio (hasta 1120 px) con cabecera, cuerpo en dos columnas y pie.
 * Mismo comportamiento que `Dialog` (portal, foco atrapado, Escape solo en la
 * capa superior); en móvil ocupa toda la pantalla.
 */
export function WideDialog({
  open,
  onClose,
  title,
  description,
  icon,
  meta,
  footer,
  children,
  width = 1120,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: FPIconName;
  meta?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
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
          aria-labelledby={`${id}-t`}
          aria-describedby={description ? `${id}-d` : undefined}
          tabIndex={-1}
          data-adm-dialog=""
          className="adm-dialog adm-qe"
          style={{ ["--adm-dialog-w" as string]: `${width}px` } as CSSProperties}
        >
          <div
            className="adm-dialog-head"
            style={{ paddingBottom: 14, borderBottom: "1px solid var(--adm-line)" }}
          >
            {icon && (
              <span className="adm-dialog-icon adm-tone-gold" aria-hidden="true">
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
              {meta && <div className="adm-qe-meta">{meta}</div>}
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
          <div className="adm-dialog-body">{children}</div>
          {footer && <div className="adm-dialog-foot">{footer}</div>}
        </div>
      </div>
    </AdminPortal>
  );
}

/* ───────────────────────── Vista previa de pregunta ───────────────────────── */

export function QuestionPreview({
  text,
  options,
  correctIndex,
  explanation,
  cite,
  images,
  context,
}: {
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  cite: string;
  images: number;
  context?: string;
}) {
  return (
    <div className="adm-qe-preview" aria-label="Vista previa de la pregunta">
      <div
        style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}
      >
        <Eyebrow quiet>{context || "Pregunta"}</Eyebrow>
        {images > 0 && (
          <Pill size="sm" tone="info" icon="eye">
            {images === 1 ? "1 imagen" : `${images} imágenes`}
          </Pill>
        )}
      </div>
      <div className={cx("adm-qe-preview-q", !text.trim() && "is-empty")}>
        {text.trim() || "El enunciado aparecerá aquí."}
      </div>
      <ul className="adm-qe-preview-opts">
        {options.map((o, i) => {
          const empty = !o.trim();
          const correct = i === correctIndex && !empty;
          return (
            <li
              key={i}
              className={cx("adm-qe-preview-opt", correct && "is-correct", empty && "is-empty")}
            >
              <span className="adm-qe-letter" aria-hidden="true">
                {String.fromCharCode(65 + i)}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                {empty ? "Opción vacía · se descarta al guardar" : o.trim()}
              </span>
              {correct && (
                <span className="adm-qe-tag">
                  <Icon n="check" size={13} sw={2.2} />{" "}
                  <span className="adm-sr-only">Correcta</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {(explanation.trim() || cite.trim()) && (
        <div className="adm-qe-preview-exp">
          <strong>Explicación</strong>
          {explanation.trim() || <span className="adm-muted">Sin explicación todavía.</span>}
          {cite.trim() && (
            <span style={{ display: "block", marginTop: 6, color: "var(--adm-text-3)" }}>
              Fuente: {cite.trim()}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── Lista de revisión ───────────────────────── */

export interface CheckItem {
  id: string;
  label: string;
  ok: boolean;
}

/** Requisitos para guardar: ✓ cumplidos, ✗ pendientes (marcados en rojo tras intentar guardar). */
export function CheckList({ items, strict }: { items: CheckItem[]; strict?: boolean }) {
  return (
    <ul className="adm-qe-checks" aria-label="Requisitos para guardar">
      {items.map((c) => (
        <li key={c.id} className={cx("adm-qe-check", c.ok ? "is-ok" : strict && "is-bad")}>
          <span className="adm-qe-check-icon" aria-hidden="true">
            <Icon n={c.ok ? "check" : strict ? "close" : "minus"} size={11} sw={2.4} />
          </span>
          <span>
            {c.label}
            <span className="adm-sr-only">{c.ok ? " (cumplido)" : " (pendiente)"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
