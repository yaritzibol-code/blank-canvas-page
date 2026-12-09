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
 * reproducir audio con sonido sin un gesto: el stream se sintoniza en silencio
 * desde el inicio y se le sube el volumen con el primer toque, sin esperar a
 * que conecte (ver torre-pool).
 */
import { useEffect, useRef, useState } from "react";
import { gameAudio, type AudioPrefs } from "@/lib/game-audio";
import { sfx } from "@/lib/app-sfx";
import { getConfig, useStore } from "@/lib/store";
import { estaSintonizado, liberar, marcarEnUso, pausarTodos, preconectar, sintonizar, soltar } from "./torre-pool";

type Modo = "ambiente" | "protagonista" | "off";
type Senal = "sin_radio" | "conectando" | "en_vivo" | "esperando_toque" | "sin_senal" | "apagada";

const MODO_KEY = "fp.torre.modo";
const VOLUMEN: Record<Exclude<Modo, "off">, number> = { ambiente: 0.16, protagonista: 0.9 };
/** Espera antes de cambiar de stream: girar el globo rápido no abre 5. */
const ESPERA_CAMBIO_MS = 250;

function leerModo(): Modo {
  if (typeof window === "undefined") return "ambiente";
  const v = window.localStorage.getItem(MODO_KEY);
  return v === "protagonista" || v === "off" ? v : "ambiente";
}

/**
 * Pre-sintoniza en silencio la torre de un destino (al pasar el cursor o
 * enfocarlo), para que al elegirlo suene sin espera.
 */
export function presintonizarTorre(code: string) {
  if (typeof window === "undefined" || leerModo() === "off") return;
  const url = (getConfig().torreStreams?.[code] ?? "").trim();
  if (!url) return;
  preconectar(url);
  sintonizar(url);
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

  // Stream de la torre del aeropuerto seleccionado. Se sintoniza en silencio
  // desde que se abre el home (ver torre-pool) y sólo se le sube el volumen
  // cuando el alumno ya tocó la página: así suena al instante.
  const [reintento, setReintento] = useState(0);
  const primeraVez = useRef(true);
  useEffect(() => {
    if (!url) {
      setSenal("sin_radio");
      return;
    }
    preconectar(url);
    if (modo === "off") {
      soltar(url);
      setSenal("apagada");
      return;
    }
    let vivo = true;
    let audio: HTMLAudioElement | null = null;
    const sonando = () => !!audio && !audio.paused && audio.readyState >= 3;
    const puedeSonar = () =>
      (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
        ?.hasBeenActive ?? false;

    const abrir = () => {
      if (!vivo) return;
      audio = sintonizar(url);
      if (!audio) return;
      marcarEnUso(url);
      audioRef.current = audio;
      audio.addEventListener("playing", alSonar);
      audio.addEventListener("waiting", alEsperar);
      audio.addEventListener("error", alFallar);
      if (puedeSonar()) void subirVolumen();
      else {
        setSenal(sonando() ? "esperando_toque" : "conectando");
        document.addEventListener("pointerdown", alTocar, { once: true });
      }
    };
    const subirVolumen = async () => {
      if (!vivo || !audio) return;
      aplicarVolumen(audio, modo, gameAudio.getPrefs());
      audio.muted = false;
      if (sonando()) {
        setSenal("en_vivo");
        sfx.radioIn();
        return;
      }
      setSenal("conectando");
      try {
        await audio.play();
      } catch (err) {
        if (!vivo) return;
        if ((err as Error)?.name === "NotAllowedError") {
          audio.muted = true;
          void audio.play().catch(() => {});
          setSenal("esperando_toque");
          document.addEventListener("pointerdown", alTocar, { once: true });
        } else {
          setSenal("sin_senal");
        }
      }
    };
    function alSonar() {
      if (!vivo || !audio) return;
      if (!audio.muted) setSenal("en_vivo");
      else setSenal(puedeSonar() ? "en_vivo" : "esperando_toque");
    }
    function alEsperar() {
      if (vivo) setSenal("conectando");
    }
    function alFallar() {
      if (vivo) setSenal("sin_senal");
    }
    function alTocar() {
      void subirVolumen();
    }

    // El primer aeropuerto se sintoniza de inmediato; al girar el globo rápido
    // se espera un instante para no abrir un stream por cada destino.
    const espera = primeraVez.current || estaSintonizado(url) ? 0 : ESPERA_CAMBIO_MS;
    primeraVez.current = false;
    const timer = window.setTimeout(abrir, espera);

    // Pestaña oculta: se cortan los streams para no gastar datos; al volver,
    // se vuelve a sintonizar.
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === "hidden") pausarTodos();
      else setReintento((n) => n + 1);
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);

    return () => {
      vivo = false;
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", alTocar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      if (audio) {
        audio.removeEventListener("playing", alSonar);
        audio.removeEventListener("waiting", alEsperar);
        audio.removeEventListener("error", alFallar);
        if (audio.muted === false) sfx.radioOut();
      }
      // Se queda sintonizado en silencio un rato, por si el alumno regresa.
      liberar(url);
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [url, modo === "off", reintento]); // eslint-disable-line react-hooks/exhaustive-deps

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
