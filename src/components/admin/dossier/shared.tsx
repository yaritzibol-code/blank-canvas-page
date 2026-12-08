/** Piezas compartidas del expediente: visual por tipo, chips de calificación, fechas. */
import type { FPIconName } from "@/components/ui/fp-icon";
import { Icon } from "@/components/ui/fp-icon";
import {
  attemptTrack,
  fmtSecs,
  fmtWhen,
  type DossierEntry,
  type DossierKind,
  type StudentDossier,
} from "@/lib/admin/dossier";
import type { AuditAttempt } from "@/lib/audit.functions";
import type { AdminTone } from "../ui";

export const KIND_VISUAL: Record<DossierKind, { icon: FPIconName; tone: AdminTone }> = {
  paginas: { icon: "eye", tone: "info" },
  quiz: { icon: "doc", tone: "gold" },
  sim: { icon: "sim", tone: "violet" },
  aon: { icon: "brain", tone: "gold" },
  ingles: { icon: "radio", tone: "info" },
  compass: { icon: "compass", tone: "violet" },
  rtari: { icon: "headset", tone: "info" },
  flash: { icon: "cards", tone: "gold" },
  clase: { icon: "play", tone: "info" },
  lp: { icon: "map", tone: "success" },
  biblioteca: { icon: "library", tone: "neutral" },
  bitacora: { icon: "pencil", tone: "violet" },
  pathy: { icon: "spark", tone: "gold" },
  yaris: { icon: "chat", tone: "info" },
  fp: { icon: "star", tone: "gold" },
  logro: { icon: "trophy", tone: "success" },
  otros: { icon: "user", tone: "neutral" },
};

export const KIND_ORDER: DossierKind[] = [
  "paginas",
  "quiz",
  "sim",
  "aon",
  "ingles",
  "compass",
  "rtari",
  "yaris",
  "bitacora",
  "pathy",
  "flash",
  "clase",
  "lp",
  "biblioteca",
  "fp",
  "logro",
  "otros",
];

export const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });

/** Chip de calificación con la escala de color única del expediente. */
export function ScoreChip({
  text,
  tone,
  title,
}: {
  text: string | null;
  tone: string;
  title?: string;
}) {
  if (!text) return null;
  return (
    <span className={`adm-dx-score${tone !== "neutral" ? ` adm-tone-${tone}` : ""}`} title={title}>
      {text}
    </span>
  );
}

export function KindIcon({ kind, size = 15 }: { kind: DossierKind; size?: number }) {
  const v = KIND_VISUAL[kind];
  return (
    <span className={`adm-dx-ico adm-tone-${v.tone}`} aria-hidden="true">
      <Icon n={v.icon} size={size} />
    </span>
  );
}

/**
 * Fila clicable estándar del expediente (línea de tiempo, intentos, Yaris,
 * bitácora). `when` = "time" muestra solo la hora (dentro de un grupo por día).
 */
export function EntryButton({
  e,
  onOpen,
  when = "full",
  selected,
}: {
  e: DossierEntry;
  onOpen: (id: string) => void;
  when?: "time" | "full";
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      className={`adm-dx-entry-btn${when === "full" ? " is-full" : ""}`}
      aria-haspopup="dialog"
      aria-current={selected ? "true" : undefined}
      onClick={() => onOpen(e.id)}
    >
      <span className="adm-dx-time" title={new Date(e.at).toLocaleString("es-MX")}>
        {when === "time" ? hhmm(e.at) : fmtWhen(e.at)}
      </span>
      <KindIcon kind={e.kind} />
      <span className="adm-dx-main">
        <span className="adm-dx-title">{e.title}</span>
        {e.subtitle && <span className="adm-dx-sub">{e.subtitle}</span>}
      </span>
      <span className="adm-dx-side">
        {e.durationSec ? (
          <span className="adm-dx-dur" title="Duración">
            <Icon n="clock" size={12} />
            {fmtSecs(e.durationSec)}
          </span>
        ) : null}
        <ScoreChip text={e.scoreText} tone={e.tone} />
        <span className="adm-dx-chev" aria-hidden="true">
          <Icon n="chevR" size={14} />
        </span>
      </span>
    </button>
  );
}

/** Intento de cuestionario/simulador en el formato que usa `AttemptDetail`. */
export function toAuditAttempt(d: StudentDossier, e: DossierEntry): AuditAttempt | null {
  if (e.detail.kind !== "quiz" && e.detail.kind !== "sim") return null;
  const rec = e.detail.rec;
  const answers = rec.answers ?? [];
  const total = Number(rec.total ?? answers.length);
  const correct = Number(rec.correct ?? 0);
  return {
    id: rec.id,
    kind: e.detail.kind,
    userId: d.userId,
    email: null,
    nombre: null,
    date: rec.date,
    titulo: e.detail.kind === "quiz" ? (e.detail.rec.titulo ?? null) : null,
    track: attemptTrack(answers),
    total,
    correct,
    pct: total > 0 ? Math.round((correct * 100) / total) : 0,
    durationMin:
      e.detail.kind === "sim"
        ? Math.round((e.detail.rec.durationSecs ?? 0) / 60)
        : Math.round(e.detail.rec.durationMin ?? 0),
    answers,
  };
}
