import flightpathLogo from "@/assets/flightpath-logo-gold.jpeg.asset.json";
/**
 * Marco del Panel Admin, en tres piezas:
 * - `AdminFrame` (layout `src/routes/admin/route.tsx`): sidebar por módulos
 *   (colapsable en escritorio, cajón en móvil), barra superior con búsqueda
 *   global, chips de ambiente (Demo / Pruebas) e identidad. Incluye el guard
 *   de rol admin. Se monta una vez y sobrevive a la navegación.
 * - `AdminModuleLayout` (layout de cada módulo, `<módulo>/route.tsx`): pinta
 *   las pestañas del módulo una sola vez y el `<Outlet>`.
 * - `AdminShell` (cada página): encabezado de página + contenido; avisa al
 *   marco del título y del ancho.
 * Módulos y pestañas: ./admin-modules.ts. Estilos: ./admin.css (`adm-`).
 */
import "./admin.css";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { cloudEnabled, logout, useRequireAuth } from "@/lib/store";
import { getAdminEnv } from "@/lib/admin-env";
import { useLiveData } from "@/hooks/use-live-data";
import { LiveIndicator } from "@/components/shared/LiveIndicator";
import type { AdminTone } from "@/lib/admin/admin-presentation";
import { AdminQuickSearch, type QuickSearchSection } from "./AdminQuickSearch";
import {
  ADMIN_MODULE_GROUPS,
  ADMIN_SETTINGS_MODULE,
  adminSearchEntries,
  isTabActive,
  moduleForPath,
  moduleOf,
  type AdminModule,
  type AdminNavKey,
} from "./admin-modules";
import { moduleBadges, useAdminToday } from "./use-admin-today";
import {
  Avatar,
  cx,
  HelpTip,
  IconButton,
  ModuleTabs,
  PageHeader,
  Pill,
  useDialogBehavior,
  useLocalPref,
} from "./ui";

export { Flash, Modal, useFlash, type FlashMsg } from "./ui";
export type { AdminNavKey } from "./admin-modules";

/** Secciones navegables para la búsqueda global: módulos y sus pestañas. */
const QUICK_SECTIONS: QuickSearchSection[] = adminSearchEntries();

type Badge = { count: number; severity: "danger" | "warning" | "info" };

function NavLink({
  m,
  current,
  collapsed,
  badge,
  onNavigate,
}: {
  m: AdminModule;
  current: boolean;
  collapsed: boolean;
  badge?: Badge;
  onNavigate: () => void;
}) {
  const badgeText = badge ? (badge.count > 99 ? "99+" : String(badge.count)) : null;
  return (
    <Link
      to={m.path as "/admin"}
      activeOptions={{ exact: true, includeSearch: false }}
      className="adm-nav-item"
      aria-current={current ? "page" : undefined}
      title={collapsed ? m.label : undefined}
      onClick={onNavigate}
    >
      <span className="adm-nav-icon" aria-hidden="true">
        <Icon n={m.icon} size={17} />
      </span>
      <span className="adm-nav-text">{m.label}</span>
      {badge && badgeText && (
        <span className={cx("adm-nav-badge", `adm-tone-${badge.severity}`)}>
          <span aria-hidden="true">{badgeText}</span>
          <span className="adm-sr-only">
            , {badge.count} {badge.count === 1 ? "pendiente" : "pendientes"}
          </span>
        </span>
      )}
    </Link>
  );
}

/** Lo que cada página le cuenta al marco (título de la barra, módulo, ancho). */
interface PageMeta {
  title: string;
  active?: AdminNavKey;
  maxWidth: number;
}

const DEFAULT_MAX_WIDTH = 1180;

const FrameContext = createContext<{
  page: PageMeta;
  setPage: (p: PageMeta) => void;
} | null>(null);

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Marco persistente del panel: se usa una vez, en el layout `/admin`. */
export function AdminFrame({ children }: { children?: ReactNode }) {
  const [page, setPageState] = useState<PageMeta>({ title: "", maxWidth: DEFAULT_MAX_WIDTH });
  const setPage = useCallback((p: PageMeta) => {
    setPageState((prev) =>
      prev.title === p.title && prev.active === p.active && prev.maxWidth === p.maxWidth ? prev : p,
    );
  }, []);
  const { pathname } = useLocation();
  const title = page.title;
  const { user, ready } = useRequireAuth("admin");
  const navigate = useNavigate();
  const live = useLiveData(ready);
  const [collapsed, setCollapsed] = useLocalPref<boolean>("fp-admin-sidebar-collapsed", false);
  const [navOpen, setNavOpen] = useState(false);
  const [searchSheet, setSearchSheet] = useState(false);
  const [env, setEnv] = useState<{ demo: boolean; sandbox: boolean }>({
    demo: false,
    sandbox: false,
  });
  const sidebarRef = useRef<HTMLElement | null>(null);
  const today = useAdminToday();
  const badges = moduleBadges(today.rows);

  // El cajón móvil se comporta como diálogo: Escape, foco atrapado y devuelto.
  useDialogBehavior(navOpen, sidebarRef, () => setNavOpen(false));
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      if (mq.matches) {
        setNavOpen(false);
        setSearchSheet(false);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // Ambiente: se lee tras montar (localStorage / credenciales) para no
  // desajustar la hidratación.
  useEffect(() => {
    const demo = !cloudEnabled();
    setEnv({ demo, sandbox: !demo && getAdminEnv() === "sandbox" });
  }, []);

  if (!ready) return <div className="adm-root" style={{ background: "#030a18" }} />;

  const adminName = user?.nombre?.trim() || "Administradora";
  const firstName = adminName.split(" ")[0];
  const mod = moduleForPath(pathname) ?? (page.active ? moduleOf(page.active) : undefined);
  const crumbModule = mod && mod.label !== title ? mod.label : null;

  const handleLogout = () => {
    logout();
    navigate({ to: "/login" });
  };
  const closeNav = () => setNavOpen(false);

  return (
    <div
      className="adm-root"
      data-collapsed={collapsed ? "true" : "false"}
      data-nav-open={navOpen ? "true" : "false"}
    >
      <a className="adm-skip" href="#adm-main">
        Saltar al contenido
      </a>
      {navOpen && <div className="adm-overlay adm-only-mobile-overlay" onClick={closeNav} />}

      {/* ───────── Sidebar ───────── */}
      <aside
        ref={sidebarRef}
        className="adm-sidebar"
        aria-label="Navegación del panel"
        role={navOpen ? "dialog" : undefined}
        aria-modal={navOpen ? true : undefined}
      >
        <div className="adm-brand">
          <img src={flightpathLogo.url} alt="" width={32} height={32} />
          <span className="adm-brand-name">
            Flight<em>Path</em>
          </span>
          <span className="adm-brand-tag">Admin</span>
          {navOpen && (
            <IconButton
              icon="close"
              label="Cerrar menú"
              size="sm"
              ghost
              onClick={closeNav}
              style={{ marginLeft: 6 }}
            />
          )}
        </div>

        <nav className="adm-nav" aria-label="Panel de administración">
          {ADMIN_MODULE_GROUPS.map((sec) => (
            <div key={sec.label ?? "main"} className="adm-nav-group">
              {sec.label && <p className="adm-nav-label">{sec.label}</p>}
              <ul>
                {sec.modules.map((m) => (
                  <li key={m.id}>
                    <NavLink
                      m={m}
                      current={mod?.id === m.id}
                      collapsed={collapsed}
                      badge={badges[m.id]}
                      onNavigate={closeNav}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="adm-sidebar-foot">
          <ul className="adm-sidebar-links">
            <li>
              <NavLink
                m={ADMIN_SETTINGS_MODULE}
                current={mod?.id === ADMIN_SETTINGS_MODULE.id}
                collapsed={collapsed}
                badge={badges[ADMIN_SETTINGS_MODULE.id]}
                onNavigate={closeNav}
              />
            </li>
            <li>
              <Link
                to="/dashboard"
                className="adm-nav-item"
                title={collapsed ? "Ver como estudiante" : undefined}
                onClick={closeNav}
              >
                <span className="adm-nav-icon" aria-hidden="true">
                  <Icon n="eye" size={17} />
                </span>
                <span className="adm-nav-text">Ver como estudiante</span>
              </Link>
            </li>
            <li>
              <button
                type="button"
                className="adm-nav-item is-danger"
                onClick={handleLogout}
                title={collapsed ? "Cerrar sesión" : undefined}
              >
                <span className="adm-nav-icon" aria-hidden="true">
                  <Icon n="arrow" size={17} style={{ transform: "rotate(180deg)" }} />
                </span>
                <span className="adm-nav-text">Cerrar sesión</span>
              </button>
            </li>
          </ul>
          <div className="adm-sidebar-me">
            <Avatar name={adminName} size={30} variant="gold" />
            <div className="adm-sidebar-who">
              <strong>{firstName}</strong>
              <small>Administradora</small>
            </div>
            <IconButton
              icon={collapsed ? "chevR" : "chevL"}
              label={collapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
              size="sm"
              ghost
              className="adm-only-desktop"
              aria-pressed={collapsed}
              onClick={() => setCollapsed(!collapsed)}
            />
          </div>
        </div>
      </aside>

      {/* ───────── Columna principal ───────── */}
      <div className="adm-main-col">
        <header className="adm-topbar">
          <IconButton
            icon="list"
            label="Abrir menú"
            className="adm-only-mobile"
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          />
          <div className="adm-crumbs">
            {crumbModule && (
              <>
                <span className="adm-crumbs-group">{crumbModule}</span>
                <span className="adm-crumbs-sep" aria-hidden="true">
                  <Icon n="chevR" size={12} />
                </span>
              </>
            )}
            <span className="adm-crumbs-page">{title}</span>
          </div>

          <AdminQuickSearch sections={QUICK_SECTIONS} onRequestSheet={() => setSearchSheet(true)} />
          {searchSheet && (
            <AdminQuickSearch
              sections={QUICK_SECTIONS}
              sheet
              onClose={() => setSearchSheet(false)}
            />
          )}

          <div className="adm-topbar-end adm-topbar-actions">
            {env.demo && (
              <HelpTip label="Modo demo: qué significa" trigger="Demo" tone="info">
                Estás en la demostración local: no hay base real ni Stripe. Las cifras salen de los
                datos de esta demo, los Pro se muestran según el perfil sin verificar la
                suscripción, y lo que vive en la nube (pagos, disputas, IA, presencia, bitácoras)
                aparece vacío. Nada de lo que hagas aquí cobra ni cancela en Stripe.
              </HelpTip>
            )}
            {env.sandbox && (
              <HelpTip label="Ambiente de pruebas de Stripe" trigger="Pruebas" tone="warning">
                Ingresos, Stripe y el detalle por día muestran el ambiente de pruebas de Stripe
                (sandbox), no dinero real.{" "}
                <Link to="/admin/ajustes/sistema" className="adm-link">
                  Cambiar en Ajustes › Sistema
                </Link>
              </HelpTip>
            )}
            <IconButton
              icon="search"
              label="Buscar estudiante o sección"
              className="adm-only-mobile"
              onClick={() => setSearchSheet(true)}
            />
            <LiveIndicator state={live} compact />
            <div className="adm-identity" title={user?.email}>
              <span className="adm-identity-text">
                <strong>{firstName}</strong>
                <small>Admin</small>
              </span>
              <Avatar name={adminName} size={30} variant="gold" />
            </div>
          </div>
        </header>

        <main id="adm-main" className="adm-main" tabIndex={-1}>
          <FrameContext.Provider value={{ page, setPage }}>
            {children ?? <Outlet />}
          </FrameContext.Provider>
        </main>
      </div>
    </div>
  );
}

/**
 * Pestañas del módulo de la URL actual. Layout de cada módulo
 * (`src/routes/admin/<módulo>/route.tsx`): se monta una vez por módulo.
 */
export function AdminModuleLayout({
  counts,
}: {
  /** Contador opcional por pestaña (clave: ruta de la pestaña). */
  counts?: Record<string, number | null | undefined>;
} = {}) {
  const { pathname } = useLocation();
  const frame = useContext(FrameContext);
  const mod = moduleForPath(pathname);
  const maxWidth = frame?.page.maxWidth ?? DEFAULT_MAX_WIDTH;
  const tabs = mod
    ? mod.tabs.map((t) => ({
        label: t.label,
        to: t.path,
        reload: t.reload,
        active: isTabActive(t, pathname),
        count: counts?.[t.path],
      }))
    : [];
  return (
    <>
      {mod && tabs.length > 1 && (
        <div className="adm-page adm-modbar" style={{ maxWidth }}>
          <ModuleTabs label={`Secciones de ${mod.label}`} tabs={tabs} />
        </div>
      )}
      <Outlet />
    </>
  );
}

/** Página del panel: encabezado (título, "?", acciones) y contenido. */
export function AdminShell({
  title,
  active,
  backTo,
  actions,
  maxWidth = DEFAULT_MAX_WIDTH,
  eyebrow,
  description,
  hideHeader = false,
  children,
}: {
  /** Título de la página (encabezado serif y barra superior). */
  title: string;
  /** Pantalla (respaldo: el módulo activo sale de la URL). */
  active: AdminNavKey;
  /** Enlace de regreso sobre el título (p. ej. a la lista). */
  backTo?: { label: string; to: string };
  /** Acciones de la página: se muestran a la derecha del encabezado. */
  actions?: ReactNode;
  maxWidth?: number;
  /** Eyebrow del encabezado; por defecto, ninguno (el módulo ya se ve en las pestañas). */
  eyebrow?: ReactNode;
  /** Qué es esta pantalla y para qué sirve: se muestra en el "?" junto al título. */
  description?: ReactNode;
  /** La página pinta su propio encabezado (p. ej. el perfil o Hoy). */
  hideHeader?: boolean;
  children: ReactNode;
}) {
  const frame = useContext(FrameContext);
  const setPage = frame?.setPage;
  useIsoLayoutEffect(() => {
    setPage?.({ title, active, maxWidth });
  }, [setPage, title, active, maxWidth]);
  const content = (
    <div className="adm-page" style={{ maxWidth }}>
      {!hideHeader && (
        <PageHeader
          back={backTo}
          eyebrow={eyebrow}
          title={title}
          help={description}
          actions={actions}
        />
      )}
      {children}
    </div>
  );
  // Fuera del layout `/admin` (no debería pasar): monta el marco completo.
  if (!frame) return <AdminFrame>{content}</AdminFrame>;
  return content;
}

/* ───────────────────────── Estilos heredados del panel ─────────────────────────
   Se conservan para las páginas que aún no usan los componentes de ./ui; ya
   leen los tokens del design system (con respaldo si se usan fuera del panel). */

/** @deprecated Usa `<TextInput>` / `<SelectInput>` / `<TextArea>` de ./ui. */
export const inputStyle: CSSProperties = {
  width: "100%",
  minHeight: 38,
  padding: "8px 12px",
  border: "1px solid var(--adm-line-2, rgba(255,255,255,.16))",
  borderRadius: 8,
  fontSize: "13.5px",
  fontFamily: "var(--adm-font, Manrope, sans-serif)",
  outline: "none",
  color: "var(--adm-text, #f4f6fa)",
  background: "var(--adm-surface-sunken, rgba(2,7,15,.5))",
  // Controles nativos (lista del select, calendario) en modo oscuro.
  colorScheme: "dark",
};

/** @deprecated Usa `<FormField>`. */
export const labelStyle: CSSProperties = {
  fontSize: "12px",
  fontWeight: 700,
  color: "var(--adm-text, #f4f6fa)",
  marginBottom: 6,
  display: "block",
};

/** @deprecated Usa `<Button>`. */
export const cancelBtnStyle: CSSProperties = {
  flex: 1,
  minHeight: 38,
  padding: "0 14px",
  background: "rgba(255,255,255,.04)",
  color: "var(--adm-text, #f4f6fa)",
  border: "1px solid var(--adm-line-2, rgba(255,255,255,.16))",
  borderRadius: 8,
  fontSize: "13px",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "var(--adm-font, Manrope, sans-serif)",
};

/** @deprecated Usa `<Button variant="primary">`. */
export const confirmBtnStyle: CSSProperties = {
  flex: 2,
  minHeight: 38,
  padding: "0 14px",
  background: "linear-gradient(180deg, #e3c98a, #c7a052)",
  color: "#081a35",
  border: "none",
  borderRadius: 8,
  fontSize: "13px",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "var(--adm-font, Manrope, sans-serif)",
};

/** @deprecated Usa `<Button variant="primary">`. */
export const primaryBtnStyle: CSSProperties = {
  minHeight: 38,
  padding: "0 15px",
  background: "linear-gradient(180deg, #e3c98a, #c7a052)",
  color: "#081a35",
  border: "none",
  borderRadius: 8,
  fontSize: "13px",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "var(--adm-font, Manrope, sans-serif)",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};

/** @deprecated Usa `<Button>`. */
export const secondaryBtnStyle: CSSProperties = {
  minHeight: 38,
  padding: "0 15px",
  background: "rgba(255,255,255,.04)",
  color: "var(--adm-text, #f4f6fa)",
  border: "1px solid var(--adm-line-2, rgba(255,255,255,.16))",
  borderRadius: 8,
  fontSize: "13px",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "var(--adm-font, Manrope, sans-serif)",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};

/** @deprecated Usa `<Panel>`. */
export const cardStyle: CSSProperties = {
  background: "linear-gradient(180deg, rgba(10,30,60,.78), rgba(5,15,34,.74))",
  borderRadius: 10,
  padding: "18px 20px",
  border: "1px solid var(--adm-line, rgba(255,255,255,.085))",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,.04), 0 18px 40px -30px rgba(0,0,0,.9)",
  minWidth: 0,
};

/** @deprecated Usa `<Panel title icon>`. */
export const cardHeadStyle: CSSProperties = {
  fontFamily: "var(--adm-mono, 'JetBrains Mono', monospace)",
  fontSize: "10px",
  fontWeight: 600,
  color: "var(--adm-gold, #c7a052)",
  textTransform: "uppercase",
  letterSpacing: ".18em",
  marginBottom: 14,
  display: "flex",
  alignItems: "center",
  gap: 8,
};

/** @deprecated Usa `<Dialog title>`. */
export const modalTitleStyle: CSSProperties = {
  fontFamily: "var(--adm-serif, 'Instrument Serif', serif)",
  fontWeight: 400,
  fontSize: "25px",
  lineHeight: 1.12,
  marginBottom: 6,
  display: "flex",
  alignItems: "center",
  gap: 10,
  color: "#FFFFFF",
};

/** @deprecated Usa `<Dialog description>`. */
export const modalSubStyle: CSSProperties = {
  fontSize: "13.5px",
  color: "var(--adm-text-2, #b8c5da)",
  marginBottom: 18,
  lineHeight: 1.55,
};

/* ───────────────────────── Componentes compartidos ───────────────────────── */

/**
 * Badge heredado: recibe un color arbitrario y lo pinta como `Pill` de la
 * paleta semántica (los colores conocidos se traducen; los demás se respetan).
 */
export function Badge({
  text,
  color,
  bg,
  title,
}: {
  text: string;
  color: string;
  /** Ignorado desde el rediseño: el fondo sale del tono. */
  bg?: string;
  title?: string;
}) {
  void bg;
  return (
    <Pill color={color} title={title}>
      {text}
    </Pill>
  );
}

/* ───────────────────────── Helpers de formato ───────────────────────── */

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getDate()} de ${MESES[d.getMonth()]}, ${d.getFullYear()}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${fmtDate(iso)} · ${hh}:${mm}`;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= startToday) return "Hoy";
  if (t >= startToday - 86400000) return "Ayer";
  const days = Math.ceil((startToday - t) / 86400000);
  if (days < 7) return `Hace ${days} días`;
  if (days < 30) {
    const w = Math.floor(days / 7);
    return w === 1 ? "Hace 1 semana" : `Hace ${w} semanas`;
  }
  return fmtDate(iso);
}

/* ───────────────────────── Colores de estado ───────────────────────── */

export const ACCESS_LABEL: Record<string, string> = {
  activo: "Activo",
  vencido: "Vencido",
  pausado: "Pausado",
  extendido: "Extendido",
  prueba: "Prueba",
  cancelado: "Cancelado",
};

export const ACCESS_COLOR: Record<string, string> = {
  activo: "#2ecc71",
  vencido: "#e74c3c",
  pausado: "#f39c12",
  extendido: "#C7A052",
  prueba: "#8e6cc0",
  cancelado: "#e74c3c",
};

export function generalStateColor(state: string): string {
  switch (state) {
    case "En riesgo de abandono":
      return "#e74c3c";
    case "Acceso vencido":
    case "Acceso cancelado":
      return "#e74c3c";
    case "Prueba vencida":
      return "#e67e22";
    case "Inactivo":
      return "#f39c12";
    case "Necesita apoyo":
      return "#f39c12";
    case "Cerca del CIAAC":
      return "#6C0820";
    case "Acceso de prueba":
      return "#8e6cc0";
    case "Eliminación pendiente":
      return "#93A4BF";
    case "Buen avance":
      return "#2ecc71";
    default:
      return "#C7A052"; // "Activo" y otros
  }
}

export const CONTENT_STATUS_COLOR: Record<string, string> = {
  borrador: "#f39c12",
  publicada: "#2ecc71",
  oculta: "#93A4BF",
};

export const CONTENT_STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador",
  publicada: "Publicada",
  oculta: "Oculta",
};

export function scoreColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return "#93A4BF";
  if (score >= 70) return "#2ecc71";
  if (score >= 50) return "#f39c12";
  return "#e74c3c";
}

/** Icono, fondo y tono para eventos de actividad (kind de ActivityEvent). */
export function activityVisual(kind: string): { icon: FPIconName; bg: string; tone: AdminTone } {
  switch (kind) {
    case "quiz":
      return { icon: "help", bg: "rgba(61,93,145,.08)", tone: "info" };
    case "simulador":
      return { icon: "sim", bg: "rgba(108,8,32,.08)", tone: "gold" };
    case "flashcards":
      return { icon: "cards", bg: "rgba(90,134,203,.1)", tone: "violet" };
    case "clase":
      return { icon: "play", bg: "rgba(90,134,203,.1)", tone: "info" };
    case "tema":
      return { icon: "book", bg: "rgba(61,93,145,.08)", tone: "success" };
    case "bitacora":
      return { icon: "doc", bg: "rgba(243,156,18,.1)", tone: "warning" };
    case "biblioteca":
      return { icon: "library", bg: "rgba(61,93,145,.08)", tone: "info" };
    case "compass":
      return { icon: "compass", bg: "rgba(108,8,32,.08)", tone: "gold" };
    case "aon":
      return { icon: "brain", bg: "rgba(108,8,32,.08)", tone: "violet" };
    case "ingles":
    case "rtari":
      return { icon: "radio", bg: "rgba(61,93,145,.08)", tone: "info" };
    case "pathy_session":
    case "yaris":
      return { icon: "chat", bg: "rgba(108,8,32,.08)", tone: "gold" };
    case "login":
      return { icon: "user", bg: "rgba(141,161,190,.12)", tone: "neutral" };
    default:
      return { icon: "bolt", bg: "rgba(61,93,145,.08)", tone: "neutral" };
  }
}
