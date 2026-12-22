import { hasPaidAccess } from "@/lib/access";

export const FREE_TRIAL_DAYS = 3;
export const FREE_TRIAL_NAME = "Prueba de 3 días";
export const FREE_TRIAL_REASON = "free_trial_3d";
export const TRIAL_COUNTDOWN_MS = 24 * 60 * 60_000;

interface TrialProfile {
  plan?: unknown;
  planNombre?: unknown;
  accessStatus?: unknown;
  accessEnd?: unknown;
  deactivatedAt?: unknown;
}

const ACCESO_RETIRADO = new Set(["cancelado", "pausado"]);

export function isFreeTrial(profile: TrialProfile | null | undefined): boolean {
  return profile?.accessStatus === "prueba" && profile.planNombre === FREE_TRIAL_NAME;
}

export function canStartFreeTrial(
  profile: TrialProfile,
  opts: {
    isAdmin: boolean;
    hasActiveSubscription: boolean;
    alreadyGranted: boolean;
    now?: number;
  },
): boolean {
  if (opts.isAdmin || opts.hasActiveSubscription || opts.alreadyGranted) return false;
  if (hasPaidAccess(profile, opts.now) || isFreeTrial(profile)) return false;
  return !profile.deactivatedAt && !ACCESO_RETIRADO.has(String(profile.accessStatus ?? ""));
}

export function applyFreeTrial<T extends Record<string, unknown>>(
  profile: T,
  now: number = Date.now(),
): T & { accessEnd: string } {
  return {
    ...profile,
    plan: "paga",
    planNombre: FREE_TRIAL_NAME,
    accessStatus: "prueba",
    accessStart: new Date(now).toISOString(),
    accessEnd: new Date(now + FREE_TRIAL_DAYS * 86_400_000).toISOString(),
  };
}

export function trialMsLeft(
  profile: TrialProfile | null | undefined,
  now: number = Date.now(),
): number | null {
  if (!profile || profile.accessStatus !== "prueba" || !hasPaidAccess(profile, now)) return null;
  const fin = typeof profile.accessEnd === "string" ? Date.parse(profile.accessEnd) : NaN;
  return Number.isFinite(fin) ? Math.max(0, fin - now) : null;
}
