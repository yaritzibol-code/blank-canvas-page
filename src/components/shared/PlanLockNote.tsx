/**
 * Aviso de candado del plan Básica dentro de los módulos de entrenamiento
 * (COMPASS, AON e Inglés · Exercises). Registra la vista del aviso y el clic
 * en "Ver planes" igual que `UpgradeModal`, para que el embudo de conversión
 * cuente estos candados con los demás.
 */
import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Icon } from "@/components/ui/fp-icon";
import { logUpgradeClick, logUpgradePrompt } from "@/lib/store";
import "./plan-lock.css";

export function PlanLockNote({
  feature,
  title,
  text,
  cta = "Ver planes Pro",
  userId,
}: {
  /** Etiqueta del candado para la analítica (p. ej. "aon_examen"). */
  feature: string;
  title: string;
  text: string;
  cta?: string;
  userId?: string;
}) {
  useEffect(() => {
    if (userId) logUpgradePrompt(userId, feature);
  }, [userId, feature]);
  return (
    <div className="fp-plan-lock" role="note">
      <span className="fp-plan-lock-ico" aria-hidden="true">
        <Icon n="lock" size={17} />
      </span>
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
        <Link
          to="/dashboard/planes"
          onClick={() => {
            if (userId) logUpgradeClick(userId, feature);
          }}
        >
          {cta} <Icon n="chevR" size={14} />
        </Link>
      </div>
    </div>
  );
}

/** Icono de candado para botones y teclas de nivel bloqueados. */
export function LockGlyph({ size = 12 }: { size?: number }) {
  return (
    <span className="fp-lock-ico" aria-hidden="true">
      <Icon n="lock" size={size} />
    </span>
  );
}
