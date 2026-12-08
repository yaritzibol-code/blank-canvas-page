/**
 * Panel Admin — Analítica › Estudio (antes "Analítica general", PRD 9.11): uso,
 * avance y desempeño global. Desde la fase 5 integra las métricas calculadas en
 * la base (`adminResumen`, antes un bloque aparte) como una segunda fuente de
 * la sección "Qué se ha estudiado y dónde reforzar".
 */
import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminShell, timeAgo } from "@/components/admin/AdminShell";
import {
  buttonClass,
  EmptyState,
  KpiGrid,
  KpiTile,
  Meter,
  Notice,
  Panel,
  Pill,
  Section,
  Segmented,
  Timeline,
  useLocalPref,
} from "@/components/admin/ui";
import { BarList, DayBars } from "@/components/admin/ui-extra-ops";
import { materiaNombre, useEstudioBaseReal } from "@/components/admin/EstudioBaseReal";
import { computeStudentCounters } from "@/lib/admin/student-status";
import {
  countByDay,
  cumulative,
  scoreTone,
  sumSeries,
  uniqueByDay,
} from "@/lib/admin/admin-presentation";
import { percent } from "@/lib/admin/ops-presentation";
import {
  getActivity,
  getReports,
  getUsers,
  globalAnalytics,
  useStore,
  useStoreVersion,
} from "@/lib/store";

export const Route = createFileRoute("/admin/analitica/")({
  component: AdminAnaliticaPage,
  head: () => ({
    meta: [
      { title: "Estudio | Panel admin FlightPath" },
      { name: "description", content: "Uso, avance y desempeño de los estudiantes de FlightPath." },
    ],
  }),
});

const TREND_DAYS = 30;

type Fuente = "panel" | "base";

function AdminAnaliticaPage() {
  const version = useStoreVersion();
  const g = useStore(globalAnalytics);
  const reportadas = useStore(() =>
    getReports()
      .filter((r) => /pregunta|respuesta|explicaci/i.test(r.tipo))
      .slice(0, 6),
  );
  // Mismos contadores que Resumen y Estudiantes (sin admins ni duplicados,
  // días calendario de CDMX). Antes esta pantalla usaba otra cuenta (7×24 h)
  // y podía no cuadrar con el Resumen.
  const counters = useMemo(
    () => computeStudentCounters(getUsers(), null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );

  // Series diarias (solo presentación sobre los mismos datos del store).
  const trend = useMemo(() => {
    const now = Date.now();
    const seen = new Set<string>();
    const students = getUsers().filter(
      (u) => u.role === "student" && !u.deactivatedAt && !seen.has(u.id) && seen.add(u.id),
    );
    const ids = new Set(students.map((u) => u.id));
    const activity = getActivity().filter((a) => ids.has(a.userId));
    const events = countByDay(
      activity.map((a) => a.date),
      TREND_DAYS,
      now,
    );
    const people = uniqueByDay(activity, TREND_DAYS, now);
    const signups = countByDay(
      students.map((u) => u.createdAt),
      TREND_DAYS,
      now,
    );
    const accounts = cumulative(signups, Math.max(0, students.length - sumSeries(signups)));
    return { events, people, accounts };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const activePct = percent(counters.activeWeek, counters.students) ?? 0;
  const inactivos = Math.max(counters.students - counters.activeWeek, 0);
  const totalUso = g.usoHerramientas.reduce((s, h) => s + h.count, 0);
  const peakPeople = Math.max(0, ...trend.people.map((b) => b.value));

  // Segunda fuente: la base de datos (antes bloque "Calculado en la base de datos").
  const base = useEstudioBaseReal();
  const [fuentePref, setFuente] = useLocalPref<Fuente>("fp_admin_estudio_fuente", "panel");
  const baseDisponible = base.cloud && !base.error;
  const fuente: Fuente = baseDisponible ? fuentePref : "panel";
  const real = fuente === "base" ? base.real : null;
  const num = (n: number | undefined | null) =>
    n === undefined || n === null ? "—" : n.toLocaleString("es-MX");
  const materias =
    fuente === "base"
      ? (real?.weakest_materias ?? []).map((m) => ({ name: materiaNombre(m.name), avg: m.avg }))
      : g.materias;

  return (
    <AdminShell
      title="Estudio"
      active="analitica"
      maxWidth={1240}
      description="Cómo estudian los alumnos: cuántos están activos, qué herramientas usan, en qué materias fallan más y qué contenido reportan. Sin cuentas admin ni bajas pendientes. Cuando hay base de datos, la sección de desempeño puede leerse también desde la base (todas las cuentas)."
      actions={
        <Link to="/admin/estudiantes" className={buttonClass("primary")}>
          Ver estudiantes
        </Link>
      }
    >
      <div className="adm-stack-lg">
        {/* ───────── KPIs principales ───────── */}
        <KpiGrid>
          <KpiTile
            icon="users"
            tone="info"
            label="Estudiantes"
            value={counters.students.toLocaleString("es-MX")}
            trend={{ value: counters.newWeek, label: "en 7 días" }}
            hint={`Sin admins${counters.deactivated ? ` ni ${counters.deactivated} baja(s) pendiente(s)` : ""}`}
            spark={trend.accounts.map((b) => b.value)}
            sparkLabel={`Cuentas de estudiante en los últimos ${TREND_DAYS} días`}
            to="/admin/estudiantes"
          />
          <KpiTile
            icon="bolt"
            tone="success"
            label="Activos (7 días)"
            value={counters.activeWeek.toLocaleString("es-MX")}
            unit={`${activePct}%`}
            hint={`${inactivos.toLocaleString("es-MX")} inactivos · último acceso, hora CDMX`}
            spark={trend.people.map((b) => b.value)}
            sparkLabel={`Estudiantes con actividad por día, últimos ${TREND_DAYS} días`}
          />
          <KpiTile
            icon="target"
            tone={g.avgScore !== null ? scoreTone(g.avgScore) : "neutral"}
            label="Acierto global"
            value={g.avgScore !== null ? `${g.avgScore}%` : "—"}
            hint="Cuestionarios y simuladores, todas las respuestas"
          />
          <KpiTile
            icon="gauge"
            tone="gold"
            label="Preparación estimada"
            value={g.avgReadiness !== null ? `${g.avgReadiness}%` : "—"}
            hint="Promedio de quienes ya tienen estimación"
          />
        </KpiGrid>

        {/* ───────── Tendencia ───────── */}
        <Panel
          icon="stats"
          title="Actividad de estudio"
          subtitle={`Eventos por día, últimos ${TREND_DAYS} días.`}
          help={`Eventos registrados por día en los últimos ${TREND_DAYS} días (cuestionarios, simuladores, clases, flashcards…).`}
        >
          <div className="adm-stack">
            <DayBars
              label={`Eventos de estudio por día, últimos ${TREND_DAYS} días`}
              points={trend.events}
              tone="gold"
              height={130}
              empty="Aún no hay actividad registrada"
            />
            <KpiGrid compact>
              <KpiTile
                compact
                icon="calendar"
                tone="gold"
                label="Eventos (7 días)"
                value={g.actividad7d.toLocaleString("es-MX")}
              />
              <KpiTile
                compact
                icon="clock"
                tone="neutral"
                label="Eventos (30 días)"
                value={g.actividad30d.toLocaleString("es-MX")}
              />
              <KpiTile
                compact
                icon="users"
                tone="success"
                label="Pico de alumnos en un día"
                value={peakPeople.toLocaleString("es-MX")}
                hint={`Últimos ${TREND_DAYS} días`}
              />
              <KpiTile
                compact
                icon="spark"
                tone="info"
                label="Nuevos registros (7 días)"
                value={counters.newWeek.toLocaleString("es-MX")}
              />
            </KpiGrid>
          </div>
        </Panel>

        {/* ───────── Desempeño y volumen (panel o base de datos) ───────── */}
        <Section
          eyebrow="Desempeño académico"
          title="Qué se ha estudiado y dónde reforzar"
          description={
            fuente === "base"
              ? "Calculado en la base de datos, todas las cuentas."
              : "Calculado con los datos del panel, sin admins."
          }
          help={
            <>
              <strong>Datos del panel</strong>: lo cargado en el panel, sin admins; incluye todas
              las materias, Learning Paths, clases y flashcards. <strong>Base de datos</strong>:
              sale directo de la base (todas las cuentas de estudiante); el acierto promedio es de
              cuestionarios, promediado por alumno, y la lista por materia muestra las de menor
              desempeño. Learning Paths, clases, flashcards, uso de herramientas y avance solo
              existen en los datos del panel.
            </>
          }
          actions={
            baseDisponible ? (
              <Segmented<Fuente>
                label="Fuente de las cifras"
                value={fuente}
                onChange={setFuente}
                options={[
                  { value: "panel", label: "Datos del panel" },
                  { value: "base", label: "Base de datos" },
                ]}
              />
            ) : undefined
          }
        >
          <div className="adm-stack">
            {base.cloud && base.error && (
              <Notice tone="warn" title="Métricas académicas de la base sin conexión">
                No se pudieron leer de la base ({base.error}). Las cifras de esta pantalla se
                calculan con los datos cargados en el panel.
              </Notice>
            )}

            {/* Volumen */}
            <KpiGrid compact>
              <KpiTile
                compact
                icon="help"
                tone="info"
                label={fuente === "base" ? "Reactivos respondidos" : "Preguntas respondidas"}
                value={fuente === "base" ? num(real?.answered) : num(g.answered)}
              />
              <KpiTile
                compact
                icon="cards"
                tone="info"
                label="Cuestionarios"
                value={fuente === "base" ? num(real?.quiz_count) : num(g.quizCount)}
              />
              <KpiTile
                compact
                icon="sim"
                tone="violet"
                label="Simuladores"
                value={fuente === "base" ? num(real?.sim_count) : num(g.simCount)}
              />
              {fuente === "base" && (
                <KpiTile
                  compact
                  icon="target"
                  tone="gold"
                  label="Acierto promedio"
                  value={real ? `${real.avg_score}%` : "—"}
                  hint="Cuestionarios, promedio por alumno"
                />
              )}
              <KpiTile
                compact
                icon="map"
                tone="gold"
                label="Learning Paths completados"
                value={num(g.temasDone)}
                hint={fuente === "base" ? "Datos del panel" : undefined}
              />
              <KpiTile
                compact
                icon="play"
                tone="neutral"
                label="Clases vistas"
                value={num(g.clasesVistas)}
                hint={fuente === "base" ? "Datos del panel" : undefined}
              />
              <KpiTile
                compact
                icon="brain"
                tone="neutral"
                label="Flashcards repasadas"
                value={num(g.flashRepasadas)}
                hint={fuente === "base" ? "Datos del panel" : undefined}
              />
            </KpiGrid>

            <div className="adm-grid-2">
              <Panel
                icon="book"
                title={fuente === "base" ? "Materias con menor desempeño" : "Desempeño por materia"}
                subtitle="De la más fallada a la más dominada."
                help={
                  fuente === "base"
                    ? "Calculado en la base: las materias con menor acierto promedio."
                    : "Promedio de acierto por alumno, de la materia más fallada a la más dominada."
                }
              >
                {fuente === "base" && !real ? (
                  <EmptyState compact icon="book" title="Consultando la base…" />
                ) : materias.length === 0 ? (
                  <EmptyState
                    compact
                    icon="book"
                    title="Aún sin datos suficientes"
                    text="Aparecerán cuando haya cuestionarios o simuladores."
                  />
                ) : (
                  <ol
                    style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 11 }}
                  >
                    {materias.map((m, i) => (
                      <li
                        key={m.name}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "24px minmax(0,1fr) minmax(110px, 42%)",
                          gap: 10,
                          alignItems: "center",
                        }}
                      >
                        <span className="adm-num adm-muted" style={{ fontSize: 11 }}>
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span
                          className="adm-truncate"
                          style={{ color: "var(--adm-text)", fontSize: 13 }}
                          title={m.name}
                        >
                          {m.name}
                        </span>
                        <Meter
                          value={m.avg}
                          tone={scoreTone(m.avg)}
                          label={`Acierto en ${m.name}`}
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>

              <div className="adm-stack">
                <Panel
                  icon="gauge"
                  title="Uso de herramientas"
                  subtitle="Eventos por herramienta, de todos los tiempos."
                >
                  {totalUso === 0 ? (
                    <EmptyState compact icon="gauge" title="Sin uso registrado todavía" />
                  ) : (
                    <BarList
                      label="Uso de herramientas de estudio"
                      rows={g.usoHerramientas.map((h) => ({
                        key: h.kind,
                        label: h.label,
                        value: h.count,
                        aside: `${percent(h.count, totalUso) ?? 0}%`,
                        tone: h.count === 0 ? "neutral" : "gold",
                      }))}
                    />
                  )}
                </Panel>

                <Panel
                  icon="chart"
                  title="Avance del curso"
                  subtitle="Promedio de todos los alumnos."
                >
                  <Meter
                    value={g.avgCourseProgress}
                    tone="info"
                    label="Avance promedio del curso"
                  />
                </Panel>
              </div>
            </div>
          </div>
        </Section>

        {/* ───────── Reportes de contenido ───────── */}
        <Panel
          icon="alert"
          iconTone={g.preguntasReportadas > 0 ? "danger" : "success"}
          title="Preguntas y contenido reportado"
          subtitle="Lo que marcaron los alumnos."
          help="Lo que los alumnos marcaron como pregunta mal redactada, respuesta o explicación incorrecta."
          actions={
            <>
              {g.preguntasReportadas > 0 && (
                <Pill tone="danger" size="sm">
                  <span className="adm-num">{g.preguntasReportadas}</span>{" "}
                  {g.preguntasReportadas === 1 ? "reporte" : "reportes"}
                </Pill>
              )}
              <Link to="/admin/comunicacion" className="adm-link" style={{ fontSize: 12 }}>
                Ver en soporte
              </Link>
            </>
          }
        >
          <Timeline
            empty={
              <EmptyState
                compact
                icon="checkCircle"
                title="Sin reportes de contenido"
                text="Todo en orden."
              />
            }
            items={reportadas.map((r) => ({
              id: r.id,
              tone:
                r.estado === "pendiente"
                  ? "danger"
                  : r.estado === "en_proceso"
                    ? "warning"
                    : "neutral",
              title: `${r.tipo} · ${r.seccion}`,
              body: <span style={{ overflowWrap: "anywhere" }}>{r.mensaje}</span>,
              meta: r.userName,
              time: timeAgo(r.fecha),
            }))}
          />
        </Panel>
      </div>
    </AdminShell>
  );
}
