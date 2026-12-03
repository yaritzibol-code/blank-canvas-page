/**
 * Cobertura de láminas por módulo.
 *
 * Cruza cuántas preguntas piden una figura contra cuántas de esas figuras
 * existen realmente en su bucket, para que un hueco (como el del Embraer 190,
 * donde las imágenes estaban subidas pero sin ligar) se vea de inmediato.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cloudEnabled } from "@/lib/store/cloud";
import { EmptyState, ErrorState, Meter, Panel, Pill, SkeletonRows } from "./ui";
import { useDemoMode } from "./ui-extra-audit";

interface Row {
  fuente: string;
  bucket: string;
  preguntas: number;
  con_lamina: number;
  laminas_distintas: number;
  laminas_existentes: number;
}

const NOMBRE: Record<string, string> = {
  CIAAC: "Banco CIAAC",
  ATP: "ATP",
  JEPP: "Jeppesen",
  PHAK: "PHAK",
  LAOF: "Embraer 190",
  LEG: "Legislación",
  ANX10: "Anexo 10",
};

export function LaminasAudit() {
  const demo = useDemoMode();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    if (!cloudEnabled()) return;
    void (async () => {
      try {
        const { data, error: err } = await supabase.rpc("admin_lamina_cobertura");
        if (!vivo) return;
        if (err) setError(err.message);
        else setRows((data ?? []) as unknown as Row[]);
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : "Sin respuesta de la base de datos");
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const conLaminas = (rows ?? []).filter((r) => Number(r.con_lamina) > 0);
  const conHuecos = conLaminas.filter(
    (r) => Number(r.laminas_distintas) > Number(r.laminas_existentes),
  ).length;

  return (
    <Panel
      icon="book"
      title="Láminas de las preguntas"
      subtitle="Figuras que piden las preguntas contra las que existen en su bucket."
      actions={
        rows &&
        conLaminas.length > 0 && (
          <Pill size="sm" tone={conHuecos ? "danger" : "success"} dot>
            {conHuecos ? `${conHuecos} con figuras faltantes` : "Cobertura completa"}
          </Pill>
        )
      }
    >
      {demo ? (
        <EmptyState
          compact
          icon="cloud"
          title="Sin base en modo demo"
          text="La cobertura se revisa contra los buckets reales."
        />
      ) : error ? (
        <ErrorState title="No se pudo revisar la cobertura" detail={error} />
      ) : !rows ? (
        <SkeletonRows rows={3} />
      ) : conLaminas.length === 0 ? (
        <EmptyState compact icon="book" title="Ningún módulo tiene preguntas con figura" />
      ) : (
        <>
          <ul className="adm-au-health">
            {conLaminas.map((r) => {
              const distintas = Number(r.laminas_distintas);
              const existentes = Number(r.laminas_existentes);
              const faltan = distintas - existentes;
              const pct = distintas > 0 ? (existentes * 100) / distintas : 100;
              return (
                <li key={r.fuente}>
                  <span className="adm-au-health-label">
                    <span className="adm-strong">{NOMBRE[r.fuente] ?? r.fuente}</span>
                    <span className="adm-cell-sub">
                      {Number(r.con_lamina).toLocaleString("es-MX")} preguntas con figura
                    </span>
                  </span>
                  <Meter
                    value={pct}
                    tone={faltan === 0 ? "success" : "danger"}
                    width={110}
                    showValue={false}
                    label={`Cobertura de ${NOMBRE[r.fuente] ?? r.fuente}`}
                  />
                  <span className="adm-au-health-value">
                    {existentes} / {distintas}
                  </span>
                  <Pill
                    size="sm"
                    tone={faltan === 0 ? "success" : "danger"}
                    icon={faltan === 0 ? "check" : "alert"}
                  >
                    {faltan === 0 ? "Completa" : `Faltan ${faltan}`}
                  </Pill>
                </li>
              );
            })}
          </ul>
          {conHuecos > 0 && (
            <p className="adm-muted" style={{ fontSize: 12.5, marginTop: 8 }}>
              Los módulos marcados en rojo tienen preguntas que piden una figura que todavía no se
              ha subido.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
