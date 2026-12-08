/**
 * Auditoría de un solo estudiante, para incrustar en su perfil admin.
 *
 * Replica lo que muestran `/admin/auditoria` y `/admin/yaris-chats`, pero
 * filtrado a un `userId`: cuestionarios y simuladores respondidos (CIAAC por
 * materia, Línea Aérea por manual y capítulo, con detalle pregunta por
 * pregunta) y la bitácora de conversaciones con Yaris.
 */
import { useCallback, useEffect, useState } from "react";
import {
  adminAttemptsAudit,
  adminYarisLogs,
  adminYarisUsage,
  type AuditAttempt,
  type YarisLogRow,
  type YarisUsageSummary,
} from "@/lib/audit.functions";
import { adminRtariGrabaciones, type AdminRtariGrabacion } from "@/lib/admin.functions";
import { cloudEnabled } from "@/lib/store/cloud";
import {
  DataTable,
  EmptyState,
  ErrorState,
  KpiGrid,
  KpiTile,
  Notice,
  Panel,
  Pill,
  SearchInput,
  Segmented,
  SkeletonRows,
  TabPanel,
  Tabs,
  buttonClass,
  type Column,
} from "./ui";
import {
  agrupar,
  attemptTitle,
  AttemptDrawer,
  BucketBars,
  fechaCompacta,
  fechaHora,
  PERIOD_OPTIONS,
  PERIOD_TEXT,
  ScoreCell,
  TrackPill,
  useDemoMode,
  YarisTags,
  YarisThread,
  type PeriodValue,
} from "./ui-extra-audit";

/* ─────────────────────────── Cuestionarios ─────────────────────────── */

function Cuestionarios({
  userId,
  days,
  period,
}: {
  userId: string;
  days: number;
  period: PeriodValue;
}) {
  const [rows, setRows] = useState<AuditAttempt[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    if (!cloudEnabled()) {
      setRows([]);
      setCargando(false);
      return;
    }
    try {
      const res = await adminAttemptsAudit({ data: { days, userId, limit: 300 } });
      if ("error" in res) setError(res.error);
      else setRows(res.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron leer los intentos.");
    }
    setCargando(false);
  }, [days, userId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const todas = rows.flatMap((r) => r.answers);
  const ciaac = agrupar(todas, "ciaac");
  const la = agrupar(todas, "la");
  const selected = abierto ? (rows.find((r) => r.id === abierto) ?? null) : null;

  if (error)
    return (
      <ErrorState
        title="No se pudieron leer los intentos"
        detail={error}
        onRetry={() => void cargar()}
      />
    );
  if (cargando) return <SkeletonRows rows={4} />;
  if (rows.length === 0)
    return (
      <EmptyState
        icon="doc"
        title="Sin cuestionarios ni simuladores"
        text={`No respondió ninguno en ${PERIOD_TEXT[period]}.`}
      />
    );

  const columns: Column<AuditAttempt>[] = [
    {
      key: "intento",
      header: "Intento",
      cell: (r) => (
        <span style={{ display: "block", maxWidth: 300 }}>
          <span className="adm-cell-title" style={{ fontWeight: 600 }} title={attemptTitle(r)}>
            {attemptTitle(r)}
          </span>
          <span className="adm-cell-sub">{r.answers.length} respuestas</span>
        </span>
      ),
    },
    { key: "ruta", header: "Ruta", cell: (r) => <TrackPill track={r.track} /> },
    {
      key: "fecha",
      header: "Fecha",
      cell: (r) => (
        <span className="adm-num" title={fechaHora(r.date)}>
          {fechaCompacta(r.date)}
        </span>
      ),
    },
    {
      key: "resultado",
      header: "Resultado",
      width: 170,
      cell: (r) => <ScoreCell correct={r.correct} total={r.total} pct={r.pct} />,
    },
  ];

  return (
    <div className="adm-stack">
      <div className="adm-grid-2">
        <Panel tone="flat" icon="book" iconTone="gold" title="CIAAC · por materia">
          <BucketBars buckets={ciaac} empty="Sin respuestas de CIAAC" />
        </Panel>
        <Panel tone="flat" icon="plane" iconTone="violet" title="Línea Aérea · por capítulo">
          <BucketBars buckets={la} empty="Sin respuestas de Línea Aérea" />
        </Panel>
      </div>
      <div className="adm-result-line">
        <span>
          <strong>{rows.length}</strong> intentos · <strong>{todas.length}</strong> respuestas
          auditables
        </span>
      </div>
      <DataTable
        caption="Intentos del estudiante"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        sort={{ key: "fecha", dir: "desc" }}
        onRowClick={(r) => setAbierto(r.id)}
        rowLabel={(r) => `Ver respuestas de ${attemptTitle(r)}`}
        selectedKey={abierto}
        minWidth={620}
        maxHeight="60vh"
        renderCard={(r) => (
          <>
            <div className="adm-card-row-head">
              <span className="adm-cell-title" style={{ whiteSpace: "normal" }}>
                {attemptTitle(r)}
              </span>
              <span className="adm-num" style={{ fontSize: 11.5 }}>
                {fechaCompacta(r.date)}
              </span>
            </div>
            <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
              <TrackPill track={r.track} />
              <span style={{ flex: "1 1 140px" }}>
                <ScoreCell correct={r.correct} total={r.total} pct={r.pct} />
              </span>
            </div>
          </>
        )}
      />
      <AttemptDrawer attempt={selected} onClose={() => setAbierto(null)} showStudent={false} />
    </div>
  );
}

/* ───────────────────────── Conversaciones ───────────────────────── */

/** Resumen de en qué usó Yaris la estudiante durante el periodo. */
function ResumenYaris({ userId, days }: { userId: string; days: number }) {
  const [sum, setSum] = useState<YarisUsageSummary | null>(null);

  useEffect(() => {
    let vivo = true;
    if (!cloudEnabled()) return;
    void adminYarisUsage({ data: { userId, days } })
      .then((res) => {
        if (vivo && !("error" in res)) setSum(res);
      })
      .catch(() => {
        /* el resumen es opcional: sin él se muestra solo la bitácora */
      });
    return () => {
      vivo = false;
    };
  }, [userId, days]);

  if (!sum) return null;

  return (
    <div className="adm-stack" style={{ gap: 10 }}>
      <KpiGrid compact>
        <KpiTile compact icon="chat" tone="gold" label="Intercambios" value={sum.conversaciones} />
        <KpiTile compact icon="bolt" tone="info" label="Llamadas al modelo" value={sum.llamadas} />
        <KpiTile
          compact
          icon="lightbulb"
          tone="gold"
          label="Modo socrático"
          value={sum.socratico}
        />
        <KpiTile
          compact
          icon="stats"
          tone="neutral"
          label="Tokens"
          value={sum.tokens.toLocaleString("es-MX")}
        />
        <KpiTile
          compact
          icon="alert"
          tone={sum.errores > 0 ? "danger" : "success"}
          label="Errores"
          value={sum.errores}
        />
        <KpiTile
          compact
          icon="clock"
          tone="neutral"
          label="Último uso"
          value={
            <span style={{ fontSize: 15 }}>{sum.ultimo ? fechaCompacta(sum.ultimo) : "—"}</span>
          }
          title={sum.ultimo ? fechaHora(sum.ultimo) : undefined}
        />
      </KpiGrid>
      {sum.porSeccion.length > 0 && (
        <div className="adm-toolbar-row" style={{ gap: 6 }} aria-label="Uso por sección">
          {sum.porSeccion.map((s) => (
            <Pill key={s.seccion} size="sm" tone="neutral">
              {s.seccion} · <span className="adm-num">{s.total}</span>
            </Pill>
          ))}
        </div>
      )}
      {sum.sinTranscripcion > 0 && (
        <p className="adm-muted" style={{ fontSize: 12.5 }}>
          {sum.sinTranscripcion} usos de IA sin transcripción (anteriores a la bitácora o de
          análisis de Pathy).
        </p>
      )}
    </div>
  );
}

/** Todo el historial cabe en esta ventana (la bitácora empezó mucho después). */
const HISTORIAL_DIAS = 3650;
const PAGINA = 100;

/**
 * Historial completo de conversaciones de la estudiante con Yaris, del más
 * reciente al más antiguo, en páginas de 100 con "Cargar más". Solo admins:
 * `adminYarisLogs` valida el rol en el servidor.
 */
function Conversaciones({ userId }: { userId: string }) {
  const [rows, setRows] = useState<YarisLogRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [hayMas, setHayMas] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [consulta, setConsulta] = useState("");

  // Busca al dejar de teclear, sin disparar una consulta por letra.
  useEffect(() => {
    const t = window.setTimeout(() => setConsulta(buscar.trim()), 350);
    return () => window.clearTimeout(t);
  }, [buscar]);

  const pedir = useCallback(
    (before?: string) =>
      adminYarisLogs({
        data: { days: HISTORIAL_DIAS, userId, query: consulta, limit: PAGINA, before },
      }),
    [userId, consulta],
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    if (!cloudEnabled()) {
      setRows([]);
      setHayMas(false);
      setCargando(false);
      return;
    }
    try {
      const res = await pedir();
      if ("error" in res) setError(res.error);
      else {
        setRows(res.rows);
        setHayMas(res.rows.length === PAGINA);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer la bitácora.");
    }
    setCargando(false);
  }, [pedir]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cargarMas = async () => {
    const ultimo = rows[rows.length - 1];
    if (!ultimo || cargandoMas) return;
    setCargandoMas(true);
    try {
      const res = await pedir(ultimo.created_at);
      if ("error" in res) setError(res.error);
      else {
        setRows((prev) => {
          const vistos = new Set(prev.map((r) => r.id));
          return [...prev, ...res.rows.filter((r) => !vistos.has(r.id))];
        });
        setHayMas(res.rows.length === PAGINA);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer la bitácora.");
    }
    setCargandoMas(false);
  };

  if (error)
    return (
      <ErrorState
        title="No se pudo leer la bitácora"
        detail={error}
        onRetry={() => void cargar()}
      />
    );

  return (
    <div className="adm-stack">
      <ResumenYaris userId={userId} days={HISTORIAL_DIAS} />
      <SearchInput
        value={buscar}
        onChange={setBuscar}
        shortcut={false}
        label="Buscar en las conversaciones"
        placeholder="Buscar en preguntas y respuestas…"
      />
      {cargando ? (
        <SkeletonRows rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="chat"
          title={consulta ? "Sin coincidencias" : "Sin conversaciones con Yaris"}
          text={
            consulta
              ? `Ningún intercambio contiene «${consulta}».`
              : "Esta estudiante todavía no ha platicado con Yaris."
          }
        />
      ) : (
        <>
          <div className="adm-result-line">
            <span>
              <strong>{rows.length}</strong>
              {hayMas ? "+" : ""} intercambios · historial completo, del más reciente al más antiguo
            </span>
          </div>
          <div className="adm-stack" style={{ gap: 12 }}>
            {rows.map((r) => (
              <Panel
                key={r.id}
                tone="flat"
                as="article"
                title={
                  <span className="adm-num" style={{ fontSize: 13 }}>
                    {fechaHora(r.created_at)}
                  </span>
                }
                actions={
                  <span className="adm-toolbar-row" style={{ gap: 5 }}>
                    {r.seccion && (
                      <Pill size="sm" tone="neutral">
                        {r.seccion}
                      </Pill>
                    )}
                    <YarisTags row={r} />
                  </span>
                }
              >
                <YarisThread row={r} clamp />
                <div className="adm-card-row-meta" style={{ marginTop: 12 }}>
                  <span className="adm-num">
                    {(r.tokens_in + r.tokens_out).toLocaleString("es-MX")} tokens
                  </span>
                  <span className="adm-num">{Math.round(r.latency_ms / 100) / 10} s</span>
                </div>
                {r.question_text && (
                  <details style={{ marginTop: 10 }}>
                    <summary className="adm-link" style={{ cursor: "pointer", fontSize: 12.5 }}>
                      Reactivo en contexto
                    </summary>
                    <div className="adm-yc-context" style={{ marginTop: 8 }}>
                      {r.question_text}
                    </div>
                  </details>
                )}
              </Panel>
            ))}
          </div>
          {hayMas ? (
            <button
              type="button"
              className={buttonClass("secondary", "md")}
              style={{ alignSelf: "center" }}
              onClick={() => void cargarMas()}
              disabled={cargandoMas}
            >
              {cargandoMas ? "Cargando…" : "Cargar más antiguas"}
            </button>
          ) : (
            <p className="adm-muted" style={{ fontSize: 12.5, textAlign: "center" }}>
              Inicio del historial.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ── Entrevistas RTARI: minutos, costo y audio para escuchar ── */

function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = Math.round(total % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function EntrevistasRtari({ userId }: { userId: string }) {
  const [filas, setFilas] = useState<AdminRtariGrabacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    setCargando(true);
    if (!cloudEnabled()) {
      setFilas([]);
      setCargando(false);
      return;
    }
    void adminRtariGrabaciones({ data: { userId } })
      .then((r) => {
        if (cancel) return;
        if ("error" in r) setError(r.error);
        else {
          setFilas(r);
          setError(null);
        }
        setCargando(false);
      })
      .catch((e: unknown) => {
        if (cancel) return;
        setError(e instanceof Error ? e.message : "No se pudieron leer las entrevistas.");
        setCargando(false);
      });
    return () => {
      cancel = true;
    };
  }, [userId]);

  if (cargando) return <SkeletonRows rows={3} />;
  if (error) return <ErrorState title="No se pudieron leer las entrevistas" detail={error} />;
  if (filas.length === 0)
    return (
      <EmptyState
        icon="audio"
        title="Sin entrevistas RTARI"
        text="Este alumno no ha hecho entrevistas de práctica."
      />
    );

  const minutos = filas.reduce((a, f) => a + f.duration_sec, 0) / 60;
  const costo = filas.reduce((a, f) => a + (f.cost_usd ?? 0), 0);

  return (
    <div className="adm-stack">
      <KpiGrid compact>
        <KpiTile compact icon="audio" tone="gold" label="Entrevistas" value={filas.length} />
        <KpiTile
          compact
          icon="timer"
          tone="info"
          label="Minutos hablados"
          value={minutos.toFixed(1)}
        />
        <KpiTile
          compact
          icon="stats"
          tone="neutral"
          label="Costo real de voz"
          value={costo > 0 ? `US$${costo.toFixed(2)}` : "—"}
          hint={costo > 0 ? undefined : "Sin registro"}
        />
      </KpiGrid>
      <div className="adm-stack" style={{ gap: 12 }}>
        {filas.map((f) => (
          <Panel
            key={f.id}
            tone="flat"
            as="article"
            title={
              <span className="adm-num" style={{ fontSize: 13 }}>
                {new Date(f.created_at).toLocaleString("es-MX")}
              </span>
            }
          >
            <div className="adm-toolbar-row" style={{ gap: 6 }}>
              <Pill size="sm" tone="neutral" icon="timer" mono>
                {mmss(f.duration_sec)}
              </Pill>
              <Pill size="sm" tone="neutral">
                {f.preguntas} preguntas
              </Pill>
              {f.nivel && (
                <Pill size="sm" tone="info">
                  {f.nivel}
                </Pill>
              )}
              {f.voice && (
                <Pill size="sm" tone="neutral">
                  Voz {f.voice}
                </Pill>
              )}
              {f.nivel_global != null && (
                <Pill size="sm" tone="gold">
                  OACI {f.nivel_global}
                </Pill>
              )}
              {f.cost_usd != null && (
                <Pill size="sm" tone="neutral" mono>
                  US${f.cost_usd.toFixed(3)}
                </Pill>
              )}
            </div>
            {f.audio_url ? (
              <audio
                controls
                preload="none"
                src={f.audio_url}
                className="adm-au-audio"
                aria-label="Audio de la entrevista"
              />
            ) : (
              <p className="adm-muted" style={{ fontSize: 12.5, marginTop: 10 }}>
                Sin audio guardado para esta entrevista.
              </p>
            )}
          </Panel>
        ))}
      </div>
    </div>
  );
}

/** Bloque de auditoría (cuestionarios + Yaris + RTARI) para el perfil del estudiante. */
export function StudentAudit({ userId }: { userId: string }) {
  const demo = useDemoMode();
  const [tab, setTab] = useState<"quiz" | "yaris" | "rtari">("quiz");
  const [period, setPeriod] = useState<PeriodValue>("90");
  const days = Number(period);

  return (
    <Panel
      icon="doc"
      title="Auditoría del estudiante"
      subtitle="Cuestionarios respondidos, conversaciones con Yaris y entrevistas RTARI."
      actions={
        tab === "quiz" && (
          <Segmented label="Periodo" value={period} onChange={setPeriod} options={PERIOD_OPTIONS} />
        )
      }
    >
      <div className="adm-stack">
        {demo && (
          <Notice tone="info" title="Modo demo">
            La auditoría se lee de la base real; en esta demostración no hay datos que mostrar.
          </Notice>
        )}
        <Tabs
          idBase="student-audit"
          label="Secciones de la auditoría"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "quiz", label: "Cuestionarios", icon: "doc" },
            { id: "yaris", label: "Conversaciones con Yaris", icon: "chat" },
            { id: "rtari", label: "Entrevistas RTARI", icon: "audio" },
          ]}
        />
        <TabPanel idBase="student-audit" id="quiz" active={tab === "quiz"}>
          <Cuestionarios userId={userId} days={days} period={period} />
        </TabPanel>
        <TabPanel idBase="student-audit" id="yaris" active={tab === "yaris"}>
          <Conversaciones userId={userId} />
        </TabPanel>
        <TabPanel idBase="student-audit" id="rtari" active={tab === "rtari"}>
          <EntrevistasRtari userId={userId} />
        </TabPanel>
      </div>
    </Panel>
  );
}
