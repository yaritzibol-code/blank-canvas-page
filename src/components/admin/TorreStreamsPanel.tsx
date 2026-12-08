/**
 * Ajustes › General › Radio de torre: la URL del stream en vivo de la torre
 * de control para cada aeropuerto del home. La alumna la escucha de fondo con
 * el aeropuerto seleccionado (ver `TowerRadio`).
 */
import { useEffect, useMemo, useState } from "react";
import { getConfig, saveConfig } from "@/lib/store";
import { DESTINATIONS } from "@/components/flightdeck/destinations";
import { Button, FormField, Panel, TextInput } from "./ui";

const valida = (url: string) => url === "" || /^https:\/\/\S+$/i.test(url);

export function TorreStreamsPanel() {
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const actual = { ...(getConfig().torreStreams ?? {}) };
    setSaved(actual);
    setDraft(actual);
  }, []);

  const cambios = useMemo(
    () => DESTINATIONS.some((d) => (draft[d.code] ?? "").trim() !== (saved[d.code] ?? "")),
    [draft, saved],
  );
  const errores = DESTINATIONS.filter((d) => !valida((draft[d.code] ?? "").trim()));

  const guardar = () => {
    if (errores.length > 0) return;
    const limpio: Record<string, string> = {};
    DESTINATIONS.forEach((d) => {
      const url = (draft[d.code] ?? "").trim();
      if (url) limpio[d.code] = url;
    });
    saveConfig({ torreStreams: limpio });
    setSaved(limpio);
    setDraft(limpio);
    setOk(true);
    window.setTimeout(() => setOk(false), 2500);
  };

  return (
    <Panel
      id="cfg-torre"
      className="adm-cm-anchor"
      icon="tower"
      title="Radio de torre"
      subtitle="Audio en vivo de cada aeropuerto del home."
      help={
        <>
          Pega la URL directa del stream de audio (https) de la torre de cada aeropuerto, por
          ejemplo la que te entregue LiveATC con su permiso. Las alumnas la oyen de fondo cuando ese
          aeropuerto está seleccionado en el home; pueden subirla o apagarla. Un campo vacío deja ese
          aeropuerto sin radio.
        </>
      }
      footer={
        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end" }}>
          {ok && <span className="adm-muted">Guardado</span>}
          <Button
            variant="secondary"
            disabled={!cambios}
            onClick={() => setDraft(saved)}
          >
            Descartar
          </Button>
          <Button variant="primary" disabled={!cambios || errores.length > 0} onClick={guardar}>
            Guardar radio de torre
          </Button>
        </div>
      }
    >
      <div className="adm-cm-fields">
        {DESTINATIONS.map((d) => {
          const valor = draft[d.code] ?? "";
          const mal = !valida(valor.trim());
          return (
            <FormField
              key={d.code}
              label={`${d.code} · ${d.city}`}
              htmlFor={`torre-${d.code}`}
              error={mal ? "Debe ser una URL https completa." : undefined}
            >
              <TextInput
                id={`torre-${d.code}`}
                type="url"
                inputMode="url"
                value={valor}
                invalid={mal}
                placeholder="https://… (sin radio)"
                onChange={(e) => setDraft((x) => ({ ...x, [d.code]: e.target.value }))}
              />
            </FormField>
          );
        })}
      </div>
    </Panel>
  );
}
