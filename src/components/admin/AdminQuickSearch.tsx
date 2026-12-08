/**
 * Búsqueda global del panel (paleta de comandos): salta al perfil de un
 * estudiante o a cualquier módulo o pestaña del panel (también por su nombre
 * anterior). Ctrl/⌘ + K la abre desde
 * cualquier página. En móvil se muestra como hoja a pantalla completa.
 *
 * Reutiliza los datos y la búsqueda existentes (`getUsers` + `matchesSearch`);
 * no hace consultas nuevas.
 */
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { matchesSearch } from "@/lib/admin/student-status";
import { getUsers, planLabel, useStore, type User } from "@/lib/store";
import { AdminPortal, Avatar, cx, IconButton, Kbd, useDialogBehavior } from "./ui";

export interface QuickSearchSection {
  label: string;
  path: string;
  icon: FPIconName;
  group: string;
  /** Rutas que exigen recarga completa (revisión de Learning Paths). */
  reload?: boolean;
  /** Nombres anteriores y sinónimos ("Accesos y membresías", "Activity Ratio"…). */
  keywords?: string[];
}

type Option =
  | { kind: "student"; id: string; user: User }
  | { kind: "section"; id: string; section: QuickSearchSection };

const MAX_STUDENTS = 6;
const MAX_SECTIONS = 6;

function isMac() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function AdminQuickSearch({
  sections,
  sheet = false,
  onClose,
  onRequestSheet,
}: {
  sections: QuickSearchSection[];
  /** Variante móvil a pantalla completa (modal). */
  sheet?: boolean;
  onClose?: () => void;
  /** En pantallas estrechas Ctrl/⌘ + K pide abrir la hoja. */
  onRequestSheet?: () => void;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(sheet);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const optId = (i: number) => `${listId}-o${i}`;

  useDialogBehavior(sheet, sheetRef, () => onClose?.());

  const users = useStore(() => getUsers());
  const options: Option[] = useMemo(() => {
    const term = q.trim();
    const students = users.filter((u) => u.role === "student");
    const picked = term
      ? students.filter((u) => matchesSearch(term, [u.nombre, u.email, u.whatsapp]))
      : students
          .slice()
          .sort((a, b) => String(b.lastAccess ?? "").localeCompare(String(a.lastAccess ?? "")));
    const secs = term
      ? sections.filter((s) => matchesSearch(term, [s.label, s.group, ...(s.keywords ?? [])]))
      : [];
    return [
      ...picked.slice(0, MAX_STUDENTS).map((u): Option => ({ kind: "student", id: u.id, user: u })),
      ...secs
        .slice(0, MAX_SECTIONS)
        .map((s): Option => ({ kind: "section", id: s.path, section: s })),
    ];
  }, [q, users, sections]);

  useEffect(() => setActive(0), [q]);

  // Ctrl/⌘ + K desde cualquier lugar.
  useEffect(() => {
    if (sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      if (window.matchMedia("(max-width: 1023px)").matches) onRequestSheet?.();
      else {
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, onRequestSheet]);

  const go = (o: Option) => {
    setOpen(false);
    setQ("");
    inputRef.current?.blur();
    onClose?.();
    if (o.kind === "student")
      void navigate({ to: "/admin/estudiantes/perfil", search: { id: o.id } });
    else if (o.section.reload) window.location.assign(o.section.path);
    else void navigate({ to: o.section.path as "/admin" });
  };

  const showPanel = open && (q.trim() !== "" || options.length > 0);
  const studentCount = options.filter((o) => o.kind === "student").length;

  const panel = showPanel && (
    <div className="adm-qs-panel" id={listId} role="listbox" aria-label="Resultados de búsqueda">
      {options.length === 0 ? (
        <div className="adm-qs-empty">
          Sin coincidencias para <strong style={{ color: "#fff" }}>“{q.trim()}”</strong>
        </div>
      ) : (
        options.map((o, i) => {
          const header =
            i === 0 && o.kind === "student" ? (
              <div className="adm-qs-group" role="presentation">
                {q.trim() ? "Estudiantes" : "Actividad reciente"}
              </div>
            ) : i === studentCount && o.kind === "section" ? (
              <div className="adm-qs-group" role="presentation">
                Secciones del panel
              </div>
            ) : null;
          return (
            <div key={`${o.kind}-${o.id}`}>
              {header}
              <div
                id={optId(i)}
                role="option"
                aria-selected={i === active}
                className="adm-qs-option"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(o)}
              >
                {o.kind === "student" ? (
                  <>
                    <Avatar name={o.user.nombre || o.user.email} size={30} />
                    <span className="adm-qs-option-main">
                      <strong>{o.user.nombre || "Sin nombre"}</strong>
                      <small>
                        {o.user.email} · {planLabel(o.user)}
                      </small>
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className="adm-panel-icon"
                      style={{ width: 30, height: 30 }}
                      aria-hidden="true"
                    >
                      <Icon n={o.section.icon} size={15} />
                    </span>
                    <span className="adm-qs-option-main">
                      <strong>{o.section.label}</strong>
                      <small>{o.section.group}</small>
                    </span>
                  </>
                )}
                <span className="adm-qs-option-go" aria-hidden="true">
                  <Icon n="chevR" size={15} />
                </span>
              </div>
            </div>
          );
        })
      )}
      <div className="adm-qs-foot" aria-hidden="true">
        <span>
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> moverse
        </span>
        <span>
          <Kbd>Enter</Kbd> abrir
        </span>
        <span>
          <Kbd>Esc</Kbd> cerrar
        </span>
      </div>
    </div>
  );

  const box = (
    <div className="adm-qs-box">
      <span className="adm-qs-icon" aria-hidden="true">
        <Icon n="search" size={16} />
      </span>
      <input
        ref={inputRef}
        type="search"
        className="adm-qs-input"
        role="combobox"
        aria-expanded={showPanel ? true : false}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showPanel && options[active] ? optId(active) : undefined}
        aria-label="Buscar estudiante o sección del panel"
        aria-keyshortcuts={isMac() ? "Meta+K" : "Control+K"}
        placeholder="Buscar estudiante o sección…"
        value={q}
        autoFocus={sheet}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          if (!sheet) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (options.length ? (a + 1) % options.length : 0));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (options.length ? (a - 1 + options.length) % options.length : 0));
          } else if (e.key === "Enter") {
            const o = options[active];
            if (o) {
              e.preventDefault();
              go(o);
            }
          } else if (e.key === "Escape" && !sheet) {
            e.preventDefault();
            if (q) setQ("");
            else {
              setOpen(false);
              inputRef.current?.blur();
            }
          }
        }}
      />
      {!sheet && (
        <span className="adm-qs-hint" aria-hidden="true">
          <Kbd>{isMac() ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      )}
      {sheet && (
        <IconButton
          icon="close"
          label="Cerrar búsqueda"
          ghost
          className="adm-qs-close"
          onClick={() => onClose?.()}
        />
      )}
    </div>
  );

  if (sheet)
    return (
      <AdminPortal>
        <div
          ref={sheetRef}
          className="adm-qs is-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Búsqueda global"
          data-adm-dialog=""
        >
          {box}
          {panel}
        </div>
      </AdminPortal>
    );

  return (
    <div className={cx("adm-qs")}>
      {box}
      {panel}
    </div>
  );
}
