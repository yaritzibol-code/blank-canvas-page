import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Timer, X } from "@phosphor-icons/react";
import { trackMilestone } from "@/lib/activity-tracker";
import { useFlashOffer } from "@/lib/flash-offer";
import {
  FREE_TRIAL_DAYS,
  TRIAL_COUNTDOWN_MS,
  canStartFreeTrial,
  trialMsLeft,
} from "@/lib/free-trial";
import { startFreeTrial } from "@/lib/free-trial.functions";
import { cloudEnabled, useSessionUser } from "@/lib/store";
import { refreshCloudProfile } from "@/lib/store/auth";
import "./free-trial.css";

const REVISADA_KEY = "fp_prueba_3d_revisada";

function yaRevisada(userId: string): boolean {
  try {
    return sessionStorage.getItem(REVISADA_KEY) === userId;
  } catch {
    return false;
  }
}

function marcarRevisada(userId: string) {
  try {
    sessionStorage.setItem(REVISADA_KEY, userId);
  } catch {
    return;
  }
}

function hayOtroDialogo(): boolean {
  return [
    ...document.querySelectorAll<HTMLElement>(
      'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]',
    ),
  ].some((el) => !el.closest(".ftr-modal") && el.getClientRects().length > 0);
}

export function FreeTrialWatcher() {
  const user = useSessionUser();
  const { pathname } = useLocation();
  const [fin, setFin] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const activando = useRef(false);
  const boton = useRef<HTMLButtonElement>(null);

  const userId = user?.id;
  const enApp = /^\/dashboard(\/|$)/.test(pathname) && !pathname.startsWith("/dashboard/planes");
  const candidato =
    !!user &&
    user.onboardingDone &&
    enApp &&
    canStartFreeTrial(user, {
      isAdmin: user.role === "admin",
      hasActiveSubscription: false,
      alreadyGranted: false,
    });

  useEffect(() => {
    if (!candidato || !userId || !cloudEnabled() || activando.current || yaRevisada(userId)) return;
    activando.current = true;
    void startFreeTrial()
      .then(async (r) => {
        marcarRevisada(userId);
        if (!r.granted || !r.accessEnd) return;
        await refreshCloudProfile();
        trackMilestone("prueba_3d_iniciada");
        setFin(r.accessEnd);
      })
      .catch(() => undefined)
      .finally(() => {
        activando.current = false;
      });
  }, [candidato, userId, pathname]);

  useEffect(() => {
    if (!fin || visible) return;
    const revisar = () => !hayOtroDialogo() && setVisible(true);
    const id = window.setInterval(revisar, 1200);
    return () => window.clearInterval(id);
  }, [fin, visible]);

  const cerrar = () => {
    setFin(null);
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    boton.current?.focus();
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      cerrar();
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [visible]);

  if (!fin || !visible) return null;
  const hasta = new Date(fin).toLocaleString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="ftr-modal" role="dialog" aria-modal="true" aria-labelledby="ftr-titulo">
      <div className="ftr-card">
        <button type="button" className="ftr-close" onClick={cerrar} aria-label="Cerrar">
          <X size={18} />
        </button>
        <p className="ftr-eyebrow">Regalo para ti</p>
        <h2 id="ftr-titulo">Tienes {FREE_TRIAL_DAYS} días de FlightPath Pro</h2>
        <p>
          Hasta el {hasta} tienes todo el banco, simuladores ilimitados y a Yaris con IA. Sin
          tarjeta y sin cobros: al terminar vuelves a tu cuenta gratuita.
        </p>
        <button ref={boton} type="button" className="ftr-cta" onClick={cerrar}>
          Empezar a volar
        </button>
      </div>
    </div>
  );
}

const dos = (n: number) => String(n).padStart(2, "0");

export function TrialCountdown() {
  const user = useSessionUser();
  const navigate = useNavigate();
  const { active: ofertaActiva } = useFlashOffer();
  const [ahora, setAhora] = useState<number | null>(null);
  const terminada = useRef(false);

  useEffect(() => {
    setAhora(Date.now());
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const fin = user?.accessStatus === "prueba" && user.accessEnd ? Date.parse(user.accessEnd) : NaN;
  const vencida = ahora !== null && Number.isFinite(fin) && ahora >= fin;
  useEffect(() => {
    if (!Number.isFinite(fin)) return;
    if (!vencida) {
      terminada.current = true;
      return;
    }
    if (!terminada.current) return;
    terminada.current = false;
    void refreshCloudProfile().catch(() => undefined);
  }, [fin, vencida]);

  if (!user || user.role === "admin" || ahora === null || ofertaActiva) return null;
  const resta = trialMsLeft(user, ahora);
  if (resta === null || resta <= 0 || resta > TRIAL_COUNTDOWN_MS) return null;
  const total = Math.floor(resta / 1000);
  const partes = [
    [Math.floor(total / 3600), "h"],
    [Math.floor(total / 60) % 60, "min"],
    [total % 60, "s"],
  ] as const;

  return (
    <aside className="ftr-bar" aria-label="Tu prueba de Pro está por terminar">
      <span className="ftr-bar-text">
        <Timer size={18} weight="duotone" aria-hidden />
        <strong>Tu prueba de Pro termina en</strong>
      </span>
      <span className="ftr-clock" role="timer">
        {partes.map(([n, u]) => (
          <span key={u}>
            <b>{dos(n)}</b>
            <small>{u}</small>
          </span>
        ))}
      </span>
      <button
        type="button"
        onClick={() => {
          trackMilestone("prueba_contador_cta");
          void navigate({ to: "/dashboard/planes" });
        }}
      >
        Seguir con Pro
      </button>
    </aside>
  );
}
