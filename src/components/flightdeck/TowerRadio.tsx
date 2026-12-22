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
import {
  estaSintonizado,
  liberar,
  marcarEnUso,
  pausarTodos,
  preconectar,
  sintonizar,
  soltar,
} from "./torre-pool";

type Modo = "ambiente" | "protagonista" | "off";
type Senal = "sin_radio" | "conectando" | "en_vivo" | "esperando_toque" | "sin_senal" | "apagada";

const MODO_KEY = "fp.torre.modo";
const VOLUMEN: Record<Exclude<Modo, "off">, number> = { ambiente: 0.16, protagonista: 0.9 };
/** Espera antes de cambiar de stream: girar el globo rápido no abre 5. */
const ESPERA_CAMBIO_MS = 250;
const SIN_AUDIO_MS = 12_000;
const REINTENTOS_MS = [3_000, 8_000, 20_000, 60_000];

const ICAO: Record<string, string> = {
  LAX: "klax",
  MEX: "mmmx",
  BOG: "skbo",
  MIA: "kmia",
  GRU: "sbgr",
  JFK: "kjfk",
};

function abrirLiveAtc(code: string) {
  window.open(
    `https://www.liveatc.net/search/?icao=${ICAO[code]}`,
    "liveatc",
    "popup,width=520,height=720,noopener",
  );
}

function leerModo(): Modo {
  if (typeof window === "undefined") return "ambiente";
  const v = window.localStorage.getItem(MODO_KEY);
  return v === "protagonista" || v === "off" ? v : "ambiente";
}

export function presintonizarTorre(code: string) {
  if (typeof window === "undefined" || leerModo() === "off") return;
  const url = (getConfig().torreStreams?.[code] ?? "").trim();
  if (!url) return;
  preconectar(url);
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
    let intento = 0;
    let reloj = 0;
    const sonando = () => !!audio && !audio.paused && audio.readyState >= 3;
    const puedeSonar = () =>
      (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
        ?.hasBeenActive ?? false;

    const abrir = () => {
      if (!vivo) return;
      window.clearTimeout(reloj);
      quitarOyentes();
      audio = sintonizar(url);
      if (!audio) return;
      reloj = window.setTimeout(alFallar, SIN_AUDIO_MS);
      marcarEnUso(url);
      audioRef.current = audio;
      audio.addEventListener("playing", alSonar);
      audio.addEventListener("waiting", alEsperar);
      audio.addEventListener("error", alFallar);
      audio.addEventListener("ended", alFallar);
      if (puedeSonar()) void subirVolumen();
      else {
        if (intento === 0) setSenal(sonando() ? "esperando_toque" : "conectando");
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
      if (intento === 0) setSenal("conectando");
      try {
        await audio.play();
      } catch (err) {
        if (!vivo) return;
        if ((err as Error)?.name === "NotAllowedError") {
          audio.muted = true;
          void audio.play().catch(() => {});
          setSenal("esperando_toque");
          document.addEventListener("pointerdown", alTocar, { once: true });
        } else if ((err as Error)?.name !== "AbortError") {
          alFallar();
        }
      }
    };
    function alSonar() {
      if (!vivo || !audio) return;
      window.clearTimeout(reloj);
      intento = 0;
      if (!audio.muted) setSenal("en_vivo");
      else setSenal(puedeSonar() ? "en_vivo" : "esperando_toque");
    }
    function alEsperar() {
      if (!vivo) return;
      if (intento === 0) setSenal("conectando");
      window.clearTimeout(reloj);
      reloj = window.setTimeout(alFallar, SIN_AUDIO_MS);
    }
    function alFallar() {
      if (!vivo || !audio) return;
      window.clearTimeout(reloj);
      quitarOyentes();
      audio = null;
      audioRef.current = null;
      soltar(url);
      setSenal("sin_senal");
      const espera = REINTENTOS_MS[intento];
      intento += 1;
      if (espera) reloj = window.setTimeout(abrir, espera);
    }
    function quitarOyentes() {
      if (!audio) return;
      audio.removeEventListener("playing", alSonar);
      audio.removeEventListener("waiting", alEsperar);
      audio.removeEventListener("error", alFallar);
      audio.removeEventListener("ended", alFallar);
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
      window.clearTimeout(reloj);
      quitarOyentes();
      document.removeEventListener("pointerdown", alTocar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      if (audio) {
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

  if (!url && !ICAO[code]) return null;

  const cambiar = (m: Modo) => {
    setModo(m);
    window.localStorage.setItem(MODO_KEY, m);
  };
  const estadoTexto: Record<Senal, string> = {
    sin_radio: "Disponible en LiveATC",
    conectando: "Sintonizando…",
    en_vivo: "En vivo",
    esperando_toque: "Toca para escuchar",
    sin_senal: "Sin señal aquí",
    apagada: "Apagada",
  };

  return (
    <div className={`fd-tower is-${senal}`} role="group" aria-label={`Radio de torre de ${code}`}>
      <span className="fd-tower-label">
        <span className="fd-tower-dot" aria-hidden />
        TORRE {code}
        <small aria-live="polite">
          {prefs.muted && modo !== "off" && url ? "Sonido silenciado" : estadoTexto[senal]}
        </small>
      </span>
      {ICAO[code] && (
        <button type="button" className="fd-tower-liveatc" onClick={() => abrirLiveAtc(code)}>
          {senal === "sin_radio" || senal === "sin_senal" ? "Escuchar en LiveATC" : "LiveATC"} ↗
        </button>
      )}
      {url && (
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
      )}
    </div>
  );
}

function aplicarVolumen(audio: HTMLAudioElement, modo: Modo, prefs: AudioPrefs) {
  const base = modo === "off" ? 0 : VOLUMEN[modo];
  audio.volume = prefs.muted ? 0 : Math.max(0, Math.min(1, base * prefs.master));
}
