/** Configuración de Yaris (prompt de sistema por personalidad) y límites de IA. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  ConfirmDialog,
  DescriptionList,
  ErrorState,
  FormField,
  Notice,
  Panel,
  Pill,
  SkeletonRows,
  TabPanel,
  Tabs,
  TextArea,
  TextInput,
  Timeline,
} from "@/components/admin/ui";
import {
  adminGetYarisConfig,
  adminUpdateYarisPrompt,
  adminGetAILimits,
  adminSetAILimit,
  type YarisDefaults,
  type YarisTonoKey,
} from "@/lib/admin.functions";
import { cloudEnabled } from "@/lib/store";

export const Route = createFileRoute("/admin/operaciones/yaris")({
  component: YarisAdminPage,
  head: () => ({
    meta: [{ title: "Yaris & IA | Panel admin FlightPath" }],
  }),
});

const TONOS: Array<{ key: YarisTonoKey; label: string; help: string }> = [
  { key: "formal", label: "Formal", help: "Habla de usted, registro profesional de instructora." },
  { key: "normal", label: "Normal", help: "Español mexicano cercano, claro y directo." },
  { key: "amiga", label: "Amiga Yaris", help: "Relajada, memotecnia y referencias Disney/anime." },
];

type Personas = Record<YarisTonoKey, string>;
type Restore = { kind: "prompt" } | { kind: "persona"; tono: YarisTonoKey } | null;

const mono = {
  fontFamily: "var(--adm-mono)",
  fontSize: 12.5,
  lineHeight: 1.6,
  resize: "vertical",
} as const;

function YarisAdminPage() {
  const { flash, showFlash } = useFlash();
  const [prompt, setPrompt] = useState("");
  const [personas, setPersonas] = useState<Personas>({ formal: "", normal: "", amiga: "" });
  const [tab, setTab] = useState<YarisTonoKey>("normal");
  const [defaults, setDefaults] = useState<YarisDefaults | null>(null);
  const [notes, setNotes] = useState("");
  const [version, setVersion] = useState(1);
  const [history, setHistory] = useState<Array<{ version: number; created_at: string }>>([]);
  const [tokens, setTokens] = useState(500000);
  const [calls, setCalls] = useState(1000);
  const [err, setErr] = useState<string | null>(null);
  const [busyPrompt, setBusyPrompt] = useState(false);
  const [busyLimits, setBusyLimits] = useState(false);
  const [loading, setLoading] = useState(true);
  // Lo último guardado, para saber si hay cambios sin guardar.
  const [saved, setSaved] = useState<{ prompt: string; personas: Personas; notes: string } | null>(
    null,
  );
  const [savedLimits, setSavedLimits] = useState<{ tokens: number; calls: number } | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [restore, setRestore] = useState<Restore>(null);
  const demo = !cloudEnabled();

  async function load() {
    if (!cloudEnabled()) {
      setLoading(false);
      return;
    }
    setErr(null);
    try {
      const [cfg, lim] = await Promise.all([adminGetYarisConfig(), adminGetAILimits()]);
      if ("error" in cfg) setErr(cfg.error);
      else {
        setDefaults(cfg.defaults);
        // Si nunca se ha guardado nada, se muestra el prompt REAL de fábrica
        // (el mismo que Yaris usa en producción) en vez de un cuadro vacío.
        const p = cfg.config.prompt || cfg.defaults.prompt;
        const ps: Personas = {
          formal: cfg.config.personas.formal || cfg.defaults.personas.formal,
          normal: cfg.config.personas.normal || cfg.defaults.personas.normal,
          amiga: cfg.config.personas.amiga || cfg.defaults.personas.amiga,
        };
        setPrompt(p);
        setPersonas(ps);
        setNotes(cfg.config.notes);
        setVersion(cfg.config.version);
        setHistory(cfg.history);
        setSaved({ prompt: p, personas: ps, notes: cfg.config.notes });
      }
      if ("error" in lim) setErr(lim.error);
      else {
        setTokens(lim.daily_token_limit);
        setCalls(lim.daily_call_limit);
        setSavedLimits({ tokens: lim.daily_token_limit, calls: lim.daily_call_limit });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo cargar la configuración.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function savePrompt() {
    setBusyPrompt(true);
    setErr(null);
    try {
      const res = await adminUpdateYarisPrompt({ data: { prompt, personas, notes } });
      if ("error" in res) {
        setErr(res.error);
        showFlash("No se pudo guardar el prompt", true);
      } else {
        showFlash(`Guardado como versión ${res.version}. Yaris ya responde con este prompt.`);
        await load();
      }
    } catch (e) {
      showFlash(e instanceof Error ? e.message : "No se pudo guardar el prompt", true);
    } finally {
      setBusyPrompt(false);
    }
  }

  async function saveLimits() {
    setBusyLimits(true);
    setErr(null);
    try {
      const res = await adminSetAILimit({
        data: { dailyTokenLimit: tokens, dailyCallLimit: calls },
      });
      if ("error" in res) {
        setErr(res.error);
        showFlash("No se pudieron guardar los límites", true);
      } else {
        showFlash("Límites de IA actualizados.");
        setSavedLimits({ tokens, calls });
      }
    } catch (e) {
      showFlash(e instanceof Error ? e.message : "No se pudieron guardar los límites", true);
    } finally {
      setBusyLimits(false);
    }
  }

  const dirtyPrompt =
    !!saved &&
    (saved.prompt !== prompt ||
      saved.notes !== notes ||
      TONOS.some((t) => saved.personas[t.key] !== personas[t.key]));
  const dirtyTone = (k: YarisTonoKey) => !!saved && saved.personas[k] !== personas[k];
  const dirtyLimits =
    !!savedLimits && (savedLimits.tokens !== tokens || savedLimits.calls !== calls);
  const limitsInvalid =
    !Number.isFinite(tokens) || !Number.isFinite(calls) || tokens < 0 || calls < 0;
  const tono = TONOS.find((t) => t.key === tab)!;
  const isFactoryPrompt = !!defaults && prompt === defaults.prompt;
  const isFactoryTone = !!defaults && personas[tab] === defaults.personas[tab];

  return (
    <AdminShell
      title="Yaris & IA"
      active="operaciones_yaris"
      maxWidth={1240}
      backTo={{ label: "Panel de control", to: "/admin/operaciones" }}
      description="El prompt de sistema con el que responde Yaris, la voz de cada personalidad y los topes diarios de IA. Lo que guardes aquí se aplica de inmediato en producción."
      actions={
        <Pill tone={dirtyPrompt ? "warning" : "neutral"} dot={dirtyPrompt}>
          {demo
            ? "Demo · sin base real"
            : dirtyPrompt
              ? "Cambios sin guardar"
              : `Versión ${version} en producción`}
        </Pill>
      }
    >
      <Flash flash={flash} />
      <div className="adm-stack">
        {demo && (
          <Notice tone="info" title="Modo demo">
            El prompt y los límites se guardan en la base real. Aquí verás la estructura de la
            pantalla sin poder guardar.
          </Notice>
        )}
        {err && <ErrorState title="Algo no salió bien" detail={err} onRetry={() => void load()} />}

        <div className="adm-split">
          <div className="adm-stack">
            <Panel
              icon="brain"
              title="Prompt base"
              subtitle="Común a las tres personalidades. Debajo se agregan el bloque de la voz elegida y el de longitud."
              actions={
                <Pill size="sm" tone="gold" mono>
                  v{version}
                </Pill>
              }
            >
              {loading && !demo ? (
                <SkeletonRows rows={4} />
              ) : (
                <div className="adm-stack" style={{ gap: 10 }}>
                  <FormField
                    label="Prompt base"
                    htmlFor="yaris-prompt"
                    hint={`${prompt.length.toLocaleString("es-MX")} caracteres${isFactoryPrompt ? " · de fábrica" : ""}`}
                  >
                    <TextArea
                      id="yaris-prompt"
                      placeholder={demo ? "El prompt real se carga desde la base." : undefined}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      rows={14}
                      style={mono}
                      disabled={demo}
                      invalid={!prompt.trim() && !demo}
                    />
                  </FormField>
                  {defaults && (
                    <div>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="refresh"
                        disabled={isFactoryPrompt}
                        onClick={() => setRestore({ kind: "prompt" })}
                      >
                        Restaurar prompt de fábrica
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Panel>

            <Panel
              icon="chat"
              title="Personalidades"
              subtitle="Se añade al prompt base cuando la estudiante elige esta voz."
            >
              <Tabs
                label="Personalidad de Yaris"
                idBase="yaris-tono"
                value={tab}
                onChange={setTab}
                tabs={TONOS.map((t) => ({
                  id: t.key,
                  label: dirtyTone(t.key) ? `${t.label} •` : t.label,
                }))}
              />
              <TabPanel id={tab} idBase="yaris-tono" active>
                <div className="adm-stack" style={{ gap: 10, paddingTop: 14 }}>
                  <p className="adm-muted" style={{ fontSize: 13, margin: 0 }}>
                    {tono.help}
                  </p>
                  <FormField
                    label={`Voz ${tono.label}`}
                    htmlFor="yaris-persona"
                    hint={`${personas[tab].length.toLocaleString("es-MX")} caracteres${isFactoryTone ? " · de fábrica" : ""}`}
                  >
                    <TextArea
                      id="yaris-persona"
                      placeholder={demo ? "La voz real se carga desde la base." : undefined}
                      value={personas[tab]}
                      onChange={(e) => setPersonas({ ...personas, [tab]: e.target.value })}
                      rows={10}
                      style={mono}
                      disabled={demo}
                    />
                  </FormField>
                  {defaults && (
                    <div>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="refresh"
                        disabled={isFactoryTone}
                        onClick={() => setRestore({ kind: "persona", tono: tab })}
                      >
                        Restaurar voz de fábrica ({tono.label})
                      </Button>
                    </div>
                  )}
                  {defaults && (
                    <details className="adm-muted" style={{ fontSize: 13 }}>
                      <summary
                        style={{ cursor: "pointer", fontWeight: 700, color: "var(--adm-text-2)" }}
                      >
                        Ver bloques de longitud (no editables)
                      </summary>
                      <div style={{ marginTop: 10 }}>
                        <DescriptionList
                          layout="rows"
                          items={(["corta", "normal", "detallada"] as const).map((k) => ({
                            label: k.charAt(0).toUpperCase() + k.slice(1),
                            value: (
                              <span style={{ whiteSpace: "pre-wrap", fontWeight: 400 }}>
                                {defaults.largos[k]}
                              </span>
                            ),
                          }))}
                        />
                      </div>
                    </details>
                  )}
                </div>
              </TabPanel>
            </Panel>

            <Panel
              icon="edit"
              title="Publicar nueva versión"
              footer={
                <>
                  <span className="adm-muted" style={{ fontSize: 12.5 }}>
                    {dirtyPrompt
                      ? "Hay cambios sin guardar en el prompt o las voces."
                      : "Sin cambios pendientes."}
                  </span>
                  <Button
                    variant="primary"
                    icon="check"
                    loading={busyPrompt}
                    disabled={demo || !prompt.trim() || !dirtyPrompt}
                    onClick={() => setConfirmSave(true)}
                  >
                    Guardar versión {version + 1}
                  </Button>
                </>
              }
            >
              <FormField
                label="Notas internas (opcional)"
                htmlFor="yaris-notes"
                hint="Qué cambió y por qué; ayuda a leer el historial."
              >
                <TextInput
                  id="yaris-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Cambio X, tono más formal, etc."
                  disabled={demo}
                />
              </FormField>
            </Panel>
          </div>

          <div className="adm-stack">
            <Panel
              icon="gauge"
              title="Límites globales por día"
              subtitle="Tope para toda la plataforma."
              footer={
                <Button
                  variant={dirtyLimits ? "primary" : "secondary"}
                  block
                  loading={busyLimits}
                  disabled={demo || limitsInvalid || !dirtyLimits}
                  onClick={() => void saveLimits()}
                >
                  Guardar límites
                </Button>
              }
            >
              <div className="adm-stack" style={{ gap: 12 }}>
                <FormField
                  label="Tokens totales / día"
                  htmlFor="yaris-tokens"
                  hint={
                    Number.isFinite(tokens) ? `${tokens.toLocaleString("es-MX")} tokens` : undefined
                  }
                >
                  <TextInput
                    id="yaris-tokens"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={tokens}
                    onChange={(e) => setTokens(Number(e.target.value))}
                    disabled={demo}
                    invalid={tokens < 0}
                    className="adm-num"
                  />
                </FormField>
                <FormField
                  label="Llamadas totales / día"
                  htmlFor="yaris-calls"
                  hint={
                    Number.isFinite(calls) ? `${calls.toLocaleString("es-MX")} llamadas` : undefined
                  }
                >
                  <TextInput
                    id="yaris-calls"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={calls}
                    onChange={(e) => setCalls(Number(e.target.value))}
                    disabled={demo}
                    invalid={calls < 0}
                    className="adm-num"
                  />
                </FormField>
              </div>
            </Panel>

            <Panel
              icon="clock"
              title="Historial de versiones"
              subtitle="Las más recientes primero."
            >
              <Timeline
                items={history.map((h) => ({
                  id: String(h.version),
                  tone: h.version === version ? "gold" : "neutral",
                  title: (
                    <>
                      Versión <span className="adm-num">{h.version}</span>
                      {h.version === version && (
                        <>
                          {" "}
                          <Pill size="sm" tone="gold">
                            En producción
                          </Pill>
                        </>
                      )}
                    </>
                  ),
                  time: new Date(h.created_at).toLocaleString("es-MX", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                }))}
                empty={
                  <p className="adm-muted" style={{ fontSize: 13, margin: 0 }}>
                    {demo
                      ? "Disponible con la base real."
                      : "Aún no hay versiones guardadas: se usa el prompt de fábrica."}
                  </p>
                }
              />
            </Panel>

            <Panel icon="info" title="Cómo corre Yaris" body="tight">
              <DescriptionList
                layout="rows"
                items={[
                  {
                    label: "Modelo",
                    value: <span className="adm-num">gpt-5.6-luna</span>,
                    hint: "API de OpenAI del proyecto",
                  },
                  { label: "Razonamiento", value: <span className="adm-num">low</span> },
                  {
                    label: "Bitácora",
                    value: <span className="adm-num">ai_usage</span>,
                    hint: "Cada llamada",
                  },
                  { label: "Por usuario", value: "10 / min · 100 / h · 300 / día" },
                  { label: "Por solicitud", value: "12,000 tokens de entrada · 1,200 de salida" },
                ]}
              />
            </Panel>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmSave}
        title={`Publicar la versión ${version + 1}`}
        body="Yaris empezará a responder con este prompt de inmediato en el chat, los cuestionarios y el streaming. La versión anterior queda en el historial."
        confirmLabel="Sí, publicar"
        busy={busyPrompt}
        onCancel={() => setConfirmSave(false)}
        onConfirm={() => {
          setConfirmSave(false);
          void savePrompt();
        }}
      />
      <ConfirmDialog
        open={restore !== null}
        danger
        title={
          restore?.kind === "prompt"
            ? "Restaurar el prompt de fábrica"
            : "Restaurar la voz de fábrica"
        }
        body="Se reemplaza el texto del cuadro por el original. Lo que escribiste se pierde; nada se publica hasta que guardes."
        confirmLabel="Sí, restaurar"
        onCancel={() => setRestore(null)}
        onConfirm={() => {
          if (defaults && restore?.kind === "prompt") setPrompt(defaults.prompt);
          if (defaults && restore?.kind === "persona")
            setPersonas({ ...personas, [restore.tono]: defaults.personas[restore.tono] });
          setRestore(null);
        }}
      />
    </AdminShell>
  );
}
