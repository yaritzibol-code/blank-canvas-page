import { useEffect, useRef, useState } from "react";
import "./yaris.css";
import { yarisPoster, yarisVideo, type YarisEmotion } from "@/lib/yaris-emotion";

/**
 * Yaris en video según su emoción.
 *
 * Cada cambio de emoción (o de `playKey`) reproduce su clip una vez desde el
 * principio; al terminar queda la imagen fija de esa emoción. Con movimiento
 * reducido, o si el video falla, solo se muestra la imagen.
 */
export function YarisFace({
  emotion,
  playKey = 0,
  size,
  className = "",
  loop = false,
  label = "Yaris",
  onEnded,
}: {
  emotion: YarisEmotion;
  /** Cambia este número para repetir el gesto aunque la emoción sea la misma. */
  playKey?: number | string;
  /** Lado en px; sin él ocupa el 100 % de su contenedor. */
  size?: number;
  className?: string;
  loop?: boolean;
  label?: string;
  /** Al terminar el clip (no se llama con movimiento reducido). */
  onEnded?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!v || reduced) return;
    setPlaying(true);
    v.currentTime = 0;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => setPlaying(false));
  }, [emotion, playKey, reduced]);

  const box = size ? { width: size, height: size } : undefined;
  return (
    <span className={`yf ${className}`} style={box} role="img" aria-label={label}>
      <img src={yarisPoster(emotion)} alt="" draggable={false} />
      {!reduced && (
        <video
          ref={ref}
          key={emotion}
          src={yarisVideo(emotion)}
          poster={yarisPoster(emotion)}
          muted
          playsInline
          autoPlay
          loop={loop}
          preload="auto"
          aria-hidden="true"
          style={{ opacity: playing ? 1 : 0 }}
          onEnded={() => {
            setPlaying(false);
            onEnded?.();
          }}
          onError={() => setPlaying(false)}
        />
      )}
    </span>
  );
}
