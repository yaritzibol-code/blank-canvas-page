/** Panel Admin — Configuración interna (PRD 9.12). */
import { TorreStreamsPanel } from "@/components/admin/TorreStreamsPanel";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon, type FPIconName } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import { movedHashUrl } from "@/components/admin/admin-redirects";
import {
  buttonClass,
  ConfirmDialog,
  FormField,
  Panel,
  Pill,
  TextArea,
  TextInput,
  Timeline,
} from "@/components/admin/ui";
import { ChangedMark, CharCount, SaveBar } from "@/components/admin/ui-extra-comms";
import {
  cambiosDelicados,
  CONFIG_LABEL as ETIQUETA,
  validarConfig as validar,
  type ConfigKey,
} from "@/components/admin/config-fields";
import { cloudEnabled, getConfig, saveConfig, type InternalConfig } from "@/lib/store";
import { getPublicPricing, getPublicSetupPricing } from "@/lib/payments.functions";
import { getStripeEnvironment, isPaymentsConfigured } from "@/lib/stripe";
import {
  ENROLLMENT_FEE_AFTER_PROMO,
  ENROLLMENT_FEE_FLASH,
  ENROLLMENT_FEE_POPUP,
  ENROLLMENT_FLASH_MINUTES,
  ENROLLMENT_WAIVER_UNTIL,
  PRO_MONTHLY_LOOKUP_KEY,
  PRO_MONTHLY_FALLBACK,
  PRO_SETUP_FALLBACK,
  PRO_SETUP_LIST_PRICE,
  PRO_SETUP_LOOKUP_KEY,
  enrollmentWaiverEndMs,
  formatPrice,
  formatProTotal,
  type PlanPrice,
} from "@/lib/pricing";
import { useEnrollmentWaived } from "@/lib/use-enrollment-waiver";

const mxnAdmin = (n: number) => `$${n.toLocaleString("es-MX")}`;

/** Fecha de fin de la promoción en hora de la Ciudad de México. */
function finPromocionCdmx(): string {
  const end = enrollmentWaiverEndMs();
  if (end === null) return "sin fecha de fin";
  return new Date(end).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export const Route = createFileRoute("/admin/ajustes/")({
  component: AdminConfiguracionPage,
});

type Key = ConfigKey;

/* ───────────── Secciones (índice) ───────────── */

const SECCIONES: { id: string; title: string; icon: FPIconName; keys: Key[] }[] = [
  {
    id: "cfg-identidad",
    title: "Identidad",
    icon: "plane",
    keys: ["nombrePlataforma", "slogan", "contactoEmail", "whatsappSoporte"],
  },
  {
    id: "cfg-mensajes",
    title: "Mensajes automáticos",
    icon: "chat",
    keys: ["mensajeBienvenida", "mensajeConversion"],
  },
  {
    id: "cfg-operacion",
    title: "Parámetros de operación",
    icon: "settings",
    keys: ["simuladorPreguntas", "simuladorHoras", "pctMinimoClase"],
  },
  { id: "cfg-accesos", title: "Accesos de prueba", icon: "calendar", keys: ["diasPrueba"] },
];

/** Claves que se editan en esta pantalla (las demás viven junto a lo que controlan). */
const GENERAL_KEYS: Key[] = SECCIONES.flatMap((s) => s.keys);

/** Ajustes que antes estaban aquí y ahora se editan en su módulo. */
const EN_OTROS_MODULOS: { label: string; where: string; to: string; hash?: string }[] = [
  {
    label: "Yaris, Pathy y límite diario de Yaris",
    where: "Yaris e IA › Consumo y límites",
    to: "/admin/yaris/consumo",
    hash: "cfg-ia",
  },
  {
    label: "Horario y días sugeridos de recordatorios, proveedor de WhatsApp",
    where: "Comunicación › WhatsApp",
    to: "/admin/comunicacion/whatsapp",
    hash: "wa-sugeridos",
  },
  {
    label: "Respuesta automática de soporte",
    where: "Comunicación › Bandeja",
    to: "/admin/comunicacion",
    hash: "cfg-soporte",
  },
  {
    label: "Salud de los datos, revisiones automáticas y ambiente de Stripe",
    where: "Ajustes › Sistema",
    to: "/admin/ajustes/sistema",
  },
];

function AdminConfiguracionPage() {
  // Enlaces guardados a secciones que se mudaron (p. ej.
  // /admin/configuracion#cfg-recordatorios): el servidor no ve el ancla, así
  // que se corrige aquí, ya en el navegador.
  const navigate = useNavigate();
  useEffect(() => {
    const dest = movedHashUrl("/admin/ajustes", window.location.hash);
    if (!dest) return;
    const [to, hash] = dest.split("#");
    void navigate({ to: to as "/admin", hash, replace: true });
  }, [navigate]);
  const { flash, showFlash } = useFlash();
  const [cfg, setCfg] = useState<InternalConfig>(() => getConfig());
  // Lo último guardado: base para "sin guardar", descartar y confirmar.
  const [saved, setSaved] = useState<InternalConfig>(() => getConfig());
  const [confirmar, setConfirmar] = useState(false);
  const [intento, setIntento] = useState(false);

  const [proPrice, setProPrice] = useState<PlanPrice | null>(null);
  const [setupPrice, setSetupPrice] = useState<PlanPrice | null>(null);
  const promoActiva = useEnrollmentWaived();

  // Recarga la configuración persistida al montar en cliente (post-seed).
  useEffect(() => {
    const c = getConfig();
    setCfg(c);
    setSaved(c);
  }, []);

  // El precio no se edita aquí: se muestra el que Stripe cobra de verdad.
  useEffect(() => {
    if (!isPaymentsConfigured()) return;
    let cancelled = false;
    (async () => {
      try {
        const env = getStripeEnvironment();
        const [live, setup] = await Promise.all([
          getPublicPricing({ data: { environment: env } }),
          getPublicSetupPricing({ data: { environment: env } }),
        ]);
        if (cancelled) return;
        if (live) setProPrice(live);
        if (setup) setSetupPrice(setup);
      } catch {
        /* sin conexión con Stripe: se muestra el respaldo */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const proPriceLabel =
    proPrice && setupPrice
      ? formatProTotal(setupPrice, proPrice)
      : `${formatProTotal(PRO_SETUP_FALLBACK, PRO_MONTHLY_FALLBACK)} (respaldo — sin respuesta de Stripe)`;

  const set = <K extends keyof InternalConfig>(k: K, v: InternalConfig[K]) =>
    setCfg((c) => ({ ...c, [k]: v }));

  const setNum = (k: "simuladorPreguntas" | "simuladorHoras" | "pctMinimoClase") => (v: string) =>
    set(k, Math.max(0, parseInt(v, 10) || 0));

  const changed = useMemo(() => GENERAL_KEYS.filter((k) => cfg[k] !== saved[k]), [cfg, saved]);
  const isChanged = (k: Key) => changed.includes(k);
  const errores = useMemo(() => validar(cfg), [cfg]);
  // Los errores se muestran en campos tocados o tras intentar guardar.
  const errorDe = (k: Key) => (isChanged(k) || intento ? errores[k] : undefined);
  const nErrores = GENERAL_KEYS.filter((k) => errorDe(k)).length;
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
    // Solo las claves de esta pantalla: las demás se guardan en su módulo.
    saveConfig(Object.fromEntries(GENERAL_KEYS.map((k) => [k, cfg[k]])));
    const next = getConfig();
    setCfg(next);
    setSaved(next);
    setIntento(false);
    setConfirmar(false);
    showFlash("Configuración guardada");
  };

  const pedirGuardar = () => {
    setIntento(true);
    if (GENERAL_KEYS.some((k) => errores[k])) {
      showFlash("Revisa los campos marcados antes de guardar", true);
      return;
    }
    if (delicados.length > 0) setConfirmar(true);
    else save();
  };

  const descartar = () => {
    setCfg(saved);
    setIntento(false);
    showFlash("Cambios descartados");
  };

  const label = (k: Key, extra?: ReactNode) => (
    <>
      {ETIQUETA[k]}
      {extra}
      {isChanged(k) && <ChangedMark />}
    </>
  );

  const nube = cloudEnabled();

  return (
    <AdminShell
      title="General"
      active="configuracion"
      maxWidth={1180}
      description="Ajustes generales de FlightPath: identidad, mensajes, parámetros del simulador y accesos de prueba. Los cambios se aplican al guardar; precios y promoción se leen de Stripe y del código, por eso aquí solo se consultan. IA, recordatorios y respuesta de soporte se editan en su módulo."
      actions={
        changed.length === 0 ? (
          <Pill tone="success" icon="check">
            Todo guardado
          </Pill>
        ) : (
          <Pill tone="warning" dot>
            {changed.length === 1
              ? "1 cambio sin guardar"
              : `${changed.length} cambios sin guardar`}
          </Pill>
        )
      }
    >
      <Flash flash={flash} />
      <div className="adm-split is-narrow-side">
        <div className="adm-stack-lg">
          {/* ── Estado del sistema (solo lectura) ── */}
          <section className="adm-stack" aria-labelledby="cfg-sistema-t">
            <div className="adm-section-head" style={{ marginBottom: 0 }}>
              <div>
                <p className="adm-eyebrow">Solo lectura</p>
                <h2 id="cfg-sistema-t" className="adm-section-title">
                  Estado del sistema
                </h2>
              </div>
            </div>
            <div className="adm-cm-duo">
              <Panel
                icon="cloud"
                iconTone={nube ? "success" : "warning"}
                title="Base de datos en la nube"
                help={
                  nube ? (
                    <>
                      Conectada a <strong>Lovable Cloud (Supabase)</strong>: cuentas, progreso y
                      contenido se guardan en la nube y se sincronizan entre dispositivos.
                    </>
                  ) : (
                    <>
                      Modo local: los datos viven en este navegador. En el sitio publicado con
                      Lovable Cloud la sincronización se activa automáticamente.
                    </>
                  )
                }
                actions={
                  <Pill size="sm" tone={nube ? "success" : "warning"} dot>
                    {nube ? "Conectada" : "Modo local"}
                  </Pill>
                }
              >
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                  {nube ? (
                    <>
                      Conectada a <strong className="adm-strong">Lovable Cloud (Supabase)</strong>.
                    </>
                  ) : (
                    <>Modo local: los datos viven en este navegador.</>
                  )}
                </p>
              </Panel>
              <Panel
                icon="star"
                iconTone="gold"
                title="Precio de FlightPath Pro"
                help={
                  <>
                    Se lee de Stripe (<code className="adm-cm-code">{PRO_MONTHLY_LOOKUP_KEY}</code>
                    ), que es lo que realmente se cobra. Para cambiarlo, edita el precio en Stripe:
                    la app lo toma de ahí.
                  </>
                }
                actions={
                  <Pill size="sm" tone={proPrice && setupPrice ? "success" : "neutral"}>
                    {proPrice && setupPrice ? "Stripe" : "Respaldo"}
                  </Pill>
                }
              >
                <div className="adm-stack" style={{ gap: 8 }}>
                  <div className="adm-cm-readonly-value">{proPriceLabel}</div>
                  <p className="adm-muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.55 }}>
                    Se lee de Stripe; se cambia allá.
                  </p>
                </div>
              </Panel>
            </div>

            <Panel
              icon="calendar"
              iconTone={promoActiva ? "success" : "neutral"}
              title="Promoción de inscripción"
              subtitle="Escalera de precios de la inscripción."
              help={
                <>
                  <span style={{ display: "block", marginBottom: 8 }}>
                    Escalera de precios de la inscripción. Se cambia en src/lib/pricing.ts.
                  </span>
                  {promoActiva && (
                    <span style={{ display: "block", marginBottom: 8 }}>
                      Activa: sin costo de inscripción. El checkout de Pro (mensual y anual) no
                      agrega la inscripción; el alumno sólo paga su suscripción. Quien se suscribe
                      ahora queda con la inscripción cubierta para siempre.
                    </span>
                  )}
                  <span style={{ display: "block" }}>
                    Precio de la inscripción en Stripe (
                    <code className="adm-cm-code">{PRO_SETUP_LOOKUP_KEY}</code>):{" "}
                    {formatPrice(setupPrice ?? PRO_SETUP_FALLBACK)}
                    {setupPrice ? "" : " (respaldo)"}. El checkout aplica solo un cupón por la
                    diferencia, así que no hay que editar Stripe. La fecha y los importes viven en{" "}
                    <code className="adm-cm-code">src/lib/pricing.ts</code>.
                  </span>
                </>
              }
              actions={
                <Pill tone={promoActiva ? "success" : "neutral"} dot>
                  {promoActiva ? "Activa" : "Terminó"}
                </Pill>
              }
            >
              <div className="adm-stack" style={{ gap: 14 }}>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                  {promoActiva ? (
                    <>
                      <strong className="adm-strong">Activa: sin costo de inscripción.</strong> El
                      alumno sólo paga su suscripción.
                    </>
                  ) : (
                    <>
                      <strong className="adm-strong">Terminó.</strong> La inscripción se cobra con
                      la escalera de abajo.
                    </>
                  )}
                </p>
                <Timeline
                  items={[
                    {
                      id: "promo",
                      icon: "flag",
                      tone: promoActiva ? "success" : "neutral",
                      title: (
                        <>
                          Hasta el {finPromocionCdmx()}{" "}
                          <span className="adm-muted" style={{ fontWeight: 500 }}>
                            (hora CDMX)
                          </span>
                        </>
                      ),
                      body: (
                        <>
                          Inscripción <strong className="adm-strong">$0</strong>, sin popup ni
                          oferta relámpago.
                          {ENROLLMENT_WAIVER_UNTIL ? (
                            <>
                              {" "}
                              <code className="adm-cm-code">{ENROLLMENT_WAIVER_UNTIL}</code>
                            </>
                          ) : null}
                        </>
                      ),
                      aside: promoActiva ? (
                        <Pill size="sm" tone="success">
                          Ahora
                        </Pill>
                      ) : undefined,
                    },
                    {
                      id: "despues",
                      icon: "calendar",
                      tone: promoActiva ? "neutral" : "gold",
                      title: "Después de la promoción",
                      body: (
                        <>
                          Inscripción{" "}
                          <strong className="adm-strong">
                            {mxnAdmin(ENROLLMENT_FEE_AFTER_PROMO)}
                          </strong>{" "}
                          (precio regular {mxnAdmin(PRO_SETUP_LIST_PRICE)}).
                        </>
                      ),
                      aside: !promoActiva ? (
                        <Pill size="sm" tone="gold">
                          Ahora
                        </Pill>
                      ) : undefined,
                    },
                    {
                      id: "popup",
                      icon: "bell",
                      tone: "info",
                      title: "Popup de conversión",
                      body: (
                        <>
                          Inscripción{" "}
                          <strong className="adm-strong">{mxnAdmin(ENROLLMENT_FEE_POPUP)}</strong>{" "}
                          (24 h).
                        </>
                      ),
                    },
                    {
                      id: "flash",
                      icon: "timer",
                      tone: "warning",
                      title: "Si abre el pago y se sale sin comprar",
                      body: (
                        <>
                          Inscripción{" "}
                          <strong className="adm-strong">{mxnAdmin(ENROLLMENT_FEE_FLASH)}</strong>{" "}
                          por {ENROLLMENT_FLASH_MINUTES / 60} horas (50%).
                        </>
                      ),
                    },
                  ]}
                />
                <p className="adm-muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.6 }}>
                  Inscripción en Stripe: {formatPrice(setupPrice ?? PRO_SETUP_FALLBACK)}
                  {setupPrice ? "" : " (respaldo)"}.
                </p>
              </div>
            </Panel>
          </section>

          {/* ── Ajustes editables ── */}
          <section className="adm-stack" aria-labelledby="cfg-ajustes-t">
            <div className="adm-section-head" style={{ marginBottom: 0 }}>
              <div>
                <p className="adm-eyebrow">Editable</p>
                <h2 id="cfg-ajustes-t" className="adm-section-title">
                  Ajustes de la plataforma
                </h2>
                <p className="adm-section-desc">
                  Los cambios marcados como <ChangedMark /> se aplican al pulsar «Guardar cambios».
                </p>
              </div>
            </div>

            <Panel
              id="cfg-identidad"
              className="adm-cm-anchor"
              icon="plane"
              title="Identidad de la plataforma"
              subtitle="Cómo se presenta FlightPath y por dónde te contactan las alumnas."
            >
              <div className="adm-cm-fields">
                <FormField
                  label={label("nombrePlataforma")}
                  htmlFor="cfg-nombrePlataforma"
                  required
                  error={errorDe("nombrePlataforma")}
                >
                  <TextInput
                    id="cfg-nombrePlataforma"
                    value={cfg.nombrePlataforma}
                    invalid={!!errorDe("nombrePlataforma")}
                    onChange={(e) => set("nombrePlataforma", e.target.value)}
                  />
                </FormField>
                <FormField label={label("slogan")} htmlFor="cfg-slogan">
                  <TextInput
                    id="cfg-slogan"
                    value={cfg.slogan}
                    onChange={(e) => set("slogan", e.target.value)}
                  />
                </FormField>
                <FormField
                  label={label("contactoEmail")}
                  htmlFor="cfg-contactoEmail"
                  error={errorDe("contactoEmail")}
                >
                  <TextInput
                    id="cfg-contactoEmail"
                    type="email"
                    icon="mail"
                    value={cfg.contactoEmail}
                    invalid={!!errorDe("contactoEmail")}
                    onChange={(e) => set("contactoEmail", e.target.value)}
                  />
                </FormField>
                <FormField
                  label={label("whatsappSoporte")}
                  htmlFor="cfg-whatsappSoporte"
                  hint="Con lada internacional, p. ej. +52 55 1234 5678."
                  error={errorDe("whatsappSoporte")}
                >
                  <TextInput
                    id="cfg-whatsappSoporte"
                    type="tel"
                    icon="chat"
                    value={cfg.whatsappSoporte}
                    invalid={!!errorDe("whatsappSoporte")}
                    placeholder="Sin número de soporte"
                    onChange={(e) => set("whatsappSoporte", e.target.value)}
                  />
                </FormField>
              </div>
            </Panel>

            <TorreStreamsPanel />

            <Panel
              id="cfg-mensajes"
              className="adm-cm-anchor"
              icon="chat"
              title="Mensajes automáticos"
              subtitle="Textos que la plataforma muestra sola en momentos clave."
            >
              <div className="adm-cm-fields">
                <FormField
                  className="is-wide"
                  label={label("mensajeBienvenida")}
                  htmlFor="cfg-mensajeBienvenida"
                  hint="Lo ven las alumnas nuevas al entrar por primera vez."
                >
                  <TextArea
                    id="cfg-mensajeBienvenida"
                    rows={2}
                    value={cfg.mensajeBienvenida}
                    onChange={(e) => set("mensajeBienvenida", e.target.value)}
                  />
                  <CharCount value={cfg.mensajeBienvenida} max={400} />
                </FormField>
                <FormField
                  className="is-wide"
                  label={label("mensajeConversion")}
                  htmlFor="cfg-mensajeConversion"
                  hint="Invitación a pasar a Pro (upgrade)."
                >
                  <TextArea
                    id="cfg-mensajeConversion"
                    rows={3}
                    value={cfg.mensajeConversion}
                    onChange={(e) => set("mensajeConversion", e.target.value)}
                  />
                  <CharCount value={cfg.mensajeConversion} max={400} />
                </FormField>
              </div>
            </Panel>

            <Panel
              id="cfg-operacion"
              className="adm-cm-anchor"
              icon="settings"
              title="Parámetros de operación"
              subtitle="Reglas del simulador y de las clases. Afectan a todas las alumnas."
            >
              <div className="adm-cm-fields">
                <FormField
                  label={label("simuladorPreguntas")}
                  htmlFor="cfg-simuladorPreguntas"
                  hint="Preguntas por examen simulado."
                  error={errorDe("simuladorPreguntas")}
                >
                  <TextInput
                    id="cfg-simuladorPreguntas"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="adm-num"
                    value={cfg.simuladorPreguntas}
                    invalid={!!errorDe("simuladorPreguntas")}
                    onChange={(e) => setNum("simuladorPreguntas")(e.target.value)}
                  />
                </FormField>
                <FormField
                  label={label("simuladorHoras")}
                  htmlFor="cfg-simuladorHoras"
                  hint="Tiempo límite del simulador."
                  error={errorDe("simuladorHoras")}
                >
                  <TextInput
                    id="cfg-simuladorHoras"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="adm-num"
                    value={cfg.simuladorHoras}
                    invalid={!!errorDe("simuladorHoras")}
                    onChange={(e) => setNum("simuladorHoras")(e.target.value)}
                  />
                </FormField>
                <FormField
                  label={label("pctMinimoClase")}
                  htmlFor="cfg-pctMinimoClase"
                  hint="Reproducción real mínima para dar una clase por vista."
                  error={errorDe("pctMinimoClase")}
                >
                  <TextInput
                    id="cfg-pctMinimoClase"
                    type="number"
                    min="0"
                    max="100"
                    inputMode="numeric"
                    className="adm-num"
                    value={cfg.pctMinimoClase}
                    invalid={!!errorDe("pctMinimoClase")}
                    onChange={(e) => setNum("pctMinimoClase")(e.target.value)}
                  />
                </FormField>
              </div>
            </Panel>

            <Panel
              id="cfg-accesos"
              className="adm-cm-anchor"
              icon="calendar"
              title="Accesos de prueba"
              subtitle="Duración del acceso de prueba."
            >
              <div className="adm-cm-fields">
                <FormField
                  label={label("diasPrueba")}
                  htmlFor="cfg-diasPrueba"
                  hint="Mínimo 1 día."
                >
                  <TextInput
                    id="cfg-diasPrueba"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="adm-num"
                    value={cfg.diasPrueba}
                    onChange={(e) =>
                      set("diasPrueba", Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                  />
                </FormField>
              </div>
            </Panel>

            <SaveBar
              count={changed.length}
              errors={nErrores}
              onDiscard={descartar}
              onSave={pedirGuardar}
            />
          </section>

          <Panel icon="arrow" title="Se editan en su módulo" body="flush">
            <ul className="adm-cm-moved">
              {EN_OTROS_MODULOS.map((m) => (
                <li key={m.to + (m.hash ?? "")}>
                  <Link to={m.to as "/admin"} hash={m.hash} className="adm-row adm-cm-moved-row">
                    <span className="adm-cm-moved-what">{m.label}</span>
                    <span className="adm-cm-moved-where">
                      {m.where} <Icon n="chevR" size={13} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            icon="doc"
            title="Documentos legales"
            help="Los avisos de privacidad, términos y condiciones publicados a los estudiantes viven en la sección legal pública."
          >
            <div className="adm-stack" style={{ gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                Privacidad y términos publicados.
              </p>
              <div>
                <Link to="/legal" className={buttonClass("secondary", "sm")}>
                  <Icon n="eye" size={14} /> Ver avisos publicados
                </Link>
              </div>
            </div>
          </Panel>
        </div>

        {/* ── Índice lateral (escritorio) ── */}
        <aside className="adm-cm-sticky adm-cm-side-only">
          <Panel icon="list" title="En esta página" body="tight">
            <ul className="adm-cm-index">
              {SECCIONES.map((s) => {
                const n = s.keys.filter((k) => isChanged(k)).length;
                return (
                  <li key={s.id}>
                    <a href={`#${s.id}`}>
                      <Icon n={s.icon} size={15} />
                      {s.title}
                      {n > 0 && <ChangedMark label={String(n)} />}
                    </a>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmar}
        title="¿Guardar estos cambios?"
        body={
          <>
            <p style={{ margin: "0 0 10px" }}>
              Algunos cambios afectan de inmediato a las alumnas:
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>{delicados}</ul>
          </>
        }
        confirmLabel="Sí, guardar"
        cancelLabel="Revisar"
        onConfirm={save}
        onCancel={() => setConfirmar(false)}
      />
    </AdminShell>
  );
}
