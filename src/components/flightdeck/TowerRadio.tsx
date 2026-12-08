/**
 * Radio de torre del home: con un aeropuerto seleccionado se escucha en vivo
 * su torre de control (stream que la admin configura en Ajustes › Radio de
 * torre), de fondo bajo la música del hub.
 *
 * Modos (se recuerdan por navegador):
 *  - Ambiente: torre bajita + música de fondo.
 *  - Protagonista: torre al frente, sin música.
 *  - Apagada: sólo la música.
 *
 * Respeta el silencio y el volumen general de la app. Los navegadores no dejan
 * reproducir audio sin un gesto: si el primer intento se bloquea, arranca con
 * el primer toque de la alumna en la página.
 */
import { useEffect, useRef, useState } from "react";
import { gameAudio, type AudioPrefs } from "@/lib/game-audio";
import { getConfig, useStore } from "@/lib/store";

type Modo = "ambiente" | "protagonista" | "off";
type Senal = "sin_radio" | "conectando" | "en_vivo" | "esperando_toque" | "sin_senal" | "apagada";

const MODO_KEY = "fp.torre.modo";
const VOLUMEN: Record<Exclude<Modo, "off">, number> = { ambiente: 0.16, protagonista: 0.9 };
/** Espera antes de conectar: girar el globo rápido no abre 5 streams. */
const ESPERA_CAMBIO_MS = 700;

function leerModo(): Modo {
  if (typeof window === "undefined") return "ambiente";
  const v = window.localStorage.getItem(MODO_KEY);
  return v === "protagonista" || v === "off" ? v : "ambiente";
}

export function TowerRadio({ code }: { code: string }) {
  const url = useStore(() => (getConfig().torreStreams?.[code] ?? "").trim());
  const [modo, setModo] = useState<Modo>("ambiente");
  const [senal, setSenal] = useState<Senal>("sin_radio");
  const [prefs, setPrefs] = useState<AudioPrefs>(() => gameAudio.getPrefs());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => setModo(leerModo()), []);
  useEffect(() => gameAudio.subscribe(() => setPrefs(gameAudio.getPrefs())), []);

  // Música del hub de fondo junto con la radio (no si la torre es protagonista,
  // ni en aeropuertos sin radio configurada).
  useEffect(() => {
    gameAudio.music(url && modo !== "protagonista" ? "hub" : null);
  }, [modo, url]);
  useEffect(() => () => gameAudio.music(null), []);

  // Stream de la torre del aeropuerto seleccionado.
  useEffect(() => {
    if (!url) {
      setSenal("sin_radio");
      return;
    }
    if (modo === "off") {
      setSenal("apagada");
      return;
    }
    setSenal("conectando");
    let vivo = true;
    let audio: HTMLAudioElement | null = null;
    const alTocar = () => {
      document.removeEventListener("pointerdown", alTocar);
      if (vivo && audio) void intentar();
    };
    const intentar = async () => {
      if (!audio) return;
      try {
        await audio.play();
      } catch (err) {
        if (!vivo) return;
        if ((err as Error)?.name === "NotAllowedError") {
          setSenal("esperando_toque");
          document.addEventListener("pointerdown", alTocar, { once: true });
        } else {
          setSenal("sin_senal");
        }
      }
    };
    const timer = window.setTimeout(() => {
      audio = new Audio();
      audio.preload = "none";
      audio.src = url;
      audioRef.current = audio;
      aplicarVolumen(audio, modo, gameAudio.getPrefs());
      audio.addEventListener("playing", () => vivo && setSenal("en_vivo"));
      audio.addEventListener("error", () => vivo && setSenal("sin_senal"));
      audio.addEventListener("stalled", () => vivo && setSenal("conectando"));
      void intentar();
    }, ESPERA_CAMBIO_MS);

    // Pestaña oculta: se corta para no gastar datos; al volver, se reconecta.
    const alCambiarVisibilidad = () => {
      if (!audio) return;
      if (document.visibilityState === "hidden") audio.pause();
      else void intentar();
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);

    return () => {
      vivo = false;
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", alTocar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [url, modo === "off"]); // eslint-disable-line react-hooks/exhaustive-deps

  // Volumen: modo + volumen general + silencio.
  useEffect(() => {
    if (audioRef.current) aplicarVolumen(audioRef.current, modo, prefs);
  }, [modo, prefs]);

  if (!url) return null;

  const cambiar = (m: Modo) => {
    setModo(m);
    window.localStorage.setItem(MODO_KEY, m);
  };
  const estadoTexto: Record<Senal, string> = {
    sin_radio: "",
    conectando: "Sintonizando…",
    en_vivo: "En vivo",
    esperando_toque: "Toca para escuchar",
    sin_senal: "Torre fuera de línea",
    apagada: "Apagada",
  };

  return (
    <div className={`fd-tower is-${senal}`} role="group" aria-label={`Radio de torre de ${code}`}>
      <span className="fd-tower-label">
        <span className="fd-tower-dot" aria-hidden />
        TORRE {code}
        <small aria-live="polite">{prefs.muted && modo !== "off" ? "Sonido silenciado" : estadoTexto[senal]}</small>
      </span>
      <span className="fd-tower-modes">
        {(
          [
            ["ambiente", "Ambiente"],
            ["protagonista", "Protagonista"],
            ["off", "Apagada"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={modo === m}
            className={modo === m ? "is-on" : undefined}
            onClick={() => cambiar(m)}
          >
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}

function aplicarVolumen(audio: HTMLAudioElement, modo: Modo, prefs: AudioPrefs) {
  const base = modo === "off" ? 0 : VOLUMEN[modo];
  audio.volume = prefs.muted ? 0 : Math.max(0, Math.min(1, base * prefs.master));
}
