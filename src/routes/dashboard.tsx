import { createFileRoute, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useRequireAuth, logout } from "@/lib/store";
import { syncPlanIfStale } from "@/lib/plan-sync";
import { YarisBubble } from "@/components/yaris/YarisBubble";
import { YarisSpotlight } from "@/components/yaris/YarisSpotlight";
import { useLiveData } from "@/hooks/use-live-data";
import { TimerProvider } from "@/contexts/StudyTimerContext";
import { StudySessionProvider } from "@/contexts/StudySessionContext";
import { LogroWatcher } from "@/components/logros/LogroWatcher";
import { FpWatcher } from "@/components/fp/FpWatcher";
import { RadioWatcher } from "@/components/notificaciones/RadioWatcher";
import { OfertaProWatcher } from "@/components/shared/OfertaProWatcher";
import { PathyCloud } from "@/components/estudiemos/PathyCloud";
import { rememberLearningPathOrigin, restoreLearningPathScroll } from "@/lib/lp/contextual-return";
import { FlightDeck } from "@/components/flightdeck/FlightDeck";

export const Route = createFileRoute("/dashboard")({ component: DashboardLayout });

function DashboardLayout() {
  const { user, ready } = useRequireAuth();
  const [yarisOpen, setYarisOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useLiveData(ready);
  const isSubjectDetail = /^\/dashboard\/materias\/.+/.test(location.pathname);
  const isLearningPath = /^\/dashboard\/rutas\/[^/]+\/[^/]+\/[^/]+\/[^/]+\/?$/.test(
    location.pathname,
  );
  useEffect(() => {
    if (ready) void syncPlanIfStale();
  }, [ready]);
  useEffect(() => {
    if (ready && !isLearningPath) restoreLearningPathScroll();
  }, [ready, isLearningPath, location.pathname]);
  if (!ready) return <CabinLoading />;
  return (
    <TimerProvider>
      <StudySessionProvider>
        <div
          onClickCapture={(event) => {
            if (isLearningPath) return;
            const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
            if (anchor) rememberLearningPathOrigin(anchor.href);
          }}
        >
          <FlightDeck
            onYaris={() => setYarisOpen(true)}
            onLogout={() => {
              logout();
              void navigate({ to: "/login" });
            }}
            immersive={isSubjectDetail || isLearningPath}
          >
            <Outlet />
          </FlightDeck>
          <div className="fd-modal-theme">
            {/* Yaris general: burbuja de ayuda + reflector que guía por la plataforma.
                En ejercicios a pantalla completa la burbuja se oculta: ahí Yaris
                vive dentro del ejercicio con su contexto. */}
            <YarisBubble
              user={user}
              hidden={isSubjectDetail || isLearningPath}
              open={yarisOpen}
              onOpenChange={setYarisOpen}
            />
            <YarisSpotlight />
            <PathyCloud />
            <LogroWatcher />
            <FpWatcher />
            <RadioWatcher />
            <OfertaProWatcher />
          </div>
        </div>
      </StudySessionProvider>
    </TimerProvider>
  );
}

/**
 * Pantalla de carga del dashboard. Si la sesión tarda demasiado en quedar
 * lista (red lenta, sesión vencida), ofrece reintentar en vez de girar para
 * siempre.
 */
function CabinLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="fd-loading" role="status">
      {slow ? (
        <div className="fd-loading-slow">
          <p>Está tardando más de lo normal en preparar tu cabina.</p>
          <div className="fd-loading-actions">
            <button type="button" onClick={() => window.location.reload()}>
              Reintentar
            </button>
            <button
              type="button"
              className="fd-loading-secondary"
              onClick={() => {
                logout();
                window.location.assign("/login");
              }}
            >
              Volver a iniciar sesión
            </button>
          </div>
        </div>
      ) : (
        "Preparando tu cabina…"
      )}
    </div>
  );
}
