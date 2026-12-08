/**
 * Efectos de sonido de toda la app (fuera de los juegos de AON e Inglés, que
 * ya tienen su propia mezcla). Reusa el motor de `game-audio`: mismos buses,
 * mismo volumen y el mismo botón de silencio.
 *
 * Dos capas:
 *  1. Interfaz (clics, pestañas, interruptores, ventanas): un listener
 *     delegado en el documento (`installAppSfx`). Se apaga con la preferencia
 *     `ui` sin silenciar el resto.
 *  2. Momentos (acierto, error, resultado, logro, FlightPoints…): llamadas
 *     explícitas con `sfx.*` desde cada pantalla.
 *
 * Marcado opcional en el HTML:
 *  - `data-sfx="none"`: ese elemento (y su contenido) no suena al hacer clic.
 *  - `data-sfx="<efecto>"`: suena ese efecto en vez del clic genérico.
 */
import { gameAudio, type SfxName } from "./game-audio";

/** Rutas donde suena la interfaz. Las páginas públicas (landing, blog) callan. */
const APP_ROUTES = /^\/(dashboard|cuestionario|simulador|examen-|ruta\/|modulos\/|respuestas)/;

/** Volumen de los sonidos de interfaz: presentes, nunca protagonistas. */
const UI_VOL = 0.45;

function uiOn(): boolean {
  const p = gameAudio.getPrefs();
  return !p.muted && p.ui !== false;
}

function play(name: SfxName, volume = 1) {
  gameAudio.play(name, { volume });
}

/** Sonidos con significado, para llamar desde las pantallas. */
export const sfx = {
  correct: () => play("correct", 0.8),
  wrong: () => play("wrong", 0.7),
  /** Acierto o error según `ok`. */
  answer: (ok: boolean) => (ok ? play("correct", 0.8) : play("wrong", 0.7)),
  streak: () => play("streak", 0.8),
  examStart: () => play("exam_start", 0.8),
  examEnd: () => play("exam_end", 0.8),
  timerWarning: () => play("timer_warning", 0.8),
  /** Resultado final según el porcentaje (0-100). */
  result: (pct: number) =>
    play(pct >= 80 ? "result_good" : pct >= 60 ? "result_ok" : "result_low", 0.85),
  achievement: () => play("level_up", 0.8),
  points: () => play("score_tick", 1),
  flip: () => play("page_turn", 0.6),
  message: () => play("radar_ping", 0.35),
  radioIn: () => play("squelch_on", 0.7),
  radioOut: () => play("squelch_off", 0.7),
  saved: () => play("ui_confirm", 0.7),
  solved: () => play("solved", 0.8),
};

const CLICKABLE =
  'button, a[href], summary, select, [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="option"], [role="radio"], [role="checkbox"], input[type="checkbox"], input[type="radio"], label[for]';

const BACK_RE = /^(cerrar|close|cancelar|cancel|volver|regresar|atr[aá]s|salir|back|×|✕)\b/i;

/** Elige el sonido de interfaz que corresponde al elemento pulsado. */
export function uiSoundFor(el: Element): SfxName | null {
  const own = el.closest("[data-sfx]")?.getAttribute("data-sfx");
  if (own === "none") return null;
  if (own) return own as SfxName;
  const role = el.getAttribute("role");
  const tag = el.tagName;
  const type = (el as HTMLInputElement).type;
  if (
    role === "switch" ||
    role === "checkbox" ||
    role === "radio" ||
    role === "option" ||
    type === "checkbox" ||
    type === "radio"
  )
    return "ui_select";
  if (role === "tab") return "ui_select";
  if (tag === "SUMMARY" || el.getAttribute("aria-haspopup")) return "ui_open";
  const label = (el.getAttribute("aria-label") || el.textContent || "").trim();
  if (BACK_RE.test(label)) return "ui_back";
  if (type === "submit") return "ui_confirm";
  return "ui_click";
}

let installed = false;

/**
 * Instala la capa de interfaz en el documento. Idempotente; devuelve la
 * función que la desinstala.
 */
export function installAppSfx(): () => void {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof document.addEventListener !== "function" ||
    typeof MutationObserver === "undefined" ||
    installed
  )
    return () => {};
  installed = true;

  // AON hace sonar sus propios menús; ahí no se duplica.
  const inApp = () => {
    const path = window.location.pathname;
    return APP_ROUTES.test(path) && !path.startsWith("/dashboard/aon");
  };

  const onClick = (e: MouseEvent) => {
    if (!inApp() || !uiOn()) return;
    const el = (e.target as Element | null)?.closest?.(CLICKABLE);
    if (!el) return;
    if (
      (el as HTMLButtonElement).disabled ||
      el.getAttribute("aria-disabled") === "true" ||
      el.closest('[data-sfx="none"]')
    )
      return;
    const name = uiSoundFor(el);
    if (name) play(name, UI_VOL);
  };

  // Ventanas y paneles que aparecen: un "abrir" suave (una vez por ráfaga).
  let lastOpen = 0;
  const DIALOG = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';
  const obs = new MutationObserver((muts) => {
    if (!inApp() || !uiOn()) return;
    for (const m of muts) {
      for (const n of Array.from(m.addedNodes)) {
        if (!(n instanceof Element)) continue;
        const dlg = n.matches(DIALOG) ? n : n.querySelector(DIALOG);
        if (!dlg || dlg.closest('[data-sfx="none"]')) continue;
        const now = performance.now();
        if (now - lastOpen > 400) {
          lastOpen = now;
          play("ui_open", UI_VOL);
        }
        return;
      }
    }
  });

  document.addEventListener("click", onClick, true);
  obs.observe(document.body, { childList: true, subtree: true });
  return () => {
    installed = false;
    document.removeEventListener("click", onClick, true);
    obs.disconnect();
  };
}
