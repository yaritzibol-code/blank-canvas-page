/**
 * Panel Admin — Bitácora de conversaciones con Yaris.
 *
 * Lee `yaris_messages`: qué escribió la estudiante, qué contestó Yaris, con
 * qué tono, en qué materia y con qué reactivo en contexto. Sirve para auditar
 * la calidad de las respuestas de la tutora. Lista a la izquierda y lector a
 * la derecha (en móvil el lector se abre en un cajón).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  Avatar,
  Button,
  buttonClass,
  DescriptionList,
  Drawer,
  DrawerSection,
  EmptyState,
  ErrorState,
  FilterChip,
  IconButton,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  SearchInput,
  Segmented,
  SkeletonRows,
} from "@/components/admin/ui";
import {
  fechaCompacta,
  fechaHora,
  PERIOD_OPTIONS,
  PERIOD_TEXT,
  useDemoMode,
  YarisTags,
  YarisThread,
  yarisMetaItems,
  type PeriodValue,
} from "@/components/admin/ui-extra-audit";
import { adminYarisLogs, type YarisLogRow } from "@/lib/audit.functions";
import { cloudEnabled } from "@/lib/store/cloud";

export const Route = createFileRoute("/admin/yaris-chats")({
  component: YarisChatsPage,
});

type Quick = "todos" | "errores" | "socratico";

const NARROW = "(max-width: 1100px)";
function subscribeNarrow(cb: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** true cuando el lector no cabe junto a la lista (se abre en cajón). */
function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

const who = (r: YarisLogRow) => r.nombre || r.email || "Anónimo";

function Reader({
  row,
  onPrev,
  onNext,
}: {
  row: YarisLogRow;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="adm-stack" style={{ gap: 16 }}>
      <div className="adm-card-row-head" style={{ alignItems: "center" }}>
        <span className="adm-cell-main">
          <Avatar name={who(row)} size={38} />
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title" style={{ fontSize: 15 }}>
              {who(row)}
            </span>
            <span className="adm-cell-sub">
              {row.email && row.nombre ? `${row.email} · ` : ""}
              {fechaHora(row.created_at)}
            </span>
          </span>
        </span>
        {(onPrev || onNext) && (
          <span className="adm-btn-row" style={{ gap: 4, flexWrap: "nowrap" }}>
            <IconButton
              icon="chevU"
              size="sm"
              label="Conversación anterior"
              onClick={onPrev}
              disabled={!onPrev}
            />
            <IconButton
              icon="chevD"
              size="sm"
              label="Conversación siguiente"
              onClick={onNext}
              disabled={!onNext}
            />
          </span>
        )}
      </div>
      <div className="adm-toolbar-row" style={{ gap: 6 }}>
        <YarisTags row={row} />
      </div>
      <YarisThread row={row} studentLabel={row.nombre || "Estudiante"} />
      {row.question_text && (
        <div>
          <p className="adm-eyebrow" style={{ marginBottom: 6 }}>
            Reactivo en contexto
          </p>
          <div className="adm-yc-context">{row.question_text}</div>
        </div>
      )}
      <DescriptionList min={130} items={yarisMetaItems(row)} />
      {row.user_id && (
        <Link
          to="/admin/perfil"
          search={{ id: row.user_id }}
          className={buttonClass("secondary", "sm")}
          style={{ justifySelf: "start" }}
        >
          <Icon n="user" size={14} /> Ver perfil de la estudiante
        </Link>
      )}
    </div>
  );
}

function YarisChatsPage() {
  const demo = useDemoMode();
  const narrow = useNarrow();
  const [rows, setRows] = useState<YarisLogRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodValue>("30");
  const [query, setQuery] = useState("");
  const [buscar, setBuscar] = useState("");
  const [quick, setQuick] = useState<Quick>("todos");
  const [selId, setSelId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const days = Number(period);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    if (!cloudEnabled()) {
      setRows([]);
      setCargando(false);
      return;
    }
    try {
      const res = await adminYarisLogs({ data: { days, query: buscar, limit: 300 } });
      if ("error" in res) setError(res.error);
      else setRows(res.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer la bitácora.");
    }
    setCargando(false);
  }, [days, buscar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const visibles = useMemo(
    () =>
      rows.filter((r) =>
        quick === "errores" ? !r.success : quick === "socratico" ? r.pre_answer : true,
      ),
    [rows, quick],
  );
  const errores = useMemo(() => rows.filter((r) => !r.success).length, [rows]);
  const socraticos = useMemo(() => rows.filter((r) => r.pre_answer).length, [rows]);
  const estudiantes = useMemo(
    () => new Set(rows.map((r) => r.user_id ?? r.email ?? r.id)).size,
    [rows],
  );
  const tokens = useMemo(() => rows.reduce((s, r) => s + r.tokens_in + r.tokens_out, 0), [rows]);

  // En escritorio siempre hay una conversación abierta (la primera visible).
  const selIndex = visibles.findIndex((r) => r.id === selId);
  const current = selIndex >= 0 ? visibles[selIndex] : narrow ? null : (visibles[0] ?? null);
  const currentIndex = current ? visibles.indexOf(current) : -1;

  const select = (id: string, focus = false) => {
    setSelId(id);
    if (narrow) setDrawerOpen(true);
    if (focus) itemRefs.current.get(id)?.focus();
  };
  const step = (delta: number, focus = false) => {
    const next = visibles[currentIndex + delta];
    if (next) {
      setSelId(next.id);
      if (focus) itemRefs.current.get(next.id)?.focus();
      itemRefs.current.get(next.id)?.scrollIntoView({ block: "nearest" });
    }
  };
  const onListKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    step(e.key === "ArrowDown" ? 1 : -1, true);
  };

  const applySearch = () => setBuscar(query.trim());
  const filtersActive = buscar !== "" || quick !== "todos";

  return (
    <AdminShell
      title="Conversaciones con Yaris"
      active="yaris_chats"
      maxWidth={1360}
      description="Qué preguntó cada estudiante y qué contestó la tutora, con tono, materia y el reactivo en contexto. Úsala para revisar la calidad de las respuestas."
      actions={
        <Button icon="refresh" onClick={() => void cargar()} loading={cargando && !demo}>
          Actualizar
        </Button>
      }
    >
      <div className="adm-stack">
        {demo && (
          <Notice tone="info" title="Modo demo">
            La bitácora vive en la base real (tabla de mensajes de Yaris). En esta demostración no
            hay conexión, así que no hay conversaciones que leer.
          </Notice>
        )}

        <div className="adm-filter-panel adm-x-fit">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              value={query}
              onChange={(v) => {
                setQuery(v);
                if (!v) setBuscar("");
              }}
              onEnter={applySearch}
              placeholder="Buscar texto en preguntas o respuestas (Enter)"
              label="Buscar en conversaciones"
            />
            <Button variant="primary" icon="search" onClick={applySearch}>
              Buscar
            </Button>
            <Segmented
              label="Periodo"
              value={period}
              onChange={setPeriod}
              options={PERIOD_OPTIONS}
            />
          </div>
          <div className="adm-filter-extra" role="group" aria-label="Filtros rápidos">
            <FilterChip pressed={quick === "todos"} onClick={() => setQuick("todos")}>
              Todas
            </FilterChip>
            <FilterChip
              pressed={quick === "errores"}
              onClick={() => setQuick(quick === "errores" ? "todos" : "errores")}
              count={errores}
              tone="danger"
              icon="alert"
            >
              Con error
            </FilterChip>
            <FilterChip
              pressed={quick === "socratico"}
              onClick={() => setQuick(quick === "socratico" ? "todos" : "socratico")}
              count={socraticos}
              tone="gold"
              icon="lightbulb"
            >
              Modo socrático
            </FilterChip>
          </div>
        </div>

        {error ? (
          <ErrorState
            title="No se pudo leer la bitácora"
            detail={error}
            onRetry={() => void cargar()}
          />
        ) : (
          <>
            <KpiGrid compact>
              <KpiTile
                compact
                icon="chat"
                tone="gold"
                label="Intercambios"
                value={demo ? "—" : cargando ? "…" : rows.length.toLocaleString("es-MX")}
                hint={`En ${PERIOD_TEXT[period]}`}
              />
              <KpiTile
                compact
                icon="users"
                tone="info"
                label="Estudiantes"
                value={demo ? "—" : cargando ? "…" : estudiantes.toLocaleString("es-MX")}
              />
              <KpiTile
                compact
                icon="alert"
                tone={errores > 0 ? "danger" : "success"}
                label="Con error"
                value={demo ? "—" : cargando ? "…" : errores.toLocaleString("es-MX")}
                hint={errores > 0 ? "Llamadas al modelo fallidas" : "Sin fallas"}
              />
              <KpiTile
                compact
                icon="bolt"
                tone="neutral"
                label="Tokens"
                value={demo ? "—" : cargando ? "…" : tokens.toLocaleString("es-MX")}
                hint="Entrada + salida"
              />
            </KpiGrid>

            <div className="adm-result-line">
              <span aria-live="polite">
                <strong>{visibles.length.toLocaleString("es-MX")}</strong> de{" "}
                <strong>{rows.length.toLocaleString("es-MX")}</strong> intercambios
              </span>
              {buscar && (
                <FilterChip
                  onRemove={() => {
                    setQuery("");
                    setBuscar("");
                  }}
                >
                  {`Texto: «${buscar}»`}
                </FilterChip>
              )}
              {filtersActive && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setQuery("");
                    setBuscar("");
                    setQuick("todos");
                  }}
                >
                  Limpiar filtros
                </Button>
              )}
              {!narrow && visibles.length > 1 && (
                <span style={{ marginLeft: "auto" }}>
                  Usa <kbd className="adm-kbd">↑</kbd> <kbd className="adm-kbd">↓</kbd> para
                  recorrer la lista
                </span>
              )}
            </div>

            <div className="adm-yc-layout">
              <Panel body="none" title="Bandeja" icon="chat" subtitle="Más recientes primero.">
                {cargando && !demo ? (
                  <div style={{ padding: "4px 16px 16px" }}>
                    <SkeletonRows rows={6} />
                  </div>
                ) : visibles.length === 0 ? (
                  <div style={{ padding: "0 16px 16px" }}>
                    <EmptyState
                      icon="chat"
                      title={
                        demo
                          ? "Sin conversaciones en modo demo"
                          : filtersActive
                            ? "Nada coincide con la búsqueda"
                            : "Aún no hay conversaciones"
                      }
                      text={
                        demo
                          ? "Conecta la base para leer la bitácora de Yaris."
                          : filtersActive
                            ? "Prueba con otras palabras o quita los filtros."
                            : `No hay intercambios registrados en ${PERIOD_TEXT[period]}.`
                      }
                    />
                  </div>
                ) : (
                  <ul className="adm-yc-list" aria-label="Conversaciones" onKeyDown={onListKey}>
                    {visibles.map((r) => {
                      const on = current?.id === r.id;
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            ref={(el) => {
                              if (el) itemRefs.current.set(r.id, el);
                              else itemRefs.current.delete(r.id);
                            }}
                            className="adm-yc-item"
                            aria-current={on ? "true" : undefined}
                            data-qa="open-row"
                            onClick={() => select(r.id)}
                          >
                            <Avatar name={who(r)} size={32} variant={on ? "gold" : "navy"} />
                            <span style={{ minWidth: 0 }}>
                              <span className="adm-yc-item-top">
                                <span className="adm-yc-item-name">{who(r)}</span>
                                <span className="adm-yc-item-time" title={fechaHora(r.created_at)}>
                                  {fechaCompacta(r.created_at)}
                                </span>
                              </span>
                              <span className="adm-yc-item-preview">{r.pregunta || "—"}</span>
                              <span className="adm-yc-item-tags">
                                <YarisTags row={r} />
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>

              <div className="adm-yc-reader adm-yc-reader-desk">
                <Panel eyebrow="Lector" title={current ? "Conversación" : "Sin selección"}>
                  {current ? (
                    <Reader
                      row={current}
                      onPrev={currentIndex > 0 ? () => step(-1) : undefined}
                      onNext={currentIndex < visibles.length - 1 ? () => step(1) : undefined}
                    />
                  ) : (
                    <EmptyState
                      compact
                      icon="chat"
                      title={cargando && !demo ? "Cargando…" : "Elige una conversación"}
                      text="Aquí verás la pregunta, la respuesta completa de Yaris y sus datos."
                    />
                  )}
                </Panel>
              </div>
            </div>
          </>
        )}
      </div>

      <Drawer
        open={narrow && drawerOpen && !!current}
        onClose={() => setDrawerOpen(false)}
        title="Conversación"
        width={560}
      >
        {current && (
          <DrawerSection title="Intercambio">
            <Reader
              row={current}
              onPrev={currentIndex > 0 ? () => step(-1) : undefined}
              onNext={currentIndex < visibles.length - 1 ? () => step(1) : undefined}
            />
          </DrawerSection>
        )}
      </Drawer>
    </AdminShell>
  );
}
