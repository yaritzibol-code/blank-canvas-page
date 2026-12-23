import { useCallback, useEffect, useRef, useState } from "react";
import { adminRtariExamen, type AdminExamenItem } from "@/lib/admin-dossier.functions";
import type { RtariSessionRecord } from "@/lib/store/rtari";
import type { CumplioItem, DebriefItem } from "@/modules/rtari/debrief";
import { EXAMEN_SECCIONES } from "@/modules/rtari/examen-formato";
import { Button, Pill } from "../ui";

const CUMPLIO: Record<
  CumplioItem,
  { texto: string; tone: "success" | "warning" | "danger" | "neutral" }
> = {
  si: { texto: "Completo", tone: "success" },
  parcial: { texto: "A medias", tone: "warning" },
  no: { texto: "No lo logró", tone: "danger" },
  sin_respuesta: { texto: "Sin respuesta", tone: "danger" },
  no_evaluable: { texto: "No evaluable", tone: "neutral" },
};

export function RtariExamenRespuestas({
  rec,
  sessionId,
}: {
  rec: RtariSessionRecord;
  sessionId: string;
}) {
  const [items, setItems] = useState<AdminExamenItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const lista = useRef<HTMLDivElement>(null);
  const pedido = useRef(0);
  const clave = rec.questionIds.join("|");

  const cargar = useCallback(async () => {
    const mio = ++pedido.current;
    setCargando(true);
    setError(null);
    try {
      const r = await adminRtariExamen({
        data: { userId: rec.userId, sessionId, itemIds: clave ? clave.split("|") : [] },
      });
      if (mio !== pedido.current) return;
      if ("error" in r) setError(r.error);
      else setItems(r.items);
    } catch {
      if (mio === pedido.current) setError("No se pudieron cargar las respuestas.");
    }
    if (mio === pedido.current) setCargando(false);
  }, [rec.userId, sessionId, clave]);

  useEffect(() => {
    setItems(null);
    void cargar();
    return () => {
      pedido.current++;
    };
  }, [cargar]);

  const soloUno = (activo: HTMLAudioElement) => {
    lista.current?.querySelectorAll("audio").forEach((a) => {
      if (a !== activo) a.pause();
    });
  };

  const hechos = new Map<number, DebriefItem>((rec.debrief?.items ?? []).map((x) => [x.n, x]));
  const clips = new Map((rec.clips ?? []).map((c) => [c.n, c]));

  if (cargando && !items) return <p className="adm-hint">Cargando las respuestas grabadas…</p>;
  if (error)
    return (
      <div className="adm-rx-error">
        <p className="adm-hint">{error}</p>
        <Button size="sm" icon="refresh" onClick={() => void cargar()}>
          Reintentar
        </Button>
      </div>
    );
  if (!items || items.length === 0)
    return <p className="adm-hint">No hay respuestas grabadas de este examen.</p>;

  const grupos = [
    ...EXAMEN_SECCIONES.map((s) => ({
      nombre: s.nombre,
      items: items.filter((x) => x.seccion === s.n),
    })),
    { nombre: "Respuestas", items: items.filter((x) => x.seccion === null) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="adm-rx" ref={lista}>
      {grupos.map((g) => (
        <section key={g.nombre}>
          <h4>{g.nombre}</h4>
          {g.items.map((it) => {
            const d = hechos.get(it.n);
            const c = clips.get(it.n);
            const cumplio = d ? CUMPLIO[d.cumplio] : null;
            return (
              <article key={it.n} className="adm-rx-item">
                <header>
                  <b>{it.n}</b>
                  <strong>{it.consigna || d?.consigna || "Respuesta"}</strong>
                  {cumplio && <Pill tone={cumplio.tone}>{cumplio.texto}</Pill>}
                </header>
                <div className="adm-rx-cuerpo">
                  {it.respuestaUrl ? (
                    <audio
                      className="adm-dx-audio"
                      controls
                      preload="none"
                      src={it.respuestaUrl}
                      aria-label={`Respuesta ${it.n} del estudiante`}
                      onPlay={(e) => soloUno(e.currentTarget)}
                    >
                      <track kind="captions" />
                    </audio>
                  ) : (
                    <p className="adm-hint">La grabación de este ítem no llegó.</p>
                  )}
                  {c && !c.voz && <p className="adm-hint">El micrófono casi no detectó voz.</p>}
                  {d?.transcripcion && <p className="adm-rx-dijo">“{d.transcripcion}”</p>}
                  {(d?.logrado.length ?? 0) > 0 && <p>Logró: {d!.logrado.join("; ")}</p>}
                  {(d?.falto.length ?? 0) > 0 && <p>Faltó: {d!.falto.join("; ")}</p>}
                  {(it.estimuloUrl || it.imagen || it.tarjeta.length > 0) && (
                    <details>
                      <summary>Lo que vio y oyó</summary>
                      <div className="adm-rx-estimulo">
                        {it.imagen && <img src={it.imagen} alt="" loading="lazy" />}
                        <div>
                          {it.tarjeta.length > 0 && <p>{it.tarjeta.join(" · ")}</p>}
                          {it.oyo && <p>“{it.oyo}”</p>}
                          {it.estimuloUrl && (
                            <audio
                              className="adm-dx-audio"
                              controls
                              preload="none"
                              src={it.estimuloUrl}
                              aria-label={`Audio del ítem ${it.n}`}
                              onPlay={(e) => soloUno(e.currentTarget)}
                            >
                              <track kind="captions" />
                            </audio>
                          )}
                        </div>
                      </div>
                    </details>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ))}
      <p className="adm-hint">Los enlaces duran 1 hora. Si caducan, vuelve a abrir el examen.</p>
    </div>
  );
}
