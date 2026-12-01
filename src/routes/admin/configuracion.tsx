/** Panel Admin — Configuración interna (PRD 9.12). */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/fp-icon";
import {
  AdminShell,
  cardHeadStyle,
  cardStyle,
  Flash,
  inputStyle,
  labelStyle,
  primaryBtnStyle,
  useFlash,
} from "@/components/admin/AdminShell";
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

export const Route = createFileRoute("/admin/configuracion")({
  component: AdminConfiguracionPage,
});

function AdminConfiguracionPage() {
  const { flash, showFlash } = useFlash();
  const [cfg, setCfg] = useState<InternalConfig>(() => getConfig());

  const [proPrice, setProPrice] = useState<PlanPrice | null>(null);
  const [setupPrice, setSetupPrice] = useState<PlanPrice | null>(null);
  const promoActiva = useEnrollmentWaived();

  // Recarga la configuración persistida al montar en cliente (post-seed).
  useEffect(() => {
    setCfg(getConfig());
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

  const save = () => {
    saveConfig(cfg);
    showFlash("Configuración guardada");
  };

  return (
    <AdminShell title="Configuración interna" active="configuracion" maxWidth={900}>
      <Flash flash={flash} />

      {/* Estado de la nube (Lovable Cloud / Supabase) */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="shield" size={15} /> Base de datos en la nube</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: ".85rem" }}>
          <span style={{ width: 10, height: 10, borderRadius: "50%", background: cloudEnabled() ? "#2ecc71" : "#e0a800", flexShrink: 0 }} />
          {cloudEnabled() ? (
            <span>Conectada a <strong>Lovable Cloud (Supabase)</strong>: cuentas, progreso y contenido se guardan en la nube y se sincronizan entre dispositivos.</span>
          ) : (
            <span>Modo local: los datos viven en este navegador. En el sitio publicado con Lovable Cloud la sincronización se activa automáticamente.</span>
          )}
        </div>
      </div>

      {/* Promoción de inscripción (sólo lectura: se cambia en src/lib/pricing.ts) */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="calendar" size={15} /> Promoción de inscripción</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: ".85rem", marginBottom: 12 }}>
          <span style={{ width: 10, height: 10, borderRadius: "50%", background: promoActiva ? "#2ecc71" : "#93A4BF", flexShrink: 0 }} />
          {promoActiva ? (
            <span>
              <strong>Activa: sin costo de inscripción.</strong> El checkout de Pro (mensual y anual) no
              agrega la inscripción; el alumno sólo paga su suscripción. Quien se suscribe ahora queda
              con la inscripción cubierta para siempre.
            </span>
          ) : (
            <span>
              <strong>Terminó.</strong> La inscripción se cobra con la escalera de abajo.
            </span>
          )}
        </div>
        <ol style={{ margin: 0, paddingLeft: 18, fontSize: ".83rem", lineHeight: 1.75, color: "#B8C5DA" }}>
          <li>
            Hasta el <strong>{finPromocionCdmx()}</strong> (hora CDMX
            {ENROLLMENT_WAIVER_UNTIL ? <> · <code>{ENROLLMENT_WAIVER_UNTIL}</code></> : null}): inscripción
            {" "}<strong>$0</strong>, sin popup ni oferta relámpago.
          </li>
          <li>
            Después: inscripción <strong>{mxnAdmin(ENROLLMENT_FEE_AFTER_PROMO)}</strong> (precio regular{" "}
            {mxnAdmin(PRO_SETUP_LIST_PRICE)}).
          </li>
          <li>
            Popup de conversión: inscripción <strong>{mxnAdmin(ENROLLMENT_FEE_POPUP)}</strong> (24 h).
          </li>
          <li>
            Si vuelve a abandonar el pago: inscripción <strong>{mxnAdmin(ENROLLMENT_FEE_FLASH)}</strong> por{" "}
            {ENROLLMENT_FLASH_MINUTES} minutos.
          </li>
        </ol>
        <div style={{ fontSize: ".72rem", color: "#93A4BF", marginTop: 10, lineHeight: 1.5 }}>
          Precio de la inscripción en Stripe (<code>{PRO_SETUP_LOOKUP_KEY}</code>):{" "}
          {formatPrice(setupPrice ?? PRO_SETUP_FALLBACK)}
          {setupPrice ? "" : " (respaldo)"}. El checkout aplica solo un cupón por la diferencia, así que no
          hay que editar Stripe. La fecha y los importes viven en <code>src/lib/pricing.ts</code>.
        </div>
      </div>

      {/* Identidad */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="plane" size={15} /> Identidad de la plataforma</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
          <div>
            <label style={labelStyle}>Nombre de la plataforma</label>
            <input value={cfg.nombrePlataforma} onChange={(e) => set("nombrePlataforma", e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Slogan</label>
            <input value={cfg.slogan} onChange={(e) => set("slogan", e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Correo de contacto</label>
            <input type="email" value={cfg.contactoEmail} onChange={(e) => set("contactoEmail", e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>WhatsApp de soporte</label>
            <input value={cfg.whatsappSoporte} onChange={(e) => set("whatsappSoporte", e.target.value)} style={inputStyle} />
          </div>
        </div>
      </div>

      {/* Mensajes */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="chat" size={15} /> Mensajes automáticos</div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Mensaje de bienvenida</label>
          <textarea value={cfg.mensajeBienvenida} onChange={(e) => set("mensajeBienvenida", e.target.value)} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
        </div>
        <div>
          <label style={labelStyle}>Mensaje de conversión (upgrade)</label>
          <textarea value={cfg.mensajeConversion} onChange={(e) => set("mensajeConversion", e.target.value)} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
        </div>
      </div>

      {/* Parámetros */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="settings" size={15} /> Parámetros de operación</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          <div>
            <label style={labelStyle}>Precio de FlightPath Pro</label>
            <input value={proPriceLabel} readOnly disabled style={{ ...inputStyle, background: "rgba(255,255,255,.05)", color: "#B8C5DA" }} />
            <div style={{ fontSize: ".72rem", color: "#93A4BF", marginTop: 5, lineHeight: 1.5 }}>
              Se lee de Stripe (<code>{PRO_MONTHLY_LOOKUP_KEY}</code>), que es lo que realmente se
              cobra. Para cambiarlo, edita el precio en Stripe: la app lo toma de ahí.
            </div>
          </div>
          <div>
            <label style={labelStyle}>Proveedor de WhatsApp</label>
            <input value={cfg.proveedorWhatsApp} onChange={(e) => set("proveedorWhatsApp", e.target.value)} style={inputStyle} placeholder="Pendiente de integración" />
          </div>
          <div>
            <label style={labelStyle}>Preguntas del simulador</label>
            <input type="number" min="1" value={cfg.simuladorPreguntas} onChange={(e) => setNum("simuladorPreguntas")(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Horas del simulador</label>
            <input type="number" min="1" value={cfg.simuladorHoras} onChange={(e) => setNum("simuladorHoras")(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>% mínimo de clase vista</label>
            <input type="number" min="0" max="100" value={cfg.pctMinimoClase} onChange={(e) => setNum("pctMinimoClase")(e.target.value)} style={inputStyle} />
          </div>
        </div>
      </div>

      {/* Configuración de IA (PRD 9.12) */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="spark" size={15} /> Configuración de IA</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, alignItems: "end" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".84rem", color: "#FFFFFF", fontWeight: 600, cursor: "pointer" }}>
            <input type="checkbox" checked={cfg.iaYarisActiva} onChange={(e) => set("iaYarisActiva", e.target.checked)} style={{ accentColor: "#C7A052", width: 16, height: 16 }} />
            Yaris (tutor IA) activa
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".84rem", color: "#FFFFFF", fontWeight: 600, cursor: "pointer" }}>
            <input type="checkbox" checked={cfg.iaPathyActiva} onChange={(e) => set("iaPathyActiva", e.target.checked)} style={{ accentColor: "#C7A052", width: 16, height: 16 }} />
            Pathy (motivación) activa
          </label>
          <div>
            <label style={labelStyle}>Límite diario de Yaris (plan básico)</label>
            <input type="number" min="0" value={cfg.limiteYarisBasico} onChange={(e) => set("limiteYarisBasico", Math.max(0, parseInt(e.target.value, 10) || 0))} style={inputStyle} />
          </div>
        </div>
        <p style={{ fontSize: ".72rem", color: "#93A4BF", marginTop: 10 }}>Yaris explica con el contenido oficial y nunca modifica el banco de preguntas.</p>
      </div>

      {/* Recordatorios y accesos (PRD 9.12) */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="bell" size={15} /> Recordatorios y accesos</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          <div>
            <label style={labelStyle}>Horario sugerido de recordatorios</label>
            <input value={cfg.recordatorioHorario} onChange={(e) => set("recordatorioHorario", e.target.value)} style={inputStyle} placeholder="19:00" />
          </div>
          <div>
            <label style={labelStyle}>Días sugeridos</label>
            <input value={cfg.recordatorioDias} onChange={(e) => set("recordatorioDias", e.target.value)} style={inputStyle} placeholder="Lunes a viernes" />
          </div>
          <div>
            <label style={labelStyle}>Días del acceso de prueba</label>
            <input type="number" min="1" value={cfg.diasPrueba} onChange={(e) => set("diasPrueba", Math.max(1, parseInt(e.target.value, 10) || 1))} style={inputStyle} />
          </div>
        </div>
      </div>

      {/* Soporte (PRD 9.12) */}
      <div style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={cardHeadStyle}><Icon n="headset" size={15} /> Configuración de soporte</div>
        <label style={labelStyle}>Respuesta automática al recibir un reporte</label>
        <textarea value={cfg.soporteAutoRespuesta} onChange={(e) => set("soporteAutoRespuesta", e.target.value)} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 22 }}>
        <button onClick={save} style={{ ...primaryBtnStyle, padding: "10px 22px" }}>
          <Icon n="check" size={16} /> Guardar configuración
        </button>
      </div>

      {/* Documentos legales */}
      <div style={cardStyle}>
        <div style={cardHeadStyle}><Icon n="doc" size={15} /> Documentos legales</div>
        <p style={{ fontSize: ".82rem", color: "#93A4BF", marginBottom: 10, lineHeight: 1.5 }}>
          Los avisos de privacidad, términos y condiciones publicados a los estudiantes viven en la sección legal pública.
        </p>
        <Link to="/legal" style={{ fontSize: ".8rem", fontWeight: 700, color: "#B8C5DA", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon n="eye" size={15} /> Ver avisos publicados →
        </Link>
      </div>
    </AdminShell>
  );
}
