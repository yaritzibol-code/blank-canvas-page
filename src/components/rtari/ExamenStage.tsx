import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowClockwise,
  Broadcast,
  Headphones,
  Microphone,
  SpeakerHigh,
  Stop,
  WarningCircle,
} from "@phosphor-icons/react";
import { SoundControl } from "@/components/aon/SoundControl";
import { gameAudio, type RadioHandle } from "@/lib/game-audio";
import { GrabadorExamen } from "@/lib/rtari-examen-grabador";
import { avisarSalida, subirClip, tokenActual } from "@/lib/rtari-examen-cliente";
import type { RtariClipRecord } from "@/lib/store/rtari";
import {
  EXAMEN_SECCIONES,
  type ExamenPublico,
  type ItemPublico,
} from "@/modules/rtari/examen-formato";
import { MotionLayer } from "@/components/mp/motion/MotionLayer";
import { Aproximacion } from "./vox/Aproximacion";
import { receptor } from "./vox/tarjetas";
import "./examen.css";

type Paso = "microfono" | "seccion" | "estimulo" | "preparar" | "grabar" | "guardar" | "cerrar";

type PruebaMic = "inicio" | "silencio" | "habla" | "lista" | "ruido" | "error";

export interface ResultadoExamen {
  clips: RtariClipRecord[];
  perdidos: number;
  durationSec: number;
  audio: Blob | null;
}

const RUIDO_ALTO = 0.045;
const MIN_RESPUESTA_SEG = 3;
const AVISO_FINAL_SEG = 10;
const DECISION_SEG = 12;
const ESPERA_VOZ_MS = 30_000;
const ESPERA_RADIO_MS = 60_000;
const ATERRIZAJE_MS = 2_600;
const nivelRadio = () => gameAudio.radioLevel();

const mmss = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

const degradacion = (item: ItemPublico) => (item.radio?.real || item.seccion === 3 ? 0 : 0.12);

const semilla = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function ExamenStage({
  examen,
  sessionId,
  userId,
  onFinish,
  onCancel,
}: {
  examen: ExamenPublico;
  sessionId: string;
  userId: string;
  onFinish: (r: ResultadoExamen) => void;
  onCancel: () => void;
}) {
  const [paso, setPaso] = useState<Paso>("microfono");
  const [prueba, setPrueba] = useState<PruebaMic>("inicio");
  const [i, setI] = useState(0);
  const [oidas, setOidas] = useState(0);
  const [sonando, setSonando] = useState(false);
  const [falloAudio, setFalloAudio] = useState(false);
  const [resta, setResta] = useState(0);
  const [nivel, setNivel] = useState(0);
  const [hayVoz, setHayVoz] = useState(false);
  const [pendientes, setPendientes] = useState(0);
  const [sinMic, setSinMic] = useState<"no" | "perdido" | "conectando" | "fallo">("no");
  const [vuelta, setVuelta] = useState(0);

  const grabador = useRef<GrabadorExamen | null>(null);
  const radio = useRef<RadioHandle | null>(null);
  const voz = useRef<HTMLAudioElement | null>(null);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
  const subidas = useRef<Promise<void>[]>([]);
  const clips = useRef<RtariClipRecord[]>([]);
  const usado = useRef(0);
  const cerrado = useRef(false);
  const token = useRef("");
  const turno = useRef(0);
  const terminando = useRef(false);
  const arrancando = useRef(false);

  const item = examen.items[i]!;
  const seccion = EXAMEN_SECCIONES.find((s) => s.n === item.seccion)!;
  const total = examen.items.length;

  const pararSonido = useCallback(() => {
    radio.current?.stop();
    radio.current = null;
    if (voz.current) {
      voz.current.onended = null;
      voz.current.onerror = null;
      voz.current.pause();
      voz.current = null;
    }
    setSonando(false);
  }, []);

  const pararReloj = useCallback(() => {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
  }, []);

  const contar = useCallback(
    (seg: number, alTerminar: () => void, alAvisar?: () => void) => {
      pararReloj();
      const fin = performance.now() + seg * 1000;
      let avisado = false;
      setResta(seg);
      reloj.current = setInterval(() => {
        const r = (fin - performance.now()) / 1000;
        setResta(Math.max(0, r));
        if (alAvisar && !avisado && r <= AVISO_FINAL_SEG) {
          avisado = true;
          alAvisar();
        }
        if (r <= 0) {
          pararReloj();
          alTerminar();
        }
      }, 100);
    },
    [pararReloj],
  );

  const decir = useCallback((url: string, alTerminar: () => void) => {
    const el = new Audio(url);
    const prefs = gameAudio.getPrefs();
    el.volume = prefs.muted ? 0 : Math.min(1, prefs.master * prefs.voice);
    voz.current = el;
    setSonando(true);
    let listo = false;
    const tope = window.setTimeout(() => {
      el.pause();
      fin();
    }, ESPERA_VOZ_MS);
    const fin = () => {
      window.clearTimeout(tope);
      if (listo || voz.current !== el) return;
      listo = true;
      setSonando(false);
      alTerminar();
    };
    el.onended = fin;
    el.onerror = fin;
    void el.play().catch(fin);
  }, []);

  useEffect(() => {
    void tokenActual().then((t) => {
      token.current = t;
    });
    const alOcultar = () => {
      if (cerrado.current) return;
      cerrado.current = true;
      avisarSalida(sessionId, usado.current, token.current);
    };
    window.addEventListener("pagehide", alOcultar);
    return () => {
      window.removeEventListener("pagehide", alOcultar);
      turno.current++;
      pararSonido();
      pararReloj();
      void grabador.current?.cerrar();
      if (!cerrado.current) {
        cerrado.current = true;
        avisarSalida(sessionId, usado.current, token.current);
      }
    };
  }, [sessionId, pararSonido, pararReloj]);

  const probarMicrofono = useCallback(async () => {
    const g = grabador.current ?? new GrabadorExamen();
    grabador.current = g;
    setPrueba("silencio");
    try {
      await g.abrir();
    } catch {
      setPrueba("error");
      return;
    }
    let acumulado = 0;
    let escuchando = false;
    let previo = performance.now();
    g.onNivel((n, v) => {
      setNivel(n);
      setHayVoz(v);
      const ahora = performance.now();
      if (escuchando && v) acumulado += ahora - previo;
      previo = ahora;
      if (escuchando && acumulado > 900) {
        escuchando = false;
        gameAudio.play("ui_confirm", { volume: 0.7 });
        setPrueba("lista");
      }
    });
    g.onMicPerdido(() => {
      if (cerrado.current) return;
      turno.current++;
      arrancando.current = false;
      pararSonido();
      pararReloj();
      void g.terminar();
      setSinMic("perdido");
    });
    const ruido = await g.medirRuido();
    if (ruido > RUIDO_ALTO) {
      setPrueba("ruido");
      return;
    }
    setPrueba("habla");
    escuchando = true;
  }, [pararReloj, pararSonido]);

  const reconectar = useCallback(async () => {
    setSinMic("conectando");
    try {
      await grabador.current!.reconectar();
    } catch {
      setSinMic("fallo");
      return;
    }
    setSinMic("no");
    setPaso((p) => {
      if (p === "microfono" || p === "seccion" || p === "cerrar") return p;
      return "estimulo";
    });
    setOidas(0);
    setFalloAudio(false);
    setVuelta((v) => v + 1);
  }, []);

  const empezar = useCallback(() => {
    const p = gameAudio.getPrefs();
    if (p.muted || p.master < 0.4 || p.voice < 0.4)
      gameAudio.setPrefs({
        muted: false,
        master: Math.max(p.master, 0.8),
        voice: Math.max(p.voice, 0.8),
      });
    gameAudio.play("exam_start", { volume: 0.7 });
    setPaso("seccion");
  }, []);

  const guardar = useCallback(
    async (grabado = true) => {
      if (terminando.current || (grabado && !grabador.current?.vivo)) return;
      terminando.current = true;
      void tokenActual().then((t) => {
        if (t) token.current = t;
      });
      pararReloj();
      pararSonido();
      setPaso("guardar");
      gameAudio.play("ui_confirm", { volume: 0.6 });
      if (grabado) {
        const n = item.n;
        const clip = await grabador.current!.terminar();
        usado.current += clip.seg;
        setPendientes((p) => p + 1);
        subidas.current.push(
          subirClip(userId, sessionId, n, clip).then((ok) => {
            if (ok) clips.current.push({ n, ext: clip.ext, seg: clip.seg, voz: clip.voz });
            setPendientes((p) => p - 1);
          }),
        );
      }
      terminando.current = false;
      if (i + 1 >= total) {
        setPaso("cerrar");
        const aterrizaje = new Promise((r) => window.setTimeout(r, ATERRIZAJE_MS));
        await Promise.all(subidas.current);
        const audio = (await grabador.current?.cerrar()) ?? null;
        await aterrizaje;
        cerrado.current = true;
        gameAudio.play("exam_end", { volume: 0.7 });
        onFinish({
          clips: [...clips.current].sort((a, b) => a.n - b.n),
          perdidos: total - clips.current.length,
          durationSec: Math.round(usado.current),
          audio,
        });
        return;
      }
      const sig = examen.items[i + 1]!;
      setI(i + 1);
      setOidas(0);
      setFalloAudio(false);
      setPaso(sig.seccion !== item.seccion ? "seccion" : "estimulo");
    },
    [
      examen.items,
      i,
      item.n,
      item.seccion,
      onFinish,
      pararReloj,
      pararSonido,
      sessionId,
      total,
      userId,
    ],
  );

  const guardarRef = useRef(guardar);
  guardarRef.current = guardar;

  const grabar = useCallback(() => {
    if (arrancando.current) return;
    arrancando.current = true;
    const mio = ++turno.current;
    pararSonido();
    pararReloj();
    gameAudio.play("count_go", { volume: 0.8 });
    window.setTimeout(() => {
      arrancando.current = false;
      if (turno.current !== mio) return;
      grabador.current?.empezar();
      setPaso("grabar");
      contar(
        item.respSeg,
        () => void guardarRef.current(),
        () => gameAudio.play("timer_warning", { volume: 0.35 }),
      );
    }, 320);
  }, [contar, item.respSeg, pararReloj, pararSonido]);

  const preparar = useCallback(() => {
    pararSonido();
    setPaso("preparar");
    contar(item.prepSeg, grabar);
  }, [contar, grabar, item.prepSeg, pararSonido]);

  const oirRadio = useCallback(
    (alTerminar?: () => void) => {
      if (!item.radio) return;
      const mio = ++turno.current;
      pararReloj();
      setSonando(true);
      setFalloAudio(false);
      setOidas((n) => n + 1);
      const fallar = () => {
        if (turno.current !== mio) return;
        turno.current++;
        window.clearTimeout(tope);
        setSonando(false);
        setOidas((n) => Math.max(0, n - 1));
        setFalloAudio(true);
      };
      const tope = window.setTimeout(() => {
        radio.current?.stop();
        fallar();
      }, ESPERA_RADIO_MS);
      radio.current = gameAudio.playRadio(item.radio.audio, {
        degrade: degradacion(item),
        seed: semilla(item.id),
        onEnd: () => {
          window.clearTimeout(tope);
          if (turno.current !== mio) return;
          setSonando(false);
          alTerminar?.();
        },
        onError: fallar,
      });
    },
    [item, pararReloj],
  );

  const prepararRef = useRef(preparar);
  prepararRef.current = preparar;
  const esperarDecision = useCallback(() => {
    contar(DECISION_SEG, () => prepararRef.current());
  }, [contar]);

  useEffect(() => {
    if (paso !== "estimulo" || sinMic !== "no") return;
    const mio = ++turno.current;
    const vigente = () => turno.current === mio;
    const seguir = () => {
      if (!vigente()) return;
      if (item.radio) oirRadio(esperarDecision);
      else preparar();
    };
    const t = window.setTimeout(() => {
      if (!vigente()) return;
      if (item.pregunta.audio) decir(item.pregunta.audio, seguir);
      else seguir();
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, i, vuelta, sinMic]);

  useEffect(() => {
    const sig = examen.items[paso === "microfono" ? 0 : i + 1];
    if (!sig) return;
    for (const url of [sig.radio?.audio, sig.pregunta.audio]) {
      if (!url) continue;
      const el = new Audio();
      el.preload = "auto";
      el.src = url;
    }
    if (sig.imagen) new Image().src = sig.imagen;
  }, [examen.items, i, paso]);

  useEffect(() => {
    let candado: { release: () => Promise<void> } | null = null;
    let vivo = true;
    const pedir = () => {
      if (document.visibilityState !== "visible") return;
      void (
        navigator as Navigator & {
          wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
        }
      ).wakeLock
        ?.request("screen")
        .then((c) => {
          if (vivo) candado = c;
          else void c.release();
        })
        .catch(() => {});
    };
    pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", pedir);
      void candado?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (paso !== "seccion" || sinMic !== "no") return;
    const intro = examen.intro[`s${item.seccion}` as "s1" | "s2" | "s3"];
    const mio = ++turno.current;
    const t = window.setTimeout(() => {
      if (turno.current === mio) decir(intro.audio, () => undefined);
    }, 400);
    return () => {
      window.clearTimeout(t);
      pararSonido();
    };
  }, [paso, sinMic, item.seccion, examen.intro, decir, pararSonido]);

  const restanOidas = item.radio ? item.radio.reproducciones - oidas : 0;
  const totalPaso =
    paso === "grabar" ? item.respSeg : paso === "preparar" ? item.prepSeg : DECISION_SEG;
  const progreso = Math.min(1, Math.max(0, resta / totalPaso));
  const grabados = paso === "grabar" ? item.respSeg - resta : 0;
  const indices = useMemo(
    () => EXAMEN_SECCIONES.map((s) => examen.items.filter((x) => x.seccion === s.n)),
    [examen.items],
  );

  const abierta = paso === "microfono" || paso === "seccion" || paso === "cerrar";
  const vista = (
    <Aproximacion
      item={paso === "microfono" ? 0 : paso === "cerrar" ? total : item.n - 1}
      total={total}
      seccion={abierta ? 0 : item.seccion}
      abierta={abierta}
      texto={paso === "seccion" ? "izquierda" : "centro"}
      pausa={paso === "grabar"}
    />
  );

  if (paso === "microfono")
    return (
      <section className="rx-stage rx-check" aria-label="Prueba de micrófono">
        {vista}
        <h2>Prueba tu micrófono</h2>
        <div className={`rx-orb is-${prueba}`} aria-hidden="true">
          <span style={{ transform: `scale(${1 + nivel * 0.35})` }} />
          <Microphone size={46} weight="duotone" />
        </div>
        <p className="rx-check-msg" role="status">
          {prueba === "inicio" &&
            "Ponte audífonos y busca un lugar callado. El examen dura cerca de 30 minutos."}
          {prueba === "silencio" &&
            "Guarda silencio un momento. Estoy midiendo el ruido del lugar."}
          {prueba === "habla" && "Ahora di en voz alta: “I am ready for the exam.”"}
          {prueba === "lista" && "Te escucho bien. Cuando empieces, contesta siempre en inglés."}
          {prueba === "ruido" &&
            "Hay mucho ruido de fondo y podría afectar tu calificación. Cámbiate de lugar o usa audífonos con micrófono."}
          {prueba === "error" &&
            "No pude usar tu micrófono. Dale permiso en el navegador y vuelve a intentarlo."}
        </p>
        <div className="rx-actions">
          {prueba === "lista" ? (
            <button type="button" className="rx-btn is-gold" onClick={empezar}>
              Empezar examen
            </button>
          ) : (
            <button
              type="button"
              className="rx-btn is-gold"
              disabled={prueba === "silencio" || prueba === "habla"}
              onClick={() => void probarMicrofono()}
            >
              {prueba === "inicio" ? "Probar micrófono" : "Probar otra vez"}
            </button>
          )}
          {prueba === "ruido" && (
            <button type="button" className="rx-btn" onClick={empezar}>
              Seguir de todos modos
            </button>
          )}
          <button type="button" className="rx-btn is-plain" onClick={onCancel}>
            Volver
          </button>
        </div>
      </section>
    );

  if (paso === "cerrar")
    return (
      <section className="rx-stage rx-check" aria-live="polite">
        {vista}
        <h2>Guardando tus respuestas</h2>
        <div className="rx-loader" aria-hidden="true" />
        <p className="rx-check-msg">
          {pendientes > 0
            ? `Faltan ${pendientes} grabaciones por subir. No cierres esta pantalla.`
            : "Listo. Ahora se califican."}
        </p>
      </section>
    );

  return (
    <section className="rx-stage" data-seccion={item.seccion} data-paso={paso}>
      {vista}
      <header className="rx-top">
        <ol className="rx-secciones" aria-label="Avance del examen">
          {EXAMEN_SECCIONES.map((s, k) => (
            <li key={s.n} aria-current={s.n === item.seccion ? "step" : undefined}>
              <span>{s.nombre}</span>
              <i>
                {indices[k]!.map((x) => (
                  <b
                    key={x.id}
                    className={x.n < item.n ? "is-done" : x.n === item.n ? "is-now" : undefined}
                  />
                ))}
              </i>
            </li>
          ))}
        </ol>
        <div className="rx-top-fin">
          <SoundControl />
          <p className="rx-cuenta">
            <strong>{item.n}</strong> / {total}
          </p>
        </div>
      </header>

      {sinMic !== "no" && (
        <div className="rx-aviso" role="alert">
          <WarningCircle size={22} weight="fill" />
          <p>
            {sinMic === "fallo"
              ? "Sigo sin encontrar tu micrófono. Revisa el cable o el Bluetooth y vuelve a intentarlo."
              : "Se desconectó tu micrófono. El examen está en pausa y este ítem empieza otra vez."}
          </p>
          <button
            type="button"
            className="rx-btn is-gold"
            disabled={sinMic === "conectando"}
            onClick={() => void reconectar()}
          >
            Reconectar
          </button>
        </div>
      )}

      {paso === "seccion" ? (
        <div className="rx-portada">
          <p className="rx-kicker">Sección {seccion.n} de 3</p>
          <h2>{seccion.nombre}</h2>
          <p>{seccion.descripcion}</p>
          <button
            type="button"
            className="rx-btn is-gold"
            onClick={() => {
              pararSonido();
              setPaso("estimulo");
            }}
          >
            Empezar sección {seccion.n}
          </button>
        </div>
      ) : (
        <div className="rx-cuerpo" key={item.bloque} inert={sinMic !== "no"}>
          <div className="rx-escena">
            {item.imagen ? (
              <img src={item.imagen} alt="Imagen del examen" draggable={false} />
            ) : (
              <div className="rx-radio" aria-hidden="true">
                <img src="/ingles/vhf.webp" alt="" />
                <MotionLayer
                  fija
                  scene={receptor}
                  params={{
                    estado: oidas === 0 ? "espera" : sonando ? "recibe" : "fin",
                    nivel: nivelRadio,
                  }}
                />
              </div>
            )}
          </div>

          <div className="rx-tarea">
            {item.indicativo && (
              <div className="rx-tarjeta">
                <p>
                  <Broadcast size={18} weight="duotone" /> Your callsign:{" "}
                  <strong>{item.indicativo}</strong>
                </p>
                <ul>
                  {item.tarjeta?.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                  {item.datos?.map((l) => (
                    <li key={l} className="is-nuevo">
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="rx-pregunta">{item.pregunta.texto}</p>

            <div className="rx-control" aria-live="polite">
              {paso === "estimulo" && (
                <>
                  {falloAudio ? (
                    <p className="rx-estado">No cargó el audio. Revisa tu conexión.</p>
                  ) : (
                    <p className="rx-estado">
                      {sonando ? (
                        <>
                          <SpeakerHigh size={18} weight="duotone" /> Escucha con atención
                        </>
                      ) : item.radio && oidas > 0 ? (
                        `Tu respuesta empieza en ${Math.ceil(resta)} s`
                      ) : (
                        "Prepárate"
                      )}
                    </p>
                  )}
                  <div className="rx-actions">
                    {item.radio && !sonando && oidas > 0 && restanOidas > 0 && !falloAudio && (
                      <button
                        type="button"
                        className="rx-btn"
                        onClick={() => oirRadio(esperarDecision)}
                      >
                        <ArrowClockwise size={18} weight="bold" />
                        {item.seccion === 3 ? "Say again" : "Oír otra vez"}
                      </button>
                    )}
                    {falloAudio && (
                      <>
                        <button
                          type="button"
                          className="rx-btn is-gold"
                          onClick={() => oirRadio(esperarDecision)}
                        >
                          <ArrowClockwise size={18} weight="bold" /> Reintentar
                        </button>
                        <button
                          type="button"
                          className="rx-btn"
                          onClick={() => void guardar(false)}
                        >
                          Saltar, no cuenta en contra
                        </button>
                      </>
                    )}
                    {!sonando && oidas > 0 && !falloAudio && (
                      <button type="button" className="rx-btn is-gold" onClick={preparar}>
                        Contestar
                      </button>
                    )}
                  </div>
                </>
              )}

              {paso === "preparar" && (
                <>
                  <p className="rx-estado">
                    <Headphones size={18} weight="duotone" /> Piensa tu respuesta
                  </p>
                  <div className="rx-actions">
                    <Aro valor={progreso} texto={String(Math.ceil(resta))} />
                    <button type="button" className="rx-btn is-gold" onClick={grabar}>
                      Contestar ya
                    </button>
                  </div>
                </>
              )}

              {(paso === "grabar" || paso === "guardar") && (
                <>
                  <p className="rx-estado is-rec">
                    <b /> {paso === "grabar" ? "Grabando. Habla en inglés." : "Guardando"}
                  </p>
                  <div className="rx-actions">
                    <Aro valor={progreso} texto={mmss(resta)} alerta={resta <= AVISO_FINAL_SEG} />
                    <Medidor nivel={paso === "grabar" ? nivel : 0} hayVoz={hayVoz} />
                    <button
                      type="button"
                      className="rx-btn"
                      disabled={paso === "guardar" || grabados < MIN_RESPUESTA_SEG}
                      onClick={() => void guardar()}
                    >
                      <Stop size={18} weight="fill" /> Terminar respuesta
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Aro({ valor, texto, alerta }: { valor: number; texto: string; alerta?: boolean }) {
  const r = 27;
  const c = 2 * Math.PI * r;
  return (
    <span
      className={`rx-aro${alerta ? " is-alerta" : ""}`}
      role="timer"
      aria-label={`Quedan ${texto}`}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={r} />
        <circle cx="32" cy="32" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - valor)} />
      </svg>
      <b>{texto}</b>
    </span>
  );
}

function Medidor({ nivel, hayVoz }: { nivel: number; hayVoz: boolean }) {
  return (
    <span className={`rx-medidor${hayVoz ? " is-on" : ""}`} aria-hidden="true">
      {Array.from({ length: 16 }, (_, k) => (
        <i key={k} className={nivel * 16 > k ? "is-on" : undefined} />
      ))}
    </span>
  );
}
