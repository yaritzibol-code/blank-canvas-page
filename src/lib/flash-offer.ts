/**
 * Oferta relámpago por checkout abandonado.
 *
 * Si alguien abre el pago y se sale sin completarlo, se dispara **una sola
 * vez** la inscripción a mitad de precio por 3 horas. Mientras
 * corre, un contador fijo acompaña al usuario por toda la app; al vencer, la
 * oferta se marca como consumida y no vuelve a aparecer.
 */
import { useEffect, useState } from "react";
import { ENROLLMENT_FEE_FLASH, ENROLLMENT_FLASH_MINUTES } from "@/lib/pricing";

export const FLASH_SETUP_PRICE = ENROLLMENT_FEE_FLASH;
export const FLASH_DURATION_MIN = ENROLLMENT_FLASH_MINUTES;

const KEY = "fp_flash_offer";

export interface FlashOfferState {
  startedAt: number;
  expiresAt: number;
  /** Ya se mostró el popup grande (el contador del navbar sigue). */
  seen?: boolean;
  /** La oferta ya terminó (vencida o usada): no vuelve a ofrecerse. */
  done?: boolean;
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function read(): FlashOfferState | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as FlashOfferState;
  } catch {
    return null;
  }
}

function write(state: FlashOfferState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* noop */
  }
  emit();
}

export function getFlashOffer(): FlashOfferState | null {
  const s = read();
  if (!s) return null;
  if (!s.done && Date.now() >= s.expiresAt) {
    const closed = { ...s, done: true };
    write(closed);
    return closed;
  }
  return s;
}

/** ¿La oferta está corriendo ahora mismo? */
export function flashOfferActive(): boolean {
  const s = getFlashOffer();
  return !!s && !s.done && Date.now() < s.expiresAt;
}

/**
 * Adopta la ventana que abrió el servidor, aunque este navegador ya tuviera una oferta anterior guardada.
 */
export function adoptFlashOffer(expiresAt: number) {
  const s = read();
  if (s && !s.done && s.expiresAt === expiresAt) return;
  write({ startedAt: Date.now(), expiresAt });
}

/** Marca el popup grande como visto (el contador del navbar permanece). */
export function markFlashSeen() {
  const s = read();
  if (s && !s.seen) write({ ...s, seen: true });
}

/** Cierra la oferta: se pagó o venció. */
export function closeFlashOffer() {
  const s = read();
  write({ startedAt: s?.startedAt ?? Date.now(), expiresAt: Date.now(), done: true });
}

export function msLeft(): number {
  const s = getFlashOffer();
  if (!s || s.done) return 0;
  return Math.max(0, s.expiresAt - Date.now());
}

export function formatLeft(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const sec = total % 60;
  return `${h > 0 ? `${String(h).padStart(2, "0")}:` : ""}${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Estado reactivo de la oferta con tic de un segundo. */
export function useFlashOffer(): { state: FlashOfferState | null; left: number; active: boolean } {
  const [tic, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    l();
    const id = setInterval(l, 1000);
    return () => {
      listeners.delete(l);
      clearInterval(id);
    };
  }, []);
  const state = tic === 0 ? null : getFlashOffer();
  const left = state && !state.done ? Math.max(0, state.expiresAt - Date.now()) : 0;
  return { state, left, active: !!state && !state.done && left > 0 };
}

const CHECKOUT_KEY = "fp_checkout_abierto";
const CHECKOUT_VIGENCIA_MS = 48 * 60 * 60_000;

export function marcarCheckoutAbierto(userId: string) {
  try {
    localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ userId, at: Date.now() }));
  } catch {
    return;
  }
}

export function cerrarCheckoutAbierto() {
  try {
    localStorage.removeItem(CHECKOUT_KEY);
  } catch {
    return;
  }
}

export function checkoutPendiente(userId: string): boolean {
  try {
    const raw = localStorage.getItem(CHECKOUT_KEY);
    if (!raw) return false;
    const v = JSON.parse(raw) as { userId?: string; at?: number };
    return v.userId === userId && Date.now() - (v.at ?? 0) < CHECKOUT_VIGENCIA_MS;
  } catch {
    return false;
  }
}

export async function ofrecerPorAbandono(
  iniciar: () => Promise<{ expiresAt: number } | { none: true }>,
): Promise<void> {
  const r = await iniciar();
  cerrarCheckoutAbierto();
  if ("expiresAt" in r) adoptFlashOffer(r.expiresAt);
}
