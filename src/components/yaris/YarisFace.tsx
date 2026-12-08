import { useEffect, useRef, useState } from "react";
import "./yaris.css";
import { yarisPoster, yarisVideo, type YarisEmotion } from "@/lib/yaris-emotion";

/**
 * Yaris en video según su emoción, con fondo transparente.
 *
 * Cada cambio de emoción (o de `playKey`) reproduce su clip una vez desde el
 * principio; al terminar queda la imagen fija (también transparente) de esa
 * emoción. Con movimiento reducido, sin WebGL o si el video falla, solo se
 * muestra la imagen.
 *
 * El clip es un MP4 "apilado" (arriba color, abajo máscara) que se compone en
 * un canvas WebGL: funciona en todos los navegadores, iPhone incluido.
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<AlphaCompositor | null>(null);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [noGl, setNoGl] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  const animated = !reduced && !noGl;

  // Un compositor por instancia, vivo mientras exista el canvas.
  useEffect(() => {
    if (!animated) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const comp = createAlphaCompositor(canvas);
    if (!comp) {
      setNoGl(true);
      return;
    }
    glRef.current = comp;
    return () => {
      comp.dispose();
      glRef.current = null;
    };
  }, [animated]);

  // Reproduce el clip y pinta cada cuadro nuevo en el canvas.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !animated) return;
    let raf = 0;
    let vfc = 0;
    let alive = true;
    const draw = () => {
      if (!alive) return;
      if (v.readyState >= 2) glRef.current?.draw(v);
      if ("requestVideoFrameCallback" in v) vfc = v.requestVideoFrameCallback(draw);
      else raf = requestAnimationFrame(draw);
    };
    v.currentTime = 0;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => setPlaying(false));
    draw();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      if (vfc && "cancelVideoFrameCallback" in v) v.cancelVideoFrameCallback(vfc);
    };
  }, [emotion, playKey, animated]);

  const box = size ? { width: size, height: size } : undefined;
  return (
    <span className={`yf ${className}`} style={box} role="img" aria-label={label}>
      <img
        src={yarisPoster(emotion)}
        alt=""
        draggable={false}
        style={{ opacity: animated && playing ? 0 : 1 }}
      />
      {animated && (
        <>
          {/* Resolución nativa del clip: el navegador la escala con buen filtrado
              (reducir en WebGL sin mipmaps se ve pixeleado). */}
          <canvas
            ref={canvasRef}
            width={512}
            height={512}
            aria-hidden="true"
            style={{ opacity: playing ? 1 : 0 }}
          />
          <video
            ref={videoRef}
            key={emotion}
            src={yarisVideo(emotion)}
            muted
            playsInline
            autoPlay
            loop={loop}
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            onPlaying={() => setPlaying(true)}
            onEnded={() => {
              setPlaying(false);
              onEnded?.();
            }}
            onError={() => setPlaying(false)}
          />
        </>
      )}
    </span>
  );
}

/* ───────────────────── Compositor WebGL de alfa apilado ───────────────────── */

interface AlphaCompositor {
  draw: (v: HTMLVideoElement) => void;
  dispose: () => void;
}

const VS = `attribute vec2 p;
varying vec2 uv;
void main() {
  uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Arriba (v 0-0.5) color premultiplicado; abajo (v 0.5-1) la máscara.
const FS = `precision mediump float;
varying vec2 uv;
uniform sampler2D t;
void main() {
  float y = min(uv.y * 0.5, 0.4995);
  vec3 c = texture2D(t, vec2(uv.x, y)).rgb;
  float a = texture2D(t, vec2(uv.x, 0.5005 + uv.y * 0.4995)).r;
  gl_FragColor = vec4(min(c, vec3(a)), a);
}`;

function createAlphaCompositor(canvas: HTMLCanvasElement): AlphaCompositor | null {
  const gl = canvas.getContext("webgl", {
    premultipliedAlpha: true,
    alpha: true,
    antialias: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = sh(gl.VERTEX_SHADER, VS);
  const fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.clearColor(0, 0, 0, 0);

  return {
    draw(v) {
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      } catch {
        return;
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      // Sin loseContext(): el canvas puede volver a montarse (StrictMode) y
      // el navegador libera el contexto cuando el canvas desaparece.
    },
  };
}
