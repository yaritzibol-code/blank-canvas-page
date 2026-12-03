/**
 * Piezas compartidas de auditoría del panel admin: barras de desempeño por
 * materia/capítulo, detalle de un intento pregunta por pregunta (en cajón) y
 * el hilo de una conversación con Yaris.
 *
 * Las usan `/admin/auditoria`, `/admin/yaris-chats` y la pestaña Auditoría
 * del perfil (`StudentAudit`). Solo presentación: los datos llegan tal cual
 * de `audit.functions` y las agrupaciones son las mismas de antes.
 */
import "./ui-extra-audit.css";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  adminAttemptQuestions,
  type AuditAnswer,
  type AuditAttempt,
  type AuditQuestion,
  type YarisLogRow,
} from "@/lib/audit.functions";
import { MATERIAS_DEF } from "@/lib/store";
import { cloudEnabled } from "@/lib/store/cloud";
import { LINEA_AEREA_QUIZZES, capLabel } from "@/lib/store/linea-aerea-meta";
import { sanitizeHtml, yarisToHtml } from "@/lib/yaris-format";
import {
  Avatar,
  buttonClass,
  cx,
  DescriptionList,
  Drawer,
  DrawerSection,
  EmptyState,
  ErrorState,
  FilterChip,
  Meter,
  Pill,
  SkeletonRows,
  toneAttrs,
  type AdminTone,
  type SegmentOption,
} from "./ui";

/* ───────────────────────── Datos de presentación ───────────────────────── */

export type PeriodValue = "7" | "30" | "90" | "365";

export const PERIOD_OPTIONS: SegmentOption<PeriodValue>[] = [
  { value: "7", label: "7 d" },
  { value: "30", label: "30 d" },
  { value: "90", label: "90 d" },
  { value: "365", label: "1 año" },
];

export const PERIOD_TEXT: Record<PeriodValue, string> = {
  "7": "los últimos 7 días",
  "30": "los últimos 30 días",
  "90": "los últimos 90 días",
  "365": "el último año",
};

export const TONOS: Record<string, string> = {
  formal: "Formal",
  normal: "Normal",
  amiga: "Amiga Yaris",
};

const noopSubscribe = () => () => {};
/** true sin credenciales de la nube (modo demo local). Seguro en SSR. */
export function useDemoMode(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => !cloudEnabled(),
    () => false,
  );
}

export const materiaName = (slug: string | null | undefined): string =>
  !slug ? "Sin materia" : (MATERIAS_DEF.find((m) => m.slug === slug)?.name ?? slug);

export const fuenteName = (code: string): string =>
  LINEA_AEREA_QUIZZES.find((q) => q.code === code)?.titulo ?? code;

/** "03 dic 26, 14:05" */
export function fechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "14:05" si es de hoy; "3 dic" si no. Para listas densas. */
export function fechaCompacta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const now = new Date();
  if (d.toDateString() === now.toDateString())
    return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "2-digit" } : {}),
  });
}

/** Tono de un % de aciertos con los mismos cortes que la auditoría usaba (80 / 60). */
export function auditTone(pct: number): AdminTone {
  if (pct >= 80) return "success";
  if (pct >= 60) return "warning";
  return "danger";
}

export function locationLabel(a: {
  fuente?: string;
  capitulo?: number;
  capituloTitulo?: string;
  materia: string;
}): string {
  return a.fuente
    ? `${fuenteName(a.fuente)} · ${capLabel(a.fuente)} ${a.capitulo ?? "—"}${a.capituloTitulo ? ` — ${a.capituloTitulo}` : ""}`
    : materiaName(a.materia);
}

export interface Bucket {
  key: string;
  label: string;
  sub?: string;
  correct: number;
  total: number;
}

/** Agrupa las respuestas: CIAAC por materia, Línea Aérea por manual + capítulo. */
export function agrupar(answers: AuditAnswer[], track: "ciaac" | "la"): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const a of answers) {
    const esLA = Boolean(a.fuente);
    if ((track === "la") !== esLA) continue;
    const key = esLA ? `${a.fuente}·${a.capitulo ?? 0}` : a.materia || "sin-materia";
    const label = esLA ? fuenteName(a.fuente!) : materiaName(a.materia);
    const sub = esLA
      ? `${capLabel(a.fuente)} ${a.capitulo ?? "—"}${a.capituloTitulo ? ` — ${a.capituloTitulo}` : ""}`
      : undefined;
    const cur = map.get(key) ?? { key, label, ...(sub ? { sub } : {}), correct: 0, total: 0 };
    cur.total++;
    if (a.selectedIndex === a.correctIndex) cur.correct++;
    map.set(key, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

const pctOf = (correct: number, total: number) =>
  total > 0 ? Math.round((correct * 100) / total) : 0;

/* ───────────────────────── Piezas visuales ───────────────────────── */

export function TrackPill({ track }: { track: AuditAttempt["track"] }) {
  return track === "la" ? (
    <Pill size="sm" tone="violet" icon="plane">
      Línea Aérea
    </Pill>
  ) : track === "mixto" ? (
    <Pill size="sm" tone="info">
      Mixto
    </Pill>
  ) : (
    <Pill size="sm" tone="gold" icon="book">
      CIAAC
    </Pill>
  );
}

/** "18/20 · 90 %" con barra; tono por aciertos. */
export function ScoreCell({
  correct,
  total,
  pct,
}: {
  correct: number;
  total: number;
  pct: number;
}) {
  const tone = auditTone(pct);
  const t = toneAttrs(tone);
  return (
    <span className={cx("adm-au-score", t.className)}>
      <span className="adm-au-score-top">
        <span>
          {correct}/{total}
        </span>
        <strong>{pct}%</strong>
      </span>
      <Meter value={pct} tone={tone} label={`${pct}% de aciertos`} showValue={false} />
    </span>
  );
}

/** Barras de aciertos por materia o capítulo. */
export function BucketBars({ buckets, empty }: { buckets: Bucket[]; empty?: string }) {
  if (buckets.length === 0) return empty ? <EmptyState compact icon="chart" title={empty} /> : null;
  return (
    <ul className="adm-au-bars">
      {buckets.map((b) => {
        const pct = pctOf(b.correct, b.total);
        const tone = auditTone(pct);
        return (
          <li key={b.key} className={cx("adm-au-bar", `adm-tone-${tone}`)}>
            <span className="adm-au-bar-label">
              {b.label}
              {b.sub && <small title={b.sub}>{b.sub}</small>}
            </span>
            <Meter value={pct} tone={tone} label={`${b.label}: ${pct}% de aciertos`} />
            <span className="adm-au-bar-score">
              {b.correct}/{b.total} · <strong>{pct}%</strong>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ───────────────────────── Detalle de un intento ───────────────────────── */

type Outcome = "todas" | "incorrectas" | "blanco" | "correctas";
const outcomeOf = (a: AuditAnswer): Exclude<Outcome, "todas"> =>
  a.selectedIndex < 0 ? "blanco" : a.selectedIndex === a.correctIndex ? "correctas" : "incorrectas";

function AnswerCard({ a, q }: { a: AuditAnswer; q: AuditQuestion | undefined }) {
  const out = outcomeOf(a);
  const tone: AdminTone = out === "blanco" ? "neutral" : out === "correctas" ? "success" : "danger";
  return (
    <li className={cx("adm-au-answer", `adm-tone-${tone}`)}>
      <div className="adm-au-answer-head">
        <Pill
          size="sm"
          tone={tone}
          icon={out === "correctas" ? "check" : out === "blanco" ? "minus" : "close"}
        >
          {out === "blanco" ? "En blanco" : out === "correctas" ? "Correcta" : "Incorrecta"}
        </Pill>
        <span>{locationLabel(a)}</span>
        <span className="adm-au-answer-id">{a.questionId}</span>
      </div>
      <div className="adm-au-answer-q">
        {q?.text ?? <span className="adm-muted">Reactivo no disponible en el banco.</span>}
      </div>
      {q && q.options.length > 0 && (
        <ul className="adm-au-options">
          {q.options.map((opt, oi) => {
            const elegida = oi === a.selectedIndex;
            const correcta = oi === a.correctIndex;
            return (
              <li
                key={oi}
                className={cx(
                  "adm-au-option",
                  correcta && "is-correct",
                  elegida && !correcta && "is-wrong",
                )}
              >
                <span className="adm-au-letter" aria-hidden="true">
                  {String.fromCharCode(65 + oi)}
                </span>
                <span>
                  <span className="adm-sr-only">{String.fromCharCode(65 + oi)}. </span>
                  {opt}
                </span>
                {elegida && <span className="adm-au-tag">Respondió</span>}
                {correcta && (
                  <span className="adm-au-tag" style={{ color: "var(--adm-success)" }}>
                    <Icon n="check" size={13} sw={2.2} />
                    <span className="adm-sr-only">Correcta</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** Desempeño y respuestas pregunta por pregunta de un intento (carga los reactivos). */
export function AttemptDetail({ attempt }: { attempt: AuditAttempt }) {
  const [questions, setQuestions] = useState<Record<string, AuditQuestion> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [show, setShow] = useState<Outcome>("todas");

  useEffect(() => {
    let vivo = true;
    setQuestions(null);
    setError(null);
    void (async () => {
      try {
        const res = await adminAttemptQuestions({
          data: { ids: attempt.answers.map((a) => a.questionId) },
        });
        if (!vivo) return;
        if ("error" in res) setError(res.error);
        else setQuestions(Object.fromEntries(res.questions.map((q) => [q.id, q])));
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : "No se pudieron leer los reactivos.");
      }
    })();
    return () => {
      vivo = false;
    };
  }, [attempt.id, attempt.answers, retry]);

  const ciaac = agrupar(attempt.answers, "ciaac");
  const la = agrupar(attempt.answers, "la");
  const counts = useMemo(() => {
    const c = { incorrectas: 0, blanco: 0, correctas: 0 };
    for (const a of attempt.answers) c[outcomeOf(a)]++;
    return c;
  }, [attempt.answers]);
  const visibles = attempt.answers
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => show === "todas" || outcomeOf(a) === show);

  return (
    <>
      {ciaac.length > 0 && (
        <DrawerSection title="CIAAC · por materia">
          <BucketBars buckets={ciaac} />
        </DrawerSection>
      )}
      {la.length > 0 && (
        <DrawerSection title="Línea Aérea · por manual y capítulo">
          <BucketBars buckets={la} />
        </DrawerSection>
      )}
      <DrawerSection title={`Respuestas (${attempt.answers.length})`}>
        <div className="adm-toolbar-row" role="group" aria-label="Filtrar respuestas">
          <FilterChip pressed={show === "todas"} onClick={() => setShow("todas")}>
            Todas
          </FilterChip>
          <FilterChip
            pressed={show === "incorrectas"}
            onClick={() => setShow("incorrectas")}
            count={counts.incorrectas}
            tone="danger"
          >
            Incorrectas
          </FilterChip>
          <FilterChip
            pressed={show === "blanco"}
            onClick={() => setShow("blanco")}
            count={counts.blanco}
          >
            En blanco
          </FilterChip>
          <FilterChip
            pressed={show === "correctas"}
            onClick={() => setShow("correctas")}
            count={counts.correctas}
            tone="success"
          >
            Correctas
          </FilterChip>
        </div>
        <div style={{ marginTop: 12 }}>
          {error ? (
            <ErrorState
              title="No se pudieron leer los reactivos"
              detail={error}
              onRetry={() => setRetry((n) => n + 1)}
            />
          ) : !questions ? (
            <SkeletonRows rows={3} />
          ) : visibles.length === 0 ? (
            <EmptyState compact icon="check" title="Ninguna respuesta con ese filtro" />
          ) : (
            <ul className="adm-au-answers">
              {visibles.map(({ a, i }) => (
                <AnswerCard key={`${a.questionId}-${i}`} a={a} q={questions[a.questionId]} />
              ))}
            </ul>
          )}
        </div>
      </DrawerSection>
    </>
  );
}

export function attemptTitle(r: AuditAttempt): string {
  return r.kind === "sim" ? "Simulador" : r.titulo || "Cuestionario";
}

/** Cajón con el resumen y el detalle de un intento. */
export function AttemptDrawer({
  attempt,
  onClose,
  showStudent = true,
}: {
  attempt: AuditAttempt | null;
  onClose: () => void;
  showStudent?: boolean;
}) {
  const r = attempt;
  const nombre = r ? r.nombre || r.email || r.userId.slice(0, 8) : "";
  return (
    <Drawer
      open={!!r}
      onClose={onClose}
      width={720}
      label={r ? `Intento: ${attemptTitle(r)}` : undefined}
      title={
        r && (
          <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
            <span className="adm-eyebrow">
              {r.kind === "sim" ? "Intento de simulador" : "Intento de cuestionario"} ·{" "}
              {fechaHora(r.date)}
            </span>
            <span className="adm-truncate" style={{ display: "block" }}>
              {attemptTitle(r)}
            </span>
          </span>
        )
      }
      footer={
        r &&
        showStudent && (
          <Link
            to="/admin/perfil"
            search={{ id: r.userId }}
            className={buttonClass("secondary")}
            onClick={onClose}
          >
            <Icon n="user" size={16} /> Abrir perfil de {nombre}
          </Link>
        )
      }
    >
      {r && (
        <>
          <DrawerSection title="Resumen">
            <DescriptionList
              min={150}
              items={[
                ...(showStudent
                  ? [
                      {
                        label: "Estudiante",
                        value: (
                          <span className="adm-cell-main">
                            <Avatar name={nombre} size={26} />
                            <span style={{ minWidth: 0 }}>
                              <span className="adm-cell-title">{nombre}</span>
                              {r.email && r.nombre && (
                                <span className="adm-cell-sub">{r.email}</span>
                              )}
                            </span>
                          </span>
                        ),
                      },
                    ]
                  : []),
                { label: "Ruta", value: <TrackPill track={r.track} /> },
                {
                  label: "Resultado",
                  value: <ScoreCell correct={r.correct} total={r.total} pct={r.pct} />,
                },
                {
                  label: "Duración",
                  value:
                    r.durationMin > 0 ? <span className="adm-num">{r.durationMin} min</span> : "—",
                },
              ]}
            />
          </DrawerSection>
          <AttemptDetail attempt={r} />
        </>
      )}
    </Drawer>
  );
}

/* ───────────────────────── Yaris ───────────────────────── */

export function YarisTags({
  row,
  withMateria = true,
}: {
  row: YarisLogRow;
  withMateria?: boolean;
}) {
  return (
    <>
      {withMateria && row.materia && (
        <Pill size="sm" tone="neutral">
          {materiaName(row.materia)}
        </Pill>
      )}
      <Pill size="sm" tone={row.tono === "amiga" ? "violet" : "info"}>
        {TONOS[row.tono ?? "normal"] ?? row.tono}
      </Pill>
      {row.pre_answer && (
        <Pill size="sm" tone="gold" icon="lightbulb">
          Socrático
        </Pill>
      )}
      {!row.success && (
        <Pill size="sm" tone="danger" icon="alert" title={row.error_message ?? undefined}>
          Error
        </Pill>
      )}
    </>
  );
}

/** Hilo de un intercambio: pregunta de la estudiante y respuesta de Yaris. */
export function YarisThread({
  row,
  clamp,
  studentLabel,
}: {
  row: YarisLogRow;
  /** Recorta la respuesta (lista del perfil); el lector la muestra entera. */
  clamp?: boolean;
  studentLabel?: ReactNode;
}) {
  const [full, setFull] = useState(false);
  const long = (row.respuesta ?? "").length > 420;
  return (
    <div className="adm-yc-thread">
      <div>
        <div className="adm-yc-who">
          <Icon n="user" size={12} /> {studentLabel ?? "Estudiante"}
        </div>
        <div className="adm-yc-bubble is-student">{row.pregunta || "—"}</div>
      </div>
      <div>
        <div className="adm-yc-who is-yaris">
          Yaris <Icon n="spark" size={12} />
        </div>
        <div
          className={cx("adm-yc-bubble is-yaris", clamp && long && !full && "is-clamped")}
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(yarisToHtml(row.respuesta || "—")) }}
        />
        {clamp && long && (
          <button
            type="button"
            className={buttonClass("ghost", "sm")}
            style={{ marginTop: 6, marginLeft: "auto", display: "flex" }}
            onClick={() => setFull((v) => !v)}
            aria-expanded={full}
          >
            {full ? "Ver menos" : "Ver respuesta completa"}
          </button>
        )}
      </div>
      {!row.success && row.error_message && (
        <div className="adm-notice adm-tone-danger" role="note">
          <span className="adm-notice-icon" aria-hidden="true">
            <Icon n="alert" size={16} />
          </span>
          <div className="adm-notice-body">
            <strong className="adm-notice-title">La llamada al modelo falló</strong>
            {row.error_message}
          </div>
        </div>
      )}
    </div>
  );
}

export function yarisMetaItems(row: YarisLogRow) {
  return [
    { label: "Fecha", value: <span className="adm-num">{fechaHora(row.created_at)}</span> },
    { label: "Materia", value: materiaName(row.materia) },
    ...(row.seccion ? [{ label: "Sección", value: row.seccion }] : []),
    {
      label: "Tokens",
      value: (
        <span className="adm-num">{(row.tokens_in + row.tokens_out).toLocaleString("es-MX")}</span>
      ),
      hint: `${row.tokens_in.toLocaleString("es-MX")} entrada · ${row.tokens_out.toLocaleString("es-MX")} salida`,
    },
    {
      label: "Latencia",
      value: <span className="adm-num">{Math.round(row.latency_ms / 100) / 10} s</span>,
    },
  ];
}
