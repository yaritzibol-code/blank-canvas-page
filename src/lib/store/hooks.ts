/**
 * Hooks de React para consumir la capa de datos.
 * `useStore(selector)` re-ejecuta el selector cuando cualquier colección cambia
 * (incluidas otras pestañas). En SSR devuelve el resultado sobre datos vacíos.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { subscribe, getVersion } from "./db";
import { ensureSeededAsync, isSeededLocally } from "./seed-meta";
import { getSessionUser, purgeExpiredAccounts, restoreCloudSession, isAuthSettled } from "./auth";
import type { User } from "./types";

/** Superficies que sí operan sobre el banco local (siembran al entrar). */
const RUTAS_APP = /^\/(dashboard|admin|login|register|reset-password|checkout)/;

let booted = false;
let cloudOnly = false;
function initOnce() {
  if (booted || typeof window === "undefined") return;

  // Visitante de paso en una página pública con navegador virgen: NO le
  // descargamos el banco (~450 KB gzip de JS) solo por pintar el Nav. La nube
  // sí arranca — el retorno de Google OAuth / enlaces de correo puede
  // aterrizar en la landing con tokens en el hash y hay que procesarlos.
  // `booted` queda apagado a propósito: el siguiente mount de un hook (al
  // navegar a /login, /register o la app) reevalúa y siembra entonces.
  if (!isSeededLocally() && !RUTAS_APP.test(window.location.pathname)) {
    if (!cloudOnly) {
      cloudOnly = true;
      void restoreCloudSession().catch(() => {});
    }
    return;
  }

  booted = true;
  // El seed (banco completo, ~2 MB) se carga con import() dinámico para que
  // no viaje en el chunk de entrada de cada página pública. El resto del
  // arranque espera a que termine para operar sobre usuarios ya sembrados;
  // la UI se entera por las notificaciones normales del store.
  // Si sembrar o purgar falla, la sesión de nube se restaura de todos modos:
  // sin esto los guards esperaban para siempre ("Preparando tu cabina…").
  void ensureSeededAsync()
    .catch((err) => console.error("[FlightPath] No se pudo preparar el banco local", err))
    .then(() => {
      try {
        purgeExpiredAccounts();
      } catch {
        /* noop */
      }
      // Con Lovable Cloud activo, restaura la sesión de Supabase e hidrata en
      // segundo plano; la UI se actualiza sola conforme llegan los datos.
      return restoreCloudSession();
    })
    .catch((err) => console.error("[FlightPath] No se pudo restaurar la sesión", err));
}

/**
 * Arranque explícito de la capa de datos (lo llama el layout raíz).
 * Garantiza que el cliente de Supabase se cree en CUALQUIER página — necesario
 * para procesar los tokens que el OAuth de Google / la confirmación de correo /
 * el enlace de recuperación devuelven en el hash de la URL, aunque el usuario
 * aterrice en una página que no usa el store (p. ej. la landing).
 */
export function initAppStore() {
  initOnce();
}

export function useStoreVersion(): number {
  initOnce();
  return useSyncExternalStore(subscribe, getVersion, () => 0);
}

/** Ejecuta un selector sobre el store; se actualiza con cada cambio. */
export function useStore<T>(selector: () => T): T {
  useStoreVersion();
  return selector();
}

/** Usuario en sesión (null en SSR o sin sesión). */
export function useSessionUser(): User | null {
  return useStore(() => (typeof window === "undefined" ? null : getSessionUser()));
}

/**
 * Guard de rutas privadas: redirige a /login si no hay sesión
 * (o a /dashboard si se requiere rol admin y no lo es).
 * Devuelve { user, ready } — renderiza el contenido solo cuando ready.
 *
 * Espera a que la restauración de la sesión de nube termine (isAuthSettled)
 * antes de decidir: si el usuario llega desde el retorno de Google OAuth o de
 * un enlace de correo, la sesión tarda un instante en espejarse y redirigir a
 * /login en ese lapso lo dejaba fuera aunque sí había iniciado sesión.
 *
 * Las rutas públicas (/, /login, /register, /blog, /faq, /legal y
 * /reset-password) simplemente no usan este guard.
 */
export function useRequireAuth(requiredRole?: "admin"): { user: User | null; ready: boolean } {
  const user = useSessionUser();
  const settled = useStore(() => isAuthSettled());
  const navigate = useNavigate();
  const location = useLocation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!mounted || !settled) return;
    if (!user) {
      if (location.pathname === "/login") return;
      const next = `${location.pathname}${location.searchStr}${location.hash}`;
      navigate({ to: "/login", search: { next }, replace: true });
    } else if (requiredRole === "admin" && user.role !== "admin") {
      navigate({ to: "/dashboard" });
    }
  }, [
    mounted,
    settled,
    user,
    requiredRole,
    navigate,
    location.pathname,
    location.searchStr,
    location.hash,
  ]);

  const ready = mounted && settled && !!user && (requiredRole !== "admin" || user.role === "admin");
  return { user, ready };
}

/** Fuerza una re-lectura manual (para acciones imperativas encadenadas). */
export function useRefresh(): () => void {
  const [, setTick] = useState(0);
  return useCallback(() => setTick((t) => t + 1), []);
}
