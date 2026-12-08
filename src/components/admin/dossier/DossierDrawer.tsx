/**
 * Cajón de detalle del expediente: lateral en escritorio y pantalla completa
 * en móvil (el `Drawer` del panel ya ocupa 100vw en pantallas angostas).
 * Esc cierra (lo maneja `Drawer`); ← / → o los botones del pie recorren la
 * lista desde la que se abrió (línea de tiempo filtrada, intentos de un
 * ejercicio, conversaciones de Yaris…).
 */
import { useEffect } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  DOSSIER_KIND_LABEL,
  fmtSecs,
  fmtWhen,
  type DossierEntry,
  type StudentDossier,
} from "@/lib/admin/dossier";
import type { YarisLogRow } from "@/lib/audit.functions";
import { Button, Drawer } from "../ui";
import { EntryDetail } from "./DossierDetails";
import { KindIcon, ScoreChip, toAuditAttempt } from "./shared";

export function DossierDrawer({
  data,
  entry,
  list,
  onClose,
  onGo,
  yarisRow,
}: {
  data: StudentDossier;
  entry: DossierEntry | null;
  /** Ids en el orden de la lista de origen (para anterior / siguiente). */
  list: string[];
  onClose: () => void;
  onGo: (id: string) => void;
  yarisRow?: YarisLogRow | null;
}) {
  const idx = entry ? list.indexOf(entry.id) : -1;
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  useEffect(() => {
    if (!entry) return;
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(t.tagName)) return;
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.key === "ArrowLeft" && prev) {
        ev.preventDefault();
        onGo(prev);
      } else if (ev.key === "ArrowRight" && next) {
        ev.preventDefault();
        onGo(next);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [entry, prev, next, onGo]);

  return (
    <Drawer
      open={!!entry}
      onClose={onClose}
      width={760}
      label={entry ? `${DOSSIER_KIND_LABEL[entry.kind]}: ${entry.title}` : undefined}
      title={
        entry && (
          <span className="adm-dx-dw-head">
            <KindIcon kind={entry.kind} size={16} />
            <span style={{ minWidth: 0, display: "grid", gap: 2 }}>
              <span className="adm-eyebrow">
                {DOSSIER_KIND_LABEL[entry.kind]} · {fmtWhen(entry.at)}
                {entry.durationSec ? ` · ${fmtSecs(entry.durationSec)}` : ""}
              </span>
              <span className="adm-dx-dw-title">{entry.title}</span>
              {entry.subtitle && <span className="adm-dx-sub">{entry.subtitle}</span>}
            </span>
            <ScoreChip text={entry.scoreText} tone={entry.tone} />
          </span>
        )
      }
      footer={
        entry &&
        list.length > 1 && (
          <div className="adm-dx-dw-foot">
            <Button
              size="sm"
              icon="chevL"
              disabled={!prev}
              onClick={() => prev && onGo(prev)}
              aria-keyshortcuts="ArrowLeft"
            >
              Anterior
            </Button>
            <span className="adm-dx-dw-pos" aria-live="polite">
              {idx + 1} de {list.length}
            </span>
            <Button
              size="sm"
              disabled={!next}
              onClick={() => next && onGo(next)}
              aria-keyshortcuts="ArrowRight"
            >
              Siguiente <Icon n="chevR" size={14} />
            </Button>
          </div>
        )
      }
    >
      {entry && (
        <div className="adm-dx-dw-body" key={entry.id}>
          <EntryDetail
            detail={entry.detail}
            attempt={toAuditAttempt(data, entry)}
            yarisRow={yarisRow}
          />
        </div>
      )}
    </Drawer>
  );
}
