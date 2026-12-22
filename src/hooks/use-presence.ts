/**
 * Publica la presencia de esta pestaña en el canal en vivo compartido.
 *
 * Se monta una sola vez (raíz de la app). Re-publica al cambiar de pantalla o
 * de actividad, y refresca la marca de interacción como máximo cada 30 s.
 */
import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  estaActivo,
  marcarInteraccion,
  tabId,
  getPresenceActivity,
  nombrePantalla,
  onPresenceActivityChange,
  publicarPresencia,
  retirarPresencia,
  ultimaInteraccion,
  type PresenceState,
} from "@/lib/presence";
import type { User } from "@/lib/store/types";

const HEARTBEAT_MS = 30_000;

export function usePresence(user: User | null | undefined): void {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const desdeRef = useRef<string>(new Date().toISOString());
  const userRef = useRef(user);
  userRef.current = user;

  const publicar = useRef(() => {
    const u = userRef.current;
    if (!u || typeof window === "undefined") return;
    const estado: PresenceState = {
      tabId: tabId(),
      userId: u.id,
      nombre: u.nombre || "Sin nombre",
      email: u.email || "",
      role: u.role,
      plan: u.plan,
      avatarPath: u.avatarPath ?? null,
      ruta: window.location.pathname,
      pantalla: nombrePantalla(window.location.pathname),
      actividad: getPresenceActivity(),
      desde: desdeRef.current,
      ultimaInteraccion: new Date(ultimaInteraccion()).toISOString(),
      activo: estaActivo(),
    };
    publicarPresencia(estado);
  }).current;

  useEffect(() => {
    if (typeof window === "undefined") return;
    let activo = estaActivo();
    const marcar = () => {
      marcarInteraccion();
      if (!activo && estaActivo()) {
        activo = true;
        publicar();
      }
    };
    const eventos = ["pointerdown", "pointermove", "touchmove", "keydown", "wheel", "focus"];
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true }));
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === "visible") marcarInteraccion();
      activo = estaActivo();
      publicar();
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    const id = window.setInterval(() => {
      activo = estaActivo();
      publicar();
    }, HEARTBEAT_MS);
    const salir = () => retirarPresencia();
    window.addEventListener("pagehide", salir);
    window.addEventListener("pageshow", alCambiarVisibilidad);
    const sinActividad = onPresenceActivityChange(publicar);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, marcar));
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      window.removeEventListener("pagehide", salir);
      window.removeEventListener("pageshow", alCambiarVisibilidad);
      window.clearInterval(id);
      sinActividad();
    };
  }, [publicar]);

  useEffect(() => {
    if (!user?.id) return;
    publicar();
    return () => retirarPresencia();
  }, [user?.id, publicar]);

  useEffect(() => {
    if (document.visibilityState === "visible") marcarInteraccion();
    publicar();
  }, [pathname, publicar]);
}
