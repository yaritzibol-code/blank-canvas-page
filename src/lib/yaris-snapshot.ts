/**
 * Resumen del avance del alumno para Yaris.
 *
 * Con él Yaris puede contestar «¿cómo voy?», «¿qué practico hoy?» o «¿cuántos
 * FP tengo?» con datos reales. Solo lleva números y nombres de ejercicios: nada
 * de correo, teléfono ni datos de pago.
 */
import type { QueryClient } from "@tanstack/react-query";
import { planLabel, studentStats, type User } from "@/lib/store";
import { aonExerciseStats } from "@/lib/store/aon";
import { englishOverview } from "@/lib/store/english";
import { rtariStats } from "@/lib/store/rtari";
import { compassModuleStats } from "@/lib/store/compass";
import { listarLogros } from "@/lib/logros/engine";
import { AON_EXERCISES } from "@/modules/aon/config";
import { COMPASS_MODULES } from "@/modules/compass/config";

function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const t = new Date(`${date}T12:00:00`).getTime();
  if (Number.isNaN(t)) return null;
  return Math.round((t - Date.now()) / 86_400_000);
}

export function buildYarisSnapshot(user: User | null, queryClient?: QueryClient): string {
  if (!user) return "";
  const lines: string[] = [];
  const nombre = (user.nombre ?? "").trim().split(/\s+/)[0];
  const meta = user.focoRuta === "linea-aerea" ? "Línea aérea" : "CIAAC";
  const dias = daysUntil(user.fechaCiaac);
  lines.push(
    `Nombre: ${nombre || "—"} · Plan: ${safe(() => planLabel(user)) ?? "—"} · Meta: ${meta}` +
      (dias !== null ? ` · Examen CIAAC en ${dias} días (${user.fechaCiaac})` : ""),
  );

  const st = safe(() => studentStats(user.id));
  if (st) {
    lines.push(
      `Estudio: racha ${st.streak} días · ${st.answered} preguntas respondidas · promedio ${st.avgScore ?? "—"}% · ` +
        `${st.quizCount} cuestionarios · ${st.simCount} simulacros · ${st.studyHours} h de estudio · ` +
        `preparación ${st.readiness ?? "—"}/100 (meta 80) · avance de curso ${st.courseProgress}%`,
    );
  }

  const fp = queryClient?.getQueryData<{ total?: number }>(["flightdeck-points", user.id]);
  if (fp?.total !== undefined) lines.push(`Flight Points: ${fp.total}`);

  const aon = AON_EXERCISES.map((e) => {
    const s = safe(() => aonExerciseStats(user.id, e.id));
    if (!s) return null;
    if (!s.practiceSessions && !s.examSessions) return `${e.name}: sin sesiones`;
    return (
      `${e.name}: ${s.practiceSessions} prácticas, ${s.examSessions} exámenes` +
      (s.bestExam !== null ? `, mejor examen ${s.bestExam}` : "") +
      (s.lastPractice !== null ? `, última práctica ${s.lastPractice}` : "") +
      `, nivel sugerido ${s.suggestedLevel}`
    );
  }).filter(Boolean);
  if (aon.length) lines.push(`AON → ${aon.join(" | ")}`);

  const en = safe(() => englishOverview(user.id));
  if (en) lines.push(`Inglés: ${en.completed} sesiones, ${en.answered} reactivos respondidos`);

  const rt = safe(() => rtariStats(user.id));
  if (rt) {
    lines.push(
      `RTARI: ${rt.sesiones} prácticas (${rt.examenes} exámenes), ${rt.minutos} min` +
        (rt.mejorNivel !== null ? `, mejor nivel OACI ${rt.mejorNivel}` : "") +
        (rt.ultimoNivel !== null ? `, último ${rt.ultimoNivel}` : ""),
    );
  }

  const cp = COMPASS_MODULES.map((m) => {
    const s = safe(() => compassModuleStats(user.id, m.id));
    if (!s || !s.sesiones) return null;
    return `${m.nombre}: ${s.sesiones} sesiones, mejor ${s.mejorScore ?? "—"}, nivel sugerido ${s.nivelSugerido}`;
  }).filter(Boolean);
  if (cp.length) lines.push(`COMPASS → ${cp.join(" | ")}`);

  const logros = safe(() => listarLogros(user.id));
  if (logros) {
    const hechos = logros.filter((l) => l.desbloqueado);
    const recientes = hechos
      .filter((l) => l.fecha)
      .sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""))
      .slice(0, 3)
      .map((l) => l.nombre);
    lines.push(
      `Logros: ${hechos.length}/${logros.length}` +
        (recientes.length ? ` (recientes: ${recientes.join(", ")})` : ""),
    );
  }

  return lines.join("\n").slice(0, 3400);
}

/** Pantalla actual, en una línea. */
export function currentPageContext(): string {
  if (typeof document === "undefined") return "";
  const h1 = document.querySelector("#flightdeck-main h1, main h1, h1")?.textContent?.trim() ?? "";
  return `${location.pathname}${h1 ? ` — ${h1}` : ""}`.slice(0, 380);
}
