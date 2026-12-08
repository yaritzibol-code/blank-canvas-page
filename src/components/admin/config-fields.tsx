/**
 * Ajustes de `InternalConfig` que se editan fuera de Ajustes › General
 * (fase 4): cada bloque vive junto a lo que controla.
 * - IA (Yaris, Pathy, límite del básico) → Yaris e IA › Consumo y límites.
 * - Valores sugeridos de recordatorios y proveedor → Comunicación › WhatsApp.
 * - Respuesta automática de soporte → Comunicación › Bandeja.
 *
 * Validación, etiquetas y confirmación de cambios delicados son las mismas que
 * usa Ajustes › General (se movieron aquí desde `configuracion.tsx`). Cada
 * bloque guarda solo sus claves (`saveConfig` mezcla con lo guardado).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getConfig, saveConfig, type InternalConfig } from "@/lib/store";
import { Button, ConfirmDialog, FormField, Panel, TextArea, TextInput, Toggle } from "./ui";
import { ChangedMark, CharCount } from "./ui-extra-comms";

export type ConfigKey = keyof InternalConfig;

/* ───────────── Validación (solo bloquea guardar; no cambia los valores) ───────────── */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HORA_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

export function validarConfig(c: InternalConfig): Partial<Record<ConfigKey, string>> {
  const e: Partial<Record<ConfigKey, string>> = {};
  if (!c.nombrePlataforma.trim()) e.nombrePlataforma = "El nombre no puede quedar vacío.";
  if (c.contactoEmail.trim() && !EMAIL_RE.test(c.contactoEmail.trim()))
    e.contactoEmail = "Escribe un correo válido (nombre@dominio.com).";
  if (c.whatsappSoporte.trim() && c.whatsappSoporte.replace(/\D/g, "").length < 10)
    e.whatsappSoporte = "Incluye al menos 10 dígitos, con lada (p. ej. +52 55 1234 5678).";
  if (c.simuladorPreguntas < 1) e.simuladorPreguntas = "Debe haber al menos 1 pregunta.";
  if (c.simuladorHoras < 1) e.simuladorHoras = "Debe durar al menos 1 hora.";
  if (c.pctMinimoClase > 100) e.pctMinimoClase = "Es un porcentaje: de 0 a 100.";
  if (c.recordatorioHorario.trim() && !HORA_RE.test(c.recordatorioHorario.trim()))
    e.recordatorioHorario = "Usa el formato de 24 h, p. ej. 19:00.";
  return e;
}

/* ───────────── Cambios que piden confirmación ───────────── */

export const CONFIG_LABEL: Record<ConfigKey, string> = {
  nombrePlataforma: "Nombre de la plataforma",
  slogan: "Slogan",
  contactoEmail: "Correo de contacto",
  whatsappSoporte: "WhatsApp de soporte",
  mensajeBienvenida: "Mensaje de bienvenida",
  mensajeConversion: "Mensaje de conversión",
  proveedorWhatsApp: "Proveedor de WhatsApp",
  simuladorPreguntas: "Preguntas del simulador",
  simuladorHoras: "Horas del simulador",
  pctMinimoClase: "% mínimo de clase vista",
  iaYarisActiva: "Yaris (tutor IA)",
  iaPathyActiva: "Pathy (motivación)",
  limiteYarisBasico: "Límite diario de Yaris",
  recordatorioHorario: "Horario sugerido de recordatorios",
  recordatorioDias: "Días sugeridos",
  diasPrueba: "Días del acceso de prueba",
  soporteAutoRespuesta: "Respuesta automática de soporte",
  torreStreams: "Radio de torre",
};

export function cambiosDelicados(antes: InternalConfig, ahora: InternalConfig): ReactNode[] {
  const out: ReactNode[] = [];
  const val = (k: ConfigKey, v: InternalConfig[ConfigKey]) =>
    typeof v === "boolean"
      ? v
        ? "activa"
        : "apagada"
      : `${v}${k === "pctMinimoClase" ? "%" : ""}`;
  const par = (k: ConfigKey, porQue: string) => {
    if (antes[k] === ahora[k]) return;
    out.push(
      <li key={k}>
        <strong>{CONFIG_LABEL[k]}</strong>: {val(k, antes[k])} → {val(k, ahora[k])}.{" "}
        <span className="adm-muted">{porQue}</span>
      </li>,
    );
  };
  if (antes.iaYarisActiva && !ahora.iaYarisActiva)
    par("iaYarisActiva", "Las alumnas dejan de poder usar el tutor IA.");
  if (antes.iaPathyActiva && !ahora.iaPathyActiva)
    par("iaPathyActiva", "Se apagan los mensajes de motivación de Pathy.");
  par("limiteYarisBasico", "Cambia cuántas preguntas diarias tiene el plan básico.");
  par("simuladorPreguntas", "Cambia el examen simulado de todas las alumnas.");
  par("simuladorHoras", "Cambia el tiempo del examen simulado.");
  par("pctMinimoClase", "Cambia cuándo una clase cuenta como vista.");
  par("diasPrueba", "Aplica a los accesos de prueba nuevos.");
  par("nombrePlataforma", "Se muestra en toda la plataforma.");
  return out;
}

/* ───────────── Bloque editable con sus propias claves ───────────── */

function useConfigSubset(keys: readonly ConfigKey[]) {
  const [cfg, setCfg] = useState<InternalConfig>(() => getConfig());
  const [saved, setSaved] = useState<InternalConfig>(() => getConfig());
  const [intento, setIntento] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  // Recarga la configuración persistida al montar en cliente (post-seed).
  useEffect(() => {
    const c = getConfig();
    setCfg(c);
    setSaved(c);
  }, []);

  const set = <K extends ConfigKey>(k: K, v: InternalConfig[K]) =>
    setCfg((c) => ({ ...c, [k]: v }));
  const changed = useMemo(() => keys.filter((k) => cfg[k] !== saved[k]), [keys, cfg, saved]);
  const isChanged = (k: ConfigKey) => changed.includes(k);
  const errores = useMemo(() => {
    const all = validarConfig(cfg);
    return keys.filter((k) => all[k]).map((k) => [k, all[k]] as const);
  }, [keys, cfg]);
  const errorDe = (k: ConfigKey) =>
    isChanged(k) || intento ? errores.find(([key]) => key === k)?.[1] : undefined;
  const delicados = cambiosDelicados(saved, cfg);

  // Avisar antes de salir con cambios sin guardar.
  useEffect(() => {
    if (changed.length === 0) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [changed.length]);

  const save = () => {
    const patch: Partial<InternalConfig> = {};
    for (const k of keys) (patch as Record<string, unknown>)[k] = cfg[k];
    saveConfig(patch);
    const next = getConfig();
    setSaved(next);
    setCfg(next);
    setIntento(false);
    setConfirmar(false);
  };
  return {
    cfg,
    set,
    changed,
    isChanged,
    errorDe,
    errores,
    delicados,
    save,
    confirmar,
    setConfirmar,
    discard: () => {
      setCfg(saved);
      setIntento(false);
    },
    pedirGuardar: (): "error" | "confirm" | "saved" => {
      setIntento(true);
      if (errores.length > 0) return "error";
      if (delicados.length > 0) {
        setConfirmar(true);
        return "confirm";
      }
      save();
      return "saved";
    },
  };
}

type Subset = ReturnType<typeof useConfigSubset>;

function SubsetPanel({
  id,
  icon,
  title,
  subtitle,
  sub,
  onFlash,
  children,
}: {
  id: string;
  icon: "spark" | "bell" | "headset";
  title: string;
  subtitle: string;
  sub: Subset;
  onFlash?: (msg: string, error?: boolean) => void;
  children: ReactNode;
}) {
  const n = sub.changed.length;
  const guardar = () => {
    const r = sub.pedirGuardar();
    if (r === "error") onFlash?.("Revisa los campos marcados antes de guardar", true);
    if (r === "saved") onFlash?.("Configuración guardada");
  };
  return (
    <>
      <Panel
        id={id}
        className="adm-cm-anchor"
        icon={icon}
        title={title}
        subtitle={subtitle}
        footer={
          n > 0 ? (
            <div className="adm-btn-row" style={{ width: "100%", justifyContent: "flex-end" }}>
              <span className="adm-muted" style={{ fontSize: 12, marginRight: "auto" }}>
                {n === 1 ? "1 cambio sin guardar" : `${n} cambios sin guardar`}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  sub.discard();
                  onFlash?.("Cambios descartados");
                }}
              >
                Descartar
              </Button>
              <Button size="sm" variant="primary" icon="check" onClick={guardar}>
                Guardar cambios
              </Button>
            </div>
          ) : undefined
        }
      >
        {children}
      </Panel>
      <ConfirmDialog
        open={sub.confirmar}
        title="¿Guardar estos cambios?"
        body={
          <>
            <p style={{ margin: "0 0 10px" }}>
              Algunos cambios afectan de inmediato a las alumnas:
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>{sub.delicados}</ul>
          </>
        }
        confirmLabel="Sí, guardar"
        cancelLabel="Revisar"
        onConfirm={() => {
          sub.save();
          onFlash?.("Configuración guardada");
        }}
        onCancel={() => sub.setConfirmar(false)}
      />
    </>
  );
}

const IA_KEYS = ["iaYarisActiva", "iaPathyActiva", "limiteYarisBasico"] as const;

/** Yaris e IA › Consumo y límites: interruptores de IA y límite del plan básico. */
export function IaConfigPanel({ onFlash }: { onFlash?: (msg: string, error?: boolean) => void }) {
  const sub = useConfigSubset(IA_KEYS);
  const { cfg, set, isChanged } = sub;
  return (
    <SubsetPanel
      id="cfg-ia"
      icon="spark"
      title="Configuración de IA"
      subtitle="Yaris explica con el contenido oficial y nunca modifica el banco de preguntas."
      sub={sub}
      onFlash={onFlash}
    >
      <div className="adm-cm-fields">
        <div className="adm-stack" style={{ gap: 14 }}>
          <Toggle
            checked={cfg.iaYarisActiva}
            onChange={(v) => set("iaYarisActiva", v)}
            label={<>Yaris (tutor IA) activa{isChanged("iaYarisActiva") && <ChangedMark />}</>}
            description="Tutor que resuelve dudas con el material del curso."
          />
          <Toggle
            checked={cfg.iaPathyActiva}
            onChange={(v) => set("iaPathyActiva", v)}
            label={<>Pathy (motivación) activa{isChanged("iaPathyActiva") && <ChangedMark />}</>}
            description="Mensajes de ánimo y seguimiento de la racha."
          />
        </div>
        <FormField
          label={
            <>
              {CONFIG_LABEL.limiteYarisBasico} (plan básico)
              {isChanged("limiteYarisBasico") && <ChangedMark />}
            </>
          }
          htmlFor="cfg-limiteYarisBasico"
          hint="Interacciones por día con Yaris para cuentas sin Pro. 0 = sin Yaris en básico."
        >
          <TextInput
            id="cfg-limiteYarisBasico"
            type="number"
            min="0"
            inputMode="numeric"
            className="adm-num"
            value={cfg.limiteYarisBasico}
            onChange={(e) =>
              set("limiteYarisBasico", Math.max(0, parseInt(e.target.value, 10) || 0))
            }
          />
        </FormField>
      </div>
    </SubsetPanel>
  );
}

const REMINDER_KEYS = ["recordatorioHorario", "recordatorioDias", "proveedorWhatsApp"] as const;

/** Comunicación › WhatsApp: valores sugeridos al crear un recordatorio y proveedor. */
export function ReminderDefaultsPanel({
  onFlash,
}: {
  onFlash?: (msg: string, error?: boolean) => void;
}) {
  const sub = useConfigSubset(REMINDER_KEYS);
  const { cfg, set, isChanged, errorDe } = sub;
  const label = (k: ConfigKey) => (
    <>
      {CONFIG_LABEL[k]}
      {isChanged(k) && <ChangedMark />}
    </>
  );
  return (
    <SubsetPanel
      id="wa-sugeridos"
      icon="bell"
      title="Valores sugeridos"
      subtitle="Lo que se propone al crear un recordatorio nuevo."
      sub={sub}
      onFlash={onFlash}
    >
      <div className="adm-cm-fields">
        <FormField
          label={label("recordatorioHorario")}
          htmlFor="cfg-recordatorioHorario"
          hint="Formato 24 h."
          error={errorDe("recordatorioHorario")}
        >
          <TextInput
            id="cfg-recordatorioHorario"
            icon="clock"
            className="adm-num"
            value={cfg.recordatorioHorario}
            invalid={!!errorDe("recordatorioHorario")}
            placeholder="19:00"
            onChange={(e) => set("recordatorioHorario", e.target.value)}
          />
        </FormField>
        <FormField label={label("recordatorioDias")} htmlFor="cfg-recordatorioDias">
          <TextInput
            id="cfg-recordatorioDias"
            icon="calendar"
            value={cfg.recordatorioDias}
            placeholder="Lunes a viernes"
            onChange={(e) => set("recordatorioDias", e.target.value)}
          />
        </FormField>
        <FormField
          label={label("proveedorWhatsApp")}
          htmlFor="cfg-proveedorWhatsApp"
          hint="Necesario para el envío real de recordatorios."
        >
          <TextInput
            id="cfg-proveedorWhatsApp"
            value={cfg.proveedorWhatsApp}
            placeholder="Pendiente de integración"
            onChange={(e) => set("proveedorWhatsApp", e.target.value)}
          />
        </FormField>
      </div>
    </SubsetPanel>
  );
}

const SUPPORT_KEYS = ["soporteAutoRespuesta"] as const;

/** Comunicación › Bandeja: respuesta automática al recibir un reporte. */
export function SupportAutoReplyPanel({
  onFlash,
}: {
  onFlash?: (msg: string, error?: boolean) => void;
}) {
  const sub = useConfigSubset(SUPPORT_KEYS);
  const { cfg, set, isChanged } = sub;
  return (
    <SubsetPanel
      id="cfg-soporte"
      icon="headset"
      title="Respuesta automática"
      subtitle="Lo que recibe una alumna en cuanto envía un reporte."
      sub={sub}
      onFlash={onFlash}
    >
      <FormField
        label={
          <>
            {CONFIG_LABEL.soporteAutoRespuesta}
            {isChanged("soporteAutoRespuesta") && <ChangedMark />}
          </>
        }
        htmlFor="cfg-soporteAutoRespuesta"
      >
        <TextArea
          id="cfg-soporteAutoRespuesta"
          rows={3}
          value={cfg.soporteAutoRespuesta}
          onChange={(e) => set("soporteAutoRespuesta", e.target.value)}
        />
        <CharCount value={cfg.soporteAutoRespuesta} max={400} />
      </FormField>
    </SubsetPanel>
  );
}
