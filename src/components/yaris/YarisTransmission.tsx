import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import "./yaris-transmission.css";

/**
 * Marco de "transmisión en vivo" para Yaris.
 *
 * Envuelve a `<YarisFace>` (o a `<YarisAvatar>` en la variante compacta) y la
 * presenta como una pantalla de radio de cabina: panel azul marino, esquinas
 * doradas, indicador EN VIVO y barras de señal. Yaris se compone encima como
 * recorte transparente con un brillo detrás; nada se dibuja sobre ella salvo
 * durante una interferencia.
 *
 * - `variant="full"`: pantalla completa (presentación, onboarding, cabeceras de
 *   chat). Se adapta al tamaño: por debajo de ~150 px solo quedan las esquinas
 *   y el punto en vivo; las lecturas de texto aparecen con más espacio.
 * - `variant="compact"`: aro con brillo y punto en vivo, para avatares de
 *   28–64 px (botón flotante, burbujas).
 *
 * Al montarse "sintoniza" la señal (una línea que se abre en pantalla). Cada
 * cambio de `emotion` o `playKey`, y cada 5–6 s, hay una interferencia de
 * ~0.25 s. Con movimiento reducido todo queda estático.
 *
 * En filas flex, pasa `size` a la variante compacta para que no se estire.
 */
export function YarisTransmission({
  children,
  variant = "full",
  emotion,
  playKey,
  size,
  className = "",
  live = true,
  frequency = "123.45",
  callsign = "YARIS",
  delay = 0,
  glitches = true,
  style,
}: {
  children: ReactNode;
  variant?: "full" | "compact";
  /** Solo para disparar la interferencia al cambiar de emoción. */
  emotion?: string;
  /** Igual que en YarisFace: cambiarlo repite la interferencia. */
  playKey?: number | string;
  /** Lado en px; sin él ocupa el 100 % de su contenedor (full) o se ajusta al hijo (compact). */
  size?: number;
  className?: string;
  /** Muestra el punto EN VIVO. */
  live?: boolean;
  /** Lectura de frecuencia (variante full, con espacio suficiente). */
  frequency?: string;
  callsign?: string;
  /** Retraso de la sintonización inicial, en segundos. */
  delay?: number;
  /** Interferencias periódicas (cada 5–6 s) en la variante full. */
  glitches?: boolean;
  style?: CSSProperties;
}) {
  // Interferencia al cambiar de emoción (no en el primer render: ahí va la sintonización).
  const [glitch, setGlitch] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setGlitch((g) => g + 1);
  }, [emotion, playKey]);

  // Interferencias breves cada 5–6 s (nunca con movimiento reducido).
  const periodic = variant === "full" && glitches;
  useEffect(() => {
    if (!periodic) return;
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let t = 0;
    const schedule = () => {
      t = window.setTimeout(
        () => {
          if (!mq?.matches && !document.hidden) setGlitch((g) => g + 1);
          schedule();
        },
        5000 + Math.random() * 1000,
      );
    };
    schedule();
    return () => window.clearTimeout(t);
  }, [periodic]);

  const box: CSSProperties = {
    ...(size ? { width: size, height: size } : null),
    ...(delay ? ({ "--ytx-delay": `${delay}s` } as CSSProperties) : null),
    ...style,
  };

  if (variant === "compact") {
    return (
      <span className={`ytx ytx--compact ${className}`} style={box}>
        <span className="ytx-disc" aria-hidden="true" />
        {children}
        {live && <span className="ytx-pip" aria-hidden="true" />}
      </span>
    );
  }

  // Alterna el nombre de la animación para reiniciarla en cada interferencia.
  const g = glitch === 0 ? undefined : glitch % 2 ? "a" : "b";

  return (
    <span className={`ytx ytx--full ${className}`} style={box} data-glitch={g}>
      <span className="ytx-screen">
        <span className="ytx-glow" aria-hidden="true" />
        <span className="ytx-subject">{children}</span>
        {g && <span key={glitch} className="ytx-tear" aria-hidden="true" />}
      </span>
      <span className="ytx-frame" aria-hidden="true" />
      <span className="ytx-hud" aria-hidden="true">
        {live && (
          <span className="ytx-live">
            <span className="ytx-dot" />
            <span className="ytx-txt">En vivo</span>
          </span>
        )}
        <span className="ytx-bars">
          <span />
          <span />
          <span />
          <span />
        </span>
        <span className="ytx-freq">
          {frequency}
          <span className="ytx-unit"> MHz</span>
        </span>
        <span className="ytx-call">{callsign}</span>
      </span>
    </span>
  );
}
