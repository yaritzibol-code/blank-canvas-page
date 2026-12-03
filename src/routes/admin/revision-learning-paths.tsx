import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AdminReviewLearningPath } from "@/components/lp/AdminReviewLearningPath";
import { AdminReviewWorkspace } from "@/components/lp/AdminReviewWorkspace";
import type { ReviewPayload } from "@/lib/lp/admin-review-types";
import { Icon } from "@/components/ui/fp-icon";
import "@/components/admin/admin.css";
import "@/components/admin/ui-extra-review.css";

export const Route = createFileRoute("/admin/revision-learning-paths")({
  validateSearch: (search: Record<string, unknown>): { lp?: string } => ({
    lp: typeof search.lp === "string" ? search.lp : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Revisión de Learning Paths · FlightPath" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminLearningPathReviewPage,
});

function AdminLearningPathReviewPage() {
  const { lp } = Route.useSearch();
  const navigate = useNavigate();
  const [result, setResult] = useState<{ lp?: string; payload: ReviewPayload } | null>(null);
  const [error, setError] = useState("");
  /** Sin conexión a la base (modo demo): la revisión no puede verificar el acceso. */
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | undefined;
    let generation = 0;
    const load = async () => {
      const attempt = ++generation;
      controller?.abort();
      controller = new AbortController();
      setResult(null);
      setError("");
      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled || attempt !== generation) return;
        const token = data.session?.access_token;
        if (!token)
          throw new Error(
            "Inicia sesión con una cuenta administradora para revisar Learning Paths.",
          );
        const response = await fetch(
          `/api/admin/learning-path-review${lp ? `?lp=${encodeURIComponent(lp)}` : ""}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok)
          throw new Error(
            response.status === 401 || response.status === 403
              ? "Acceso exclusivo para administradores. Tu cuenta no tiene autorización para revisar Learning Paths."
              : response.status === 404
                ? "Este recorrido no está disponible para revisión."
                : "No se pudo verificar el acceso. Inténtalo recargando la página.",
          );
        const payload = (await response.json()) as ReviewPayload;
        if (!cancelled && attempt === generation) setResult({ lp, payload });
      } catch (reason) {
        if (!cancelled && attempt === generation)
          setError(reason instanceof Error ? reason.message : "No se pudo verificar el acceso.");
      }
    };
    void load();
    // Authentication changes revoke the mounted review immediately; each load rechecks the server.
    let listener: ReturnType<typeof supabase.auth.onAuthStateChange>["data"] | undefined;
    try {
      listener = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") {
          generation++;
          controller?.abort();
          setResult(null);
          setError("Inicia sesión con una cuenta administradora para revisar Learning Paths.");
        } else if (event !== "INITIAL_SESSION") {
          setResult(null);
          void load();
        }
      }).data;
    } catch {
      // Sin cliente de Supabase (modo demo): se muestra un estado explicado en vez de romper la página.
      setOffline(true);
    }
    return () => {
      cancelled = true;
      controller?.abort();
      listener?.subscription.unsubscribe();
    };
  }, [lp]);

  const payload = result?.lp === lp ? result?.payload : null;
  const select = (id?: string) =>
    void navigate({ to: "/admin/revision-learning-paths", search: id ? { lp: id } : {} });
  return (
    <div className="adm-root adm-lpr">
      <header className="adm-lpr-bar">
        <div className="adm-lpr-brand">
          <span className="adm-lpr-mark" aria-hidden="true">
            <Icon n="eye" size={18} />
          </span>
          <span style={{ minWidth: 0 }}>
            <strong>Revisión de administrador · Sin guardar avance</strong>
            <span className="adm-lpr-sub">
              Las respuestas son temporales. Los bloqueos de alumnos no cambian.
            </span>
          </span>
        </div>
        <a href="/admin" className="adm-btn adm-btn-secondary is-sm">
          <Icon n="chevL" size={14} />
          Salir al panel
        </a>
      </header>
      {offline ? (
        <div className="adm-lpr-state" style={{ display: "grid", gap: 14 }}>
          <p className="adm-eyebrow">Modo demo</p>
          <p role="alert" className="adm-lpr-alert is-warn">
            La revisión de Learning Paths verifica tu acceso en el servidor y necesita la conexión
            con la base de datos, que no está disponible en esta demostración.
          </p>
        </div>
      ) : error ? (
        <div className="adm-lpr-state" style={{ display: "grid", gap: 14 }}>
          <p className="adm-eyebrow">Acceso restringido</p>
          <p role="alert" className="adm-lpr-alert">
            {error}
          </p>
          <div className="adm-btn-row">
            <a href="/login" className="adm-btn adm-btn-primary">
              Iniciar sesión
            </a>
            {lp && (
              <button type="button" className="adm-btn adm-btn-secondary" onClick={() => select()}>
                Volver al selector
              </button>
            )}
          </div>
        </div>
      ) : !payload ? (
        <div className="adm-lpr-state">
          <p role="status" className="adm-loading">
            <span className="adm-spinner" aria-hidden="true" />
            Verificando acceso de administrador…
          </p>
        </div>
      ) : payload.selected ? (
        <div className="adm-lpr-native">
          <AdminReviewLearningPath selected={payload.selected} onExit={() => select()} />
        </div>
      ) : (
        <AdminReviewWorkspace
          publishedItems={payload.items}
          onPublishedSelect={select}
          onAccessError={(message) => {
            setResult(null);
            setError(message);
          }}
        />
      )}
    </div>
  );
}
