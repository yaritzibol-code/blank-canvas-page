/** Panel Admin — Analítica general (PRD 9.11): uso, avance y desempeño global. */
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
  Timeline,
} from "@/components/admin/ui";
import { BarList, DayBars } from "@/components/admin/ui-extra-ops";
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
  cloudEnabled,
  getActivity,
  getReports,
  getUsers,
  globalAnalytics,
  useStore,
  useStoreVersion,
} from "@/lib/store";

export const Route = createFileRoute("/admin/analitica")({
  component: AdminAnaliticaPage,
  head: () => ({
    meta: [
      { title: "Analítica general | Panel admin FlightPath" },
      { name: "description", content: "Uso, avance y desempeño de los estudiantes de FlightPath." },
    ],
  }),
});

const TREND_DAYS = 30;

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

  const demo = !cloudEnabled();
  const activePct = percent(counters.activeWeek, counters.students) ?? 0;
  const inactivos = Math.max(counters.students - counters.activeWeek, 0);
  const totalUso = g.usoHerramientas.reduce((s, h) => s + h.count, 0);
  const peakPeople = Math.max(0, ...trend.people.map((b) => b.value));

  return (
    <AdminShell
      title="Analítica general"
      active="analitica"
      maxWidth={1240}
      description="Cómo estudian los alumnos: cuántos están activos, qué herramientas usan, en qué materias fallan más y qué contenido reportan. Sin cuentas admin ni bajas pendientes."
      actions={
        <>
          <Link to="/admin/activity-ratio" className={buttonClass("secondary")}>
            Activity Ratio
          </Link>
          <Link to="/admin/estudiantes" className={buttonClass("primary")}>
            Ver estudiantes
          </Link>
        </>
      }
    >
      <div className="adm-stack-lg">
        {demo && (
          <Notice tone="info" title="Modo demo">
            Las cifras salen de los datos locales de esta demostración, no de la base real.
          </Notice>
        )}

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
          subtitle={`Eventos registrados por día en los últimos ${TREND_DAYS} días (cuestionarios, simuladores, clases, flashcards…).`}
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

        {/* ───────── Desempeño ───────── */}
        <Section
          eyebrow="Desempeño académico"
          title="Dónde reforzar"
          description="Calculado con los datos cargados en el panel, sin admins."
        >
          <div className="adm-grid-2">
            <Panel
              icon="book"
              title="Desempeño por materia"
              subtitle="Promedio de acierto por alumno, de la materia más fallada a la más dominada."
            >
              {g.materias.length === 0 ? (
                <EmptyState
                  compact
                  icon="book"
                  title="Aún sin datos suficientes"
                  text="Aparecerán cuando haya cuestionarios o simuladores."
                />
              ) : (
                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 11 }}>
                  {g.materias.map((m, i) => (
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
                      <Meter value={m.avg} tone={scoreTone(m.avg)} label={`Acierto en ${m.name}`} />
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
                <Meter value={g.avgCourseProgress} tone="info" label="Avance promedio del curso" />
              </Panel>
            </div>
          </div>
        </Section>

        {/* ───────── Volumen ───────── */}
        <Section eyebrow="Volumen" title="Qué se ha estudiado" description="Totales acumulados.">
          <KpiGrid compact>
            <KpiTile
              compact
              icon="help"
              tone="info"
              label="Preguntas respondidas"
              value={g.answered.toLocaleString("es-MX")}
            />
            <KpiTile
              compact
              icon="cards"
              tone="info"
              label="Cuestionarios"
              value={g.quizCount.toLocaleString("es-MX")}
            />
            <KpiTile
              compact
              icon="sim"
              tone="violet"
              label="Simuladores"
              value={g.simCount.toLocaleString("es-MX")}
            />
            <KpiTile
              compact
              icon="map"
              tone="gold"
              label="Learning Paths completados"
              value={g.temasDone.toLocaleString("es-MX")}
            />
            <KpiTile
              compact
              icon="play"
              tone="neutral"
              label="Clases vistas"
              value={g.clasesVistas.toLocaleString("es-MX")}
            />
            <KpiTile
              compact
              icon="brain"
              tone="neutral"
              label="Flashcards repasadas"
              value={g.flashRepasadas.toLocaleString("es-MX")}
            />
          </KpiGrid>
        </Section>

        {/* ───────── Reportes de contenido ───────── */}
        <Panel
          icon="alert"
          iconTone={g.preguntasReportadas > 0 ? "danger" : "success"}
          title="Preguntas y contenido reportado"
          subtitle="Lo que los alumnos marcaron como pregunta mal redactada, respuesta o explicación incorrecta."
          actions={
            <>
              {g.preguntasReportadas > 0 && (
                <Pill tone="danger" size="sm">
                  <span className="adm-num">{g.preguntasReportadas}</span>{" "}
                  {g.preguntasReportadas === 1 ? "reporte" : "reportes"}
                </Pill>
              )}
              <Link to="/admin/soporte" className="adm-link" style={{ fontSize: 12 }}>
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
