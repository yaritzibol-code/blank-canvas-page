/**
 * Loop de video cinemático (sin audio) para encabezados y fondos.
 *
 * - Se pausa fuera de pantalla (IntersectionObserver) para no gastar CPU.
 * - Con `prefers-reduced-motion` muestra sólo el póster.
 * - El póster se ve de inmediato; el video no bloquea la carga (preload metadata).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

export function HeroLoop({
  src,
  poster,
  className = "",
  children,
}: {
  src: string;
  poster: string;
  className?: string;
  children?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStill(true);
      return;
    }
    const el = video.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className={`ax-hero ${className}`}>
      {still ? (
        <img className="ax-hero-media" src={poster} alt="" />
      ) : (
        <video
          ref={video}
          className="ax-hero-media"
          src={src}
          poster={poster}
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          aria-hidden="true"
        />
      )}
      <div className="ax-hero-veil" aria-hidden="true" />
      {children && <div className="ax-hero-content">{children}</div>}
    </div>
  );
}
