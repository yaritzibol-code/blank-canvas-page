/**
 * Control de sonido de los juegos: silencio general y volumen por bus
 * (efectos, música y voces). Las preferencias se guardan en el navegador.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { gameAudio, type AudioPrefs } from "@/lib/game-audio";

const subscribe = (l: () => void) => gameAudio.subscribe(l);
const snapshot = () => gameAudio.getPrefs();
const serverSnapshot = (): AudioPrefs => ({
  muted: false,
  master: 0.9,
  sfx: 0.8,
  music: 0.35,
  voice: 1,
  ui: true,
});

export function useAudioPrefs(): AudioPrefs {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 9h3l5-4v14l-5-4H4z" />
      {muted ? (
        <path d="M16 9l5 6M21 9l-5 6" />
      ) : (
        <>
          <path d="M16 9a4 4 0 0 1 0 6" />
          <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      )}
    </svg>
  );
}

export function SoundControl({ labels = "es" }: { labels?: "es" | "en" }) {
  const prefs = useAudioPrefs();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const t =
    labels === "en"
      ? {
          title: "Sound",
          mute: "Mute all",
          sfx: "Effects",
          music: "Music",
          voice: "Voices",
          ui: "Interface clicks",
          test: "Test sound",
        }
      : {
          title: "Sonido",
          mute: "Silenciar todo",
          sfx: "Efectos",
          music: "Música",
          voice: "Voces",
          ui: "Clics de la interfaz",
          test: "Probar sonido",
        };

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  const slider = (key: "sfx" | "music" | "voice", label: string) => (
    <label className="snd-row">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={prefs[key]}
        onChange={(e) => gameAudio.setPrefs({ [key]: Number(e.target.value) })}
        aria-label={label}
      />
    </label>
  );

  return (
    <div className="snd" ref={ref}>
      <button
        type="button"
        className={`snd-btn${prefs.muted ? " is-muted" : ""}`}
        aria-label={t.title}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <SpeakerIcon muted={prefs.muted} />
      </button>
      {open && (
        <div className="snd-pop" role="dialog" aria-label={t.title}>
          <strong>{t.title}</strong>
          <label className="snd-row is-toggle">
            <span>{t.mute}</span>
            <input
              type="checkbox"
              checked={prefs.muted}
              onChange={(e) => gameAudio.setPrefs({ muted: e.target.checked })}
            />
          </label>
          {slider("sfx", t.sfx)}
          {slider("music", t.music)}
          {slider("voice", t.voice)}
          <label className="snd-row is-toggle">
            <span>{t.ui}</span>
            <input
              type="checkbox"
              checked={prefs.ui !== false}
              onChange={(e) => gameAudio.setPrefs({ ui: e.target.checked })}
            />
          </label>
          <button type="button" className="snd-test" onClick={() => gameAudio.play("correct")}>
            {t.test}
          </button>
        </div>
      )}
    </div>
  );
}
