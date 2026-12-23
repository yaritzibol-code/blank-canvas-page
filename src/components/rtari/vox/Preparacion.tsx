import { useEffect, useRef, useState, type ReactNode } from "react";
import { MotionLayer } from "@/components/mp/motion/MotionLayer";
import type { SceneMaker } from "@/components/mp/motion/engine";
import { Icon } from "@/components/ui/fp-icon";
import { esExamenRtari, type RtariSessionRecord } from "@/lib/store";
import {
  RTARI_NIVEL_DEFS,
  RTARI_PRESETS_PREGUNTAS,
  RTARI_VOICE_DEFS,
  type RtariNivel,
  type RtariVoice,
} from "@/modules/rtari/config";
import { rubricaAnterior } from "@/modules/rtari/debrief";
import { EXAMEN_SECCIONES } from "@/modules/rtari/examen-formato";
import { ICAO_NIVEL_OPERACIONAL, ICAO_SKILLS, icaoLevel } from "@/modules/rtari/icao";
import { RTARI_BLOQUES, RTARI_TOTAL, type RtariBloque } from "@/modules/rtari/questions";
import { barrido, enlace, mensajes, mirada } from "./tarjetas";

function useVisto<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [visto, setVisto] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setVisto(true);
        io.disconnect();
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, visto };
}

const PORTADAS: { img: string; escena: SceneMaker<null> }[] = [
  { img: "/ingles/vhf.webp", escena: mensajes },
  { img: "/flightdeck/foto-avion-pista.webp", escena: mirada },
  { img: "/ingles/atc.webp", escena: enlace },
];

export function Secciones({ onMirar }: { onMirar: (n: number) => void }) {
  return (
    <section className="vx-bloque" aria-labelledby="vx-secciones">
      <h2 id="vx-secciones">Tus tres secciones</h2>
      <ol className="vx-tarjetas">
        {EXAMEN_SECCIONES.map((s, i) => (
          <li key={s.n} onPointerEnter={() => onMirar(s.n)} onPointerLeave={() => onMirar(0)}>
            <div className="vx-tarjeta-foto">
              <img src={PORTADAS[i]!.img} alt="" loading="lazy" decoding="async" />
              <MotionLayer scene={PORTADAS[i]!.escena} params={null} />
            </div>
            <div className="vx-tarjeta-texto">
              <h3>{s.nombre}</h3>
              <b>{s.items} ítems</b>
              <p>{s.descripcion}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="vx-nota">
        La AFAC publica que su examen es en plataforma, con 20 ítems en 3 secciones y comprensión
        auditiva aparte. No publica qué trae cada sección: este reparto es de FlightPath.
      </p>
    </section>
  );
}

export function PlanEntrevista({
  numPreguntas,
  setNumPreguntas,
  bloque,
  setBloque,
  voice,
  setVoice,
  nivel,
  setNivel,
}: {
  numPreguntas: number;
  setNumPreguntas: (n: number) => void;
  bloque: RtariBloque | "todos";
  setBloque: (b: RtariBloque | "todos") => void;
  voice: RtariVoice;
  setVoice: (v: RtariVoice) => void;
  nivel: RtariNivel;
  setNivel: (n: RtariNivel) => void;
}) {
  const tema = RTARI_BLOQUES.find((b) => b.id === bloque);
  return (
    <section className="vx-bloque vx-plan" aria-labelledby="vx-plan">
      <h2 id="vx-plan">Arma tu entrevista</h2>
      <div className="vx-plan-rejilla">
        <fieldset>
          <legend>Cuántas preguntas</legend>
          <div className="vx-dial">
            {RTARI_PRESETS_PREGUNTAS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === numPreguntas}
                aria-label={`${n} preguntas`}
                onClick={() => setNumPreguntas(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <p>
            {numPreguntas <= 5
              ? "Cerca de 5 minutos."
              : numPreguntas <= 8
                ? "Cerca de 10 minutos."
                : "Cerca de 15 minutos."}{" "}
            Cada pregunta es un avión en final.
          </p>
        </fieldset>
        <fieldset>
          <legend>Sobre qué te van a preguntar</legend>
          <div className="vx-temas">
            {[{ id: "todos" as const, nombre: "Todo el banco" }, ...RTARI_BLOQUES].map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={bloque === b.id}
                onClick={() => setBloque(b.id)}
              >
                {b.nombre}
              </button>
            ))}
          </div>
          <p>{tema ? tema.descripcion : `Mezcla de las ${RTARI_TOTAL} preguntas del banco.`}</p>
        </fieldset>
        <fieldset>
          <legend>Tu sinodal</legend>
          <div className="vx-opciones">
            {RTARI_VOICE_DEFS.map((v, k) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={voice === v.id}
                onClick={() => setVoice(v.id)}
              >
                <span className="vx-voz" data-voz={k} aria-hidden="true">
                  {Array.from({ length: 9 }, (_, i) => (
                    <i key={i} style={{ animationDelay: `${(i * 191) % 800}ms` }} />
                  ))}
                </span>
                <span>
                  <strong>{v.nombre}</strong>
                  <small>{v.descripcion}</small>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Qué tan duro</legend>
          <div className="vx-opciones">
            {RTARI_NIVEL_DEFS.map((n) => (
              <button
                key={n.id}
                type="button"
                aria-pressed={nivel === n.id}
                onClick={() => setNivel(n.id)}
              >
                <span>
                  <strong>{n.nombre}</strong>
                  <small>{n.descripcion}</small>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  );
}

export interface Resumen {
  sesiones: number;
  examenes: number;
  minutos: number;
  mejorNivel: number | null;
  ultimoNivel: number | null;
  preguntasVistas: number;
}

export function TuNivel({ stats }: { stats: Resumen }) {
  const { ref, visto } = useVisto<HTMLElement>();
  const ultimo = stats.ultimoNivel;
  const mejor = stats.mejorNivel;
  return (
    <section ref={ref} className={`vx-bloque vx-nivel${visto ? " is-visto" : ""}`}>
      <div className="vx-nivel-texto">
        <h2>
          {ultimo
            ? ultimo >= ICAO_NIVEL_OPERACIONAL
              ? `Vas en nivel ${ultimo}`
              : `Vas en nivel ${ultimo}, te falta para el 4`
            : "Todavía no tienes nivel"}
        </h2>
        <p>
          {ultimo
            ? `${icaoLevel(ultimo).nombre} en tu última práctica${mejor && mejor > ultimo ? `. Tu mejor nivel es ${mejor}` : ""}.`
            : "Se calcula al terminar tu primera práctica. El 4 es el nivel operacional."}
        </p>
      </div>
      <ol className="vx-cinta" aria-hidden="true">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <li
            key={n}
            className={`${n === ICAO_NIVEL_OPERACIONAL ? "is-meta " : ""}${ultimo && n <= ultimo ? "is-lleno " : ""}${n === ultimo ? "is-hoy" : ""}`}
            style={{ transitionDelay: `${n * 90}ms` }}
          >
            <b>{n}</b>
            {n === ICAO_NIVEL_OPERACIONAL && <span>Operacional</span>}
          </li>
        ))}
      </ol>
      <dl>
        <div>
          <dt>Prácticas</dt>
          <dd>{stats.sesiones}</dd>
          <small>
            {stats.sesiones === 0
              ? "Aún no practicas"
              : `${stats.examenes} ${stats.examenes === 1 ? "examen" : "exámenes"}, ${stats.minutos} min`}
          </small>
        </div>
        <div>
          <dt>Banco cubierto</dt>
          <dd>
            {stats.preguntasVistas}
            <i>/{RTARI_TOTAL}</i>
          </dd>
          <small>Preguntas de entrevista que ya te tocaron</small>
        </div>
      </dl>
    </section>
  );
}

function estadoDe(s: RtariSessionRecord) {
  const anterior = rubricaAnterior(s.debrief);
  const def = s.nivelGlobal && !anterior ? icaoLevel(s.nivelGlobal) : null;
  const texto = !s.debrief
    ? "Sin calificar"
    : s.debrief.noEvaluable
      ? "No evaluable"
      : anterior
        ? "Rúbrica anterior"
        : def
          ? def.nombre
          : "Sin nivel global";
  return { anterior, def, texto };
}

export function Tiras({
  sesiones,
  calificando,
  puedeCalificar,
  onVer,
  onCalificar,
}: {
  sesiones: RtariSessionRecord[];
  calificando: string | null;
  puedeCalificar: boolean;
  onVer: (s: RtariSessionRecord) => void;
  onCalificar: (s: RtariSessionRecord) => void;
}) {
  const { ref, visto } = useVisto<HTMLElement>();
  return (
    <section ref={ref} className={`vx-bloque vx-tiras${visto ? " is-visto" : ""}`}>
      <h2>Tus prácticas</h2>
      <ul>
        {sesiones.slice(0, 8).map((s, i) => {
          const { anterior, def, texto } = estadoDe(s);
          const examen = esExamenRtari(s);
          const fecha = new Date(s.date).toLocaleDateString("es-MX", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          const dur = `${Math.floor(s.durationSec / 60)}:${String(s.durationSec % 60).padStart(2, "0")}`;
          const calificable = !!s.serverSessionId && (!s.debrief || anterior);
          return (
            <li
              key={s.id}
              data-modo={examen ? "examen" : "entrevista"}
              style={{ transitionDelay: `${i * 70}ms` }}
            >
              <button
                type="button"
                className="vx-tira"
                onClick={() => onVer(s)}
                disabled={!s.debrief}
              >
                <b data-pasa={def ? s.nivelGlobal! >= ICAO_NIVEL_OPERACIONAL : undefined}>
                  {def ? s.nivelGlobal : "–"}
                </b>
                <span className="vx-tira-que">
                  <strong>{examen ? "Examen" : "Entrevista"}</strong>
                  <small>{texto}</small>
                </span>
                <span className="vx-tira-dato">
                  <strong>{fecha}</strong>
                  <small>
                    {examen
                      ? `${s.questionIds.length} ítems`
                      : `${s.questionIds.length} preguntas, ${s.nivel === "exigente" ? "exigente" : "estándar"}`}
                  </small>
                </span>
                <span className="vx-tira-dato is-tiempo">
                  <strong>{dur}</strong>
                  <small>hablados</small>
                </span>
                {s.debrief && (
                  <span className="vx-tira-ir" aria-hidden="true">
                    <Icon n="chevR" size={18} />
                  </span>
                )}
              </button>
              {calificable && (
                <button
                  type="button"
                  className="vx-tira-accion"
                  onClick={() => onCalificar(s)}
                  disabled={calificando !== null || !puedeCalificar}
                >
                  {calificando === s.id ? "Calificando" : s.debrief ? "Recalificar" : "Calificar"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const EJEMPLO = [5, 4, 5, 4, 3, 5];

export function ComoSeCalifica() {
  const { ref, visto } = useVisto<HTMLElement>();
  return (
    <section ref={ref} className={`vx-bloque vx-escala${visto ? " is-visto" : ""}`}>
      <div>
        <h2>Tu área más baja manda</h2>
        <p>
          La escala de la OACI evalúa seis áreas del nivel 1 al 6, y{" "}
          <strong>tu calificación es la más baja de las seis</strong>, no el promedio. El nivel 4
          (operacional) sólo se alcanza cuando ninguna área se queda atrás. El acento no baja la
          calificación mientras no estorbe que te entiendan.
        </p>
        <p className="vx-nota">
          Esta calificación es una estimación de práctica generada por IA para orientar tu estudio.
          No tiene validez oficial ni sustituye la evaluación de la autoridad aeronáutica. Si no
          hablaste lo suficiente o el audio falló, no se inventa un nivel: te lo decimos.
        </p>
      </div>
      <figure>
        <div className="vx-barras" aria-hidden="true">
          {ICAO_SKILLS.map((a, i) => (
            <div key={a.id} className={EJEMPLO[i] === 3 ? "is-baja" : undefined}>
              <span>
                {[6, 5, 4, 3, 2, 1].map((n) => (
                  <i
                    key={n}
                    className={n <= EJEMPLO[i]! ? "is-on" : undefined}
                    style={{ transitionDelay: `${i * 70 + n * 60}ms` }}
                  />
                ))}
              </span>
              <b>{EJEMPLO[i]}</b>
              <small>{a.nombre}</small>
            </div>
          ))}
          <u />
        </div>
        <figcaption>
          Ejemplo: cinco áreas en 4 o más y comprensión en 3. El resultado es <b>nivel 3</b>.
        </figcaption>
      </figure>
    </section>
  );
}

const AREAS = ICAO_SKILLS.map((a) => a.nombre);

export function Calificando({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="vx-pagina vx-calificando" role="status">
      <div className="vx-radar">
        <MotionLayer scene={barrido} params={{ areas: AREAS }} />
      </div>
      <h2>{titulo}</h2>
      <p>{children}</p>
    </section>
  );
}
