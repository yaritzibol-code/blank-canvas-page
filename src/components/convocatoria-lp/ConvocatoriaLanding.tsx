import flightpathLogo from "@/assets/flightpath-logo-gold.jpeg.asset.json";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { PlaneField } from "@/components/shared/PlaneField";
import { Footer, Nav } from "@/components/landing/shared";
import type { AdContent, AdDemo as AdDemoData } from "@/lib/seo/convocatorias-ads";
import type { LpContent } from "@/lib/seo/convocatorias-lp";
import type { Precios } from "@/lib/seo/convocatorias-precios";

export type { Precios };

/**
 * Landing de conversión + AEO/GEO para Meta Ads y búsqueda orgánica:
 * /convocatoria-boeing-737, /convocatoria-embraer-190-2027 y /prueba-aon-pilotos.
 *
 * Estructura (Hormozi + desglose tipo Gadzhi): calificador → promesa → respuesta
 * rápida y datos clave (AEO) → problema y "no es tu culpa" → bloque específico →
 * resultado → método → fases → stack y precio → cero riesgo → para ti / no →
 * quién está detrás → comparativa (GEO) → 20 FAQ con <h3> en <summary> → fuentes
 * → dos caminos. Todo el texto existe en el HTML del SSR (SEO.md, regla 4).
 */

export const NAVY = "#081A35";
export const GOLD = "#C7A052";
export const GOLDTXT = "#7A5C1E";
export const GRAY = "#F5F5F7";
export const MUTED = "#4B5B75";
export const SERIF = "'Instrument Serif', serif";
export const MONO = "'JetBrains Mono', monospace";
export const WRAP: CSSProperties = { maxWidth: 1180, margin: "0 auto" };
export const H2: CSSProperties = {
  fontFamily: SERIF,
  fontWeight: 400,
  fontSize: "clamp(36px, 4.6vw, 56px)",
  lineHeight: 1.04,
  letterSpacing: -0.3,
  margin: "14px 0 0",
};
export const LOGO = flightpathLogo.url;
const WINGS = "/aon/wings-gold.webp";
const CLOUDS = "/redesign/e262e5c0cc1ebd63.jpg";
const TEX_DAY = "/flightdeck/tierra-dia-2048.webp";
const TEX_NIGHT = "/flightdeck/tierra-noche-2048.webp";

export const CSS = `
.lp-cta:hover{background:#D4B06A !important}.lp-ghost:hover{background:rgba(255,255,255,.08) !important}
@keyframes lpDrift{0%,100%{transform:translateX(0)}50%{transform:translateX(46px)}}
@keyframes lpDriftRev{0%,100%{transform:translateX(0)}50%{transform:translateX(-38px)}}
@keyframes lpMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.lp-cloud{position:absolute;border-radius:999px;background:radial-gradient(closest-side,rgba(255,255,255,.96),rgba(255,255,255,.55) 62%,rgba(255,255,255,0));filter:blur(8px);pointer-events:none}
.lp-c1{animation:lpDrift 22s ease-in-out infinite}.lp-c2{animation:lpDriftRev 26s ease-in-out infinite}.lp-c3{animation:lpDrift 30s ease-in-out infinite reverse}
.lp-track{animation:lpMarquee 48s linear infinite}
.lp-grid{background-image:linear-gradient(to right,rgba(22,61,112,.05) 1px,transparent 1px),linear-gradient(to bottom,rgba(22,61,112,.05) 1px,transparent 1px);background-size:70px 70px}
details.lp-q>summary{list-style:none;cursor:pointer}details.lp-q>summary::-webkit-details-marker{display:none}details.lp-q[open] .lp-plus{transform:rotate(45deg)}details.lp-q a{color:#7A5C1E;font-weight:600}
@media (prefers-reduced-motion: reduce){.lp-c1,.lp-c2,.lp-c3,.lp-track{animation:none}}
`;

export function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
export function Check({ color = "#1F7A4D" }: { color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 3 }}>
      <path d="M5 12l5 5 9-11" />
    </svg>
  );
}
function Cross() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A33A2B" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 3 }}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
export function Eyebrow({ children, dark = false, center = false }: { children: ReactNode; dark?: boolean; center?: boolean }) {
  const c = dark ? GOLD : GOLDTXT;
  return (
    <div style={{ fontFamily: MONO, fontSize: 12.5, letterSpacing: 1.6, color: c, display: "flex", alignItems: "center", gap: 12, justifyContent: center ? "center" : undefined }}>
      <span style={{ width: 28, height: 1, background: c }} />
      {children}
    </div>
  );
}
export function Cta({ href, children, big = true }: { href: string; children: ReactNode; big?: boolean }) {
  return (
    <a
      className="lp-cta"
      href={href}
      style={{
        background: GOLD,
        color: NAVY,
        fontWeight: 800,
        fontSize: big ? 17 : 16,
        textDecoration: "none",
        borderRadius: 12,
        padding: big ? "18px 28px" : "15px 22px",
        minHeight: 44,
        boxSizing: "border-box",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        boxShadow: "0 14px 30px -14px rgba(199,160,82,0.7)",
      }}
    >
      {children} <Arrow />
    </a>
  );
}
export function Clouds() {
  return (
    <>
      <div className="lp-cloud lp-c1" style={{ width: 420, height: 150, top: 40, left: -80, opacity: 0.9 }} />
      <div className="lp-cloud lp-c2" style={{ width: 520, height: 170, top: 180, right: -120, opacity: 0.85 }} />
      <div className="lp-cloud lp-c3" style={{ width: 360, height: 120, bottom: 30, left: "34%", opacity: 0.7 }} />
    </>
  );
}
export const Html = ({ html, as: Tag = "span", style }: { html: string; as?: "span" | "p" | "div"; style?: CSSProperties }) => (
  <Tag style={style} dangerouslySetInnerHTML={{ __html: html }} />
);

export function HeroGlobe() {
  const gl = useRef<HTMLCanvasElement>(null);
  const fx = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let dead = false;
    import("./lp-globe.js").then(({ globe }) => {
      if (dead || !gl.current) return;
      stop = globe(gl.current, fx.current, { day: TEX_DAY, night: TEX_NIGHT });
    });
    return () => {
      dead = true;
      stop?.();
    };
  }, []);
  return (
    <>
      <canvas ref={gl} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      <canvas ref={fx} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
    </>
  );
}

export function ConvocatoriaLanding({ c, precios, ad }: { c: LpContent; precios: Precios; ad?: AdContent }) {
  // Modo anuncios (`ad`): mismo esqueleto, otro titular, sin bloques de SEO ni
  // enlaces de salida, botón al final de cada sección y botón fijo en móvil.
  const h = ad ?? c;
  const sectionCta = ad ? (
    <div style={{ position: "relative", textAlign: "center", marginTop: 48 }}>
      <Cta href={c.ctaHref}>{c.cta}</Cta>
    </div>
  ) : null;
  const sd = c.seo;
  let n = 0;
  const marquee = c.marquee.map((t) => (
    <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 28, paddingRight: 28 }}>
      {t}
      <span style={{ width: 5, height: 5, borderRadius: "50%", background: GOLD }} />
    </span>
  ));
  return (
    <div className={ad ? "lpa-root" : undefined} style={{ fontFamily: "Manrope, system-ui, sans-serif", color: NAVY, background: "#FFFFFF", overflow: "hidden" }}>
      <style>{CSS + (ad ? AD_CSS : "")}</style>
      {!ad && <Nav />}
      <div style={{ background: NAVY, borderBottom: "1px solid rgba(255,255,255,0.08)", color: "#AEBBD1", fontSize: 12.5, textAlign: "center", padding: "9px 20px" }}>
        Práctica independiente · No afiliada a {c.disclaimShort}
      </div>

      {/* HERO */}
      <section style={{ position: "relative", background: `radial-gradient(120% 80% at 50% 0%, #0F2A52 0%, ${NAVY} 62%)`, color: "#FFFFFF", isolation: "isolate" }}>
        <PlaneField count={22} color="255,255,255" />
        <div style={{ position: "relative", ...WRAP, padding: "0 24px" }}>
          {ad && (
          <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 0", gap: 16, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <a href={ad ? undefined : "/"} style={{ display: "flex", alignItems: "center", gap: 10, color: "#FFFFFF", textDecoration: "none" }}>
              <img src={LOGO} alt="Logo de FlightPath" width={34} height={34} style={{ borderRadius: 8 }} />
              <span style={{ fontSize: 20, fontWeight: 700 }}>
                Flight<span style={{ color: GOLD }}>Path</span>
              </span>
            </a>
            <a className="lp-cta" href={c.ctaHref} style={{ background: GOLD, color: NAVY, fontWeight: 800, fontSize: 14, textDecoration: "none", borderRadius: 10, padding: "12px 18px", minHeight: 44, boxSizing: "border-box", display: "inline-flex", alignItems: "center", gap: 8 }}>
              {c.navCta} <Arrow />
            </a>
          </header>
          )}
          {!ad && (
          <nav aria-label="Ruta de navegación" style={{ paddingTop: 18, fontSize: 13, color: "#AEBBD1" }}>
            <a href="/" style={{ color: "#AEBBD1" }}>Inicio</a> <span aria-hidden="true">›</span> <span style={{ color: "#FFFFFF" }}>{sd.crumb}</span>
          </nav>
          )}
          <div style={{ textAlign: "center", padding: "46px 0 0", display: "flex", flexDirection: "column", alignItems: "center" }}>
            <h1 style={{ margin: 0, maxWidth: 980, fontWeight: 400 }}>
              <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 500, letterSpacing: 2, color: GOLD, display: "flex", alignItems: "center", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
                <span style={{ width: 36, height: 1, background: GOLD }} />
                {h.qualifier}
                <span style={{ width: 36, height: 1, background: GOLD }} />
              </span>
              <span style={{ display: "block", fontFamily: SERIF, fontSize: "clamp(46px, 7vw, 86px)", lineHeight: 0.98, letterSpacing: -0.8, margin: "24px 0 0" }}>
                {h.h1a}
                <span style={{ display: "block", color: GOLD, fontStyle: "italic" }}>{h.h1b}</span>
              </span>
            </h1>
            <Html as="p" html={h.subHtml} style={{ fontSize: "clamp(17px, 1.6vw, 20px)", lineHeight: 1.6, color: "#C9D3E3", margin: "26px 0 0", maxWidth: 760 }} />
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 14, marginTop: 34 }}>
              <Cta href={c.ctaHref}>{c.cta}</Cta>
              {!ad && (
              <a className="lp-ghost" href="#incluye" style={{ color: "#FFFFFF", fontWeight: 600, fontSize: 16, textDecoration: "none", border: "1px solid rgba(255,255,255,0.3)", borderRadius: 12, padding: "17px 24px", minHeight: 44, boxSizing: "border-box", display: "inline-flex", alignItems: "center" }}>
                Ver qué incluye
              </a>
              )}
            </div>
            <div style={{ fontSize: 13.5, color: "#AEBBD1", marginTop: 16 }}>{c.micro}</div>
            {ad && (
              <ul style={{ listStyle: "none", padding: 0, margin: "26px 0 0", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "10px 26px", fontSize: 15, color: "#E6ECF5" }}>
                {ad.bullets.map((b) => (
                  <li key={b} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <Check color={GOLD} />
                    {b}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div style={{ position: "relative", height: 520, marginTop: 12 }}>
          <HeroGlobe />
          <div style={{ position: "absolute", left: 24, right: 24, bottom: 28, ...WRAP, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", background: "rgba(8,26,53,0.55)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 18, backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", overflow: "hidden" }}>
            {c.stats.map(([num, label], i) => (
              <div key={label} style={{ padding: 18, borderLeft: i ? "1px solid rgba(255,255,255,0.1)" : undefined }}>
                <div style={{ fontFamily: SERIF, fontSize: 38, lineHeight: 1, color: GOLD }}>{num}</div>
                <div style={{ fontSize: 13.5, color: "#C9D3E3", marginTop: 8, lineHeight: 1.35 }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div aria-hidden="true" style={{ background: NAVY, borderTop: "1px solid rgba(255,255,255,0.08)", borderBottom: "1px solid rgba(255,255,255,0.08)", overflow: "hidden", padding: "16px 0" }}>
        <div className="lp-track" style={{ display: "inline-flex", whiteSpace: "nowrap", fontFamily: MONO, fontSize: 13, letterSpacing: 2, color: "#C9D3E3" }}>
          {marquee}
          {marquee}
        </div>
      </div>

      {/* RESPUESTA RÁPIDA + DATOS CLAVE (AEO/GEO) */}
      {!ad && (
      <section style={{ padding: "80px 24px 90px" }}>
        <div style={{ ...WRAP, display: "flex", flexWrap: "wrap", gap: 44, alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
            <Eyebrow>RESPUESTA RÁPIDA</Eyebrow>
            <h2 style={{ fontSize: 26, lineHeight: 1.25, letterSpacing: -0.2, margin: "16px 0 0" }}>{sd.quick_q}</h2>
            <p style={{ fontSize: 19, lineHeight: 1.65, margin: "14px 0 0", fontWeight: 500 }}>{sd.quick}</p>
            <p style={{ fontSize: 14, color: MUTED, margin: "14px 0 0" }}>
              Fuente principal:{" "}
              <a href={sd.sources[0][1]} rel="noopener" style={{ color: GOLDTXT }}>{sd.sources[0][0]}</a>
            </p>
            <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1, color: MUTED, marginTop: 18 }}>
              ACTUALIZADO · <time dateTime={sd.updated}>{sd.updated_txt.toUpperCase()}</time>
            </div>
          </div>
          <div style={{ flex: "1 1 520px", minWidth: 0, background: GRAY, borderRadius: 22, padding: "26px 28px" }}>
            <h2 style={{ fontSize: 20, margin: "0 0 12px" }}>Datos clave: {sd.crumb}</h2>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {sd.facts.map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row" style={{ textAlign: "left", verticalAlign: "top", padding: "13px 16px 13px 0", fontSize: 14, color: MUTED, fontWeight: 600, width: "34%", borderTop: "1px solid #E6E9EF" }}>{k}</th>
                    <td style={{ padding: "13px 0", fontSize: 15, lineHeight: 1.55, borderTop: "1px solid #E6E9EF" }}>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      )}

      {/* PROBLEMA */}
      <section style={{ position: "relative", background: `linear-gradient(180deg, ${GRAY} 0%, #f8f7f3 55%, #fcfbf8 100%)`, padding: "110px 24px", overflow: "hidden" }}>
        <div className="lp-grid" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
        <Clouds />
        <div style={{ position: "relative", ...WRAP, display: "flex", flexWrap: "wrap", gap: 56, alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 480px", minWidth: 0 }}>
            <Eyebrow>{c.probEyebrow}</Eyebrow>
            <h2 style={H2}>{c.probH2}</h2>
          </div>
          <div style={{ flex: "1 1 440px", minWidth: 0, fontSize: 17.5, lineHeight: 1.7, color: "#23395E" }}>
            {c.probStoryHtml.map((h) => (
              <Html key={h} as="p" html={h} style={{ margin: "0 0 18px" }} />
            ))}
            <div style={{ background: "#FFFFFF", border: "1px solid #E6E9EF", borderRadius: 16, padding: "20px 22px", marginTop: 8, boxShadow: "0 18px 40px -28px rgba(8,26,53,0.4)" }}>
              <div style={{ fontFamily: MONO, fontSize: 11.5, letterSpacing: 1.4, color: GOLDTXT }}>NO ES TU CULPA</div>
              <p style={{ margin: "8px 0 0", color: NAVY, fontWeight: 600 }}>{c.probBlame}</p>
            </div>
          </div>
        </div>
        {sectionCta}
      </section>

      <Extra c={c} cta={sectionCta} />
      {ad?.demo ? <AdDemo d={ad.demo} c={c} /> : null}

      {/* RESULTADO */}
      <section style={{ position: "relative", background: NAVY, color: "#FFFFFF", padding: "110px 24px", overflow: "hidden" }}>
        <img src={c.outcomeImg} alt="" aria-hidden="true" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.28 }} />
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(90deg, ${NAVY} 30%, rgba(8,26,53,0.55) 100%)` }} />
        <div style={{ position: "relative", ...WRAP }}>
          <Eyebrow dark>EL RESULTADO</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 820 }}>{c.outH2}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, marginTop: 48 }}>
            {c.outcomes.map(([lab, t, d]) => (
              <div key={lab} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 18, padding: 24 }}>
                <div style={{ fontFamily: MONO, fontSize: 11.5, letterSpacing: 1.4, color: GOLD }}>{lab}</div>
                <h3 style={{ fontSize: 20, margin: "12px 0 8px", lineHeight: 1.3 }}>{t}</h3>
                <p style={{ margin: 0, color: "#C9D3E3", lineHeight: 1.6, fontSize: 15 }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
        {sectionCta}
      </section>

      {/* MÉTODO */}
      <section style={{ padding: "110px 24px" }}>
        <div style={WRAP}>
          <Eyebrow>EL MÉTODO</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 820 }}>{c.mechH2}</h2>
          <p style={{ fontSize: 17.5, lineHeight: 1.65, color: MUTED, maxWidth: 720, margin: "18px 0 0" }}>{c.mechP}</p>
          <ol style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", marginTop: 48, border: "1px solid #E6E9EF", borderRadius: 20, overflow: "hidden" }}>
            {c.mech.map(([num, t, d], i) => {
              const last = i === c.mech.length - 1;
              return (
                <li key={num} style={{ background: last ? NAVY : "#FFFFFF", color: last ? "#FFFFFF" : NAVY, padding: "30px 26px", borderLeft: i ? "1px solid #E6E9EF" : undefined }}>
                  <div style={{ fontFamily: SERIF, fontSize: 54, lineHeight: 1, color: last ? GOLD : GOLDTXT }}>{num}</div>
                  <h3 style={{ fontSize: 21, margin: "14px 0 8px" }}>{t}</h3>
                  <p style={{ margin: 0, color: last ? "#C9D3E3" : MUTED, lineHeight: 1.6, fontSize: 15 }}>{d}</p>
                </li>
              );
            })}
          </ol>
        </div>
        {sectionCta}
      </section>

      {/* FASES */}
      <section id="incluye" style={{ position: "relative", background: GRAY, padding: "110px 24px", overflow: "hidden" }}>
        <div className="lp-grid" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
        <div style={{ position: "relative", ...WRAP }}>
          <Eyebrow>QUÉ INCLUYE</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 820 }}>{c.phasesH2}</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 48 }}>
            {c.phases.map(([t, d, chips], i) => (
              <div key={t} style={{ background: "#FFFFFF", border: "1px solid #E6E9EF", borderRadius: 18, padding: "24px 26px", display: "flex", flexWrap: "wrap", gap: "18px 32px", alignItems: "center" }}>
                <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.6, color: GOLDTXT, flex: "0 0 92px" }}>FASE 0{i + 1}</div>
                <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                  <h3 style={{ fontSize: 21, margin: 0 }}>{t}</h3>
                  <p style={{ margin: "6px 0 0", color: MUTED, lineHeight: 1.6, fontSize: 15 }}>{d}</p>
                </div>
                <div style={{ flex: "1 1 300px", display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {chips.map((ch) => (
                    <span key={ch} style={{ fontFamily: MONO, fontSize: 11.5, letterSpacing: 0.6, color: "#163D70", background: "#EEF2F8", border: "1px solid #DDE3EC", borderRadius: 999, padding: "6px 11px" }}>{ch}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 15, color: MUTED, margin: "20px 0 0" }}>{c.phasesNote}</p>
        </div>
        {sectionCta}
      </section>

      {/* STACK + PRECIO */}
      <PriceSection c={c} precios={precios} />

      {/* CERO RIESGO */}
      <section style={{ position: "relative", background: `linear-gradient(180deg, #fcfbf8 0%, ${GRAY} 100%)`, padding: "110px 24px", overflow: "hidden" }}>
        <Clouds />
        <div style={{ position: "relative", ...WRAP, display: "flex", flexWrap: "wrap", gap: 40, alignItems: "center" }}>
          <div style={{ flex: "0 1 360px", minWidth: 0, display: "flex", justifyContent: "center" }}>
            <img src={WINGS} alt="Alas doradas de FlightPath" loading="lazy" width={520} height={326} style={{ width: "100%", maxWidth: 340, height: "auto", borderRadius: 20, boxShadow: "0 30px 60px -30px rgba(8,26,53,0.6)" }} />
          </div>
          <div style={{ flex: "1 1 480px", minWidth: 0 }}>
            <Eyebrow>CERO RIESGO PARA EMPEZAR</Eyebrow>
            <h2 style={H2}>Pruébalo antes de pagar un peso.</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 28, fontSize: 16.5, lineHeight: 1.55 }}>
              {c.riskHtml.map((h) => (
                <div key={h} style={{ display: "flex", gap: 12 }}>
                  <Check />
                  <Html html={h} />
                </div>
              ))}
            </div>
          </div>
        </div>
        {sectionCta}
      </section>

      {/* PARA TI */}
      <section style={{ padding: "110px 24px" }}>
        <div style={WRAP}>
          <Eyebrow>¿ES PARA TI?</Eyebrow>
          <h2 style={H2}>Seamos claros desde ahora.</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20, marginTop: 44 }}>
            <div style={{ background: "#F1F8F4", border: "1px solid #CFE6D8", borderRadius: 20, padding: 30 }}>
              <h3 style={{ fontSize: 22, margin: "0 0 18px" }}>Es para ti si…</h3>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14, fontSize: 16, lineHeight: 1.55 }}>
                {c.forList.map((t) => (
                  <li key={t} style={{ display: "flex", gap: 12 }}><Check />{t}</li>
                ))}
              </ul>
            </div>
            <div style={{ background: "#FBF1EF", border: "1px solid #F0D3CD", borderRadius: 20, padding: 30 }}>
              <h3 style={{ fontSize: 22, margin: "0 0 18px" }}>No es para ti si…</h3>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14, fontSize: 16, lineHeight: 1.55 }}>
                {c.notFor.map((t) => (
                  <li key={t} style={{ display: "flex", gap: 12 }}><Cross />{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        {sectionCta}
      </section>

      {/* QUIÉN ESTÁ DETRÁS */}
      <section style={{ position: "relative", background: NAVY, color: "#FFFFFF", padding: "100px 24px", overflow: "hidden" }}>
        <img src={CLOUDS} alt="" aria-hidden="true" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.35 }} />
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(8,26,53,0.4), ${NAVY})` }} />
        <div style={{ position: "relative", ...WRAP, display: "flex", flexWrap: "wrap", gap: 48, alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 520px", minWidth: 0 }}>
            <Eyebrow dark>QUIÉN ESTÁ DETRÁS</Eyebrow>
            <h2 style={H2}>Hecha en México por pilotos, para pilotos.</h2>
            <p style={{ fontSize: 17.5, lineHeight: 1.7, color: "#C9D3E3", margin: "20px 0 0", maxWidth: 640 }}>{c.trust}</p>
            {!ad && (
            <p style={{ margin: "16px 0 0" }}>
              <a href="/sobre-flightpath" style={{ color: GOLD, fontWeight: 600 }}>Conoce quién está detrás de FlightPath</a>
            </p>
            )}
          </div>
          <div style={{ flex: "1 1 320px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
            {c.trustFacts.map(([num, l]) => (
              <div key={l} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 16, padding: 18 }}>
                <div style={{ fontFamily: SERIF, fontSize: 32, color: GOLD, lineHeight: 1 }}>{num}</div>
                <div style={{ fontSize: 13.5, color: "#C9D3E3", marginTop: 8, lineHeight: 1.4 }}>{l}</div>
              </div>
            ))}
          </div>
        </div>
        {sectionCta}
      </section>

      {/* COMPARATIVA (GEO) */}
      <section style={{ padding: "100px 24px" }}>
        <div style={WRAP}>
          <Eyebrow>COMPARATIVA</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 860 }}>{sd.compare.h2}</h2>
          <div style={{ overflowX: "auto", marginTop: 40 }}>
            <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <td />
                  {sd.compare.cols.map((col, i) => {
                    const last = i === sd.compare.cols.length - 1;
                    return (
                      <th key={col} scope="col" style={{ textAlign: "left", padding: 16, fontSize: 14, background: last ? NAVY : undefined, color: last ? "#FFFFFF" : MUTED, borderRadius: last ? "12px 12px 0 0" : undefined }}>{col}</th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sd.compare.rows.map(([lab, vals]) => (
                  <tr key={lab}>
                    <th scope="row" style={{ textAlign: "left", padding: "14px 16px 14px 0", fontSize: 14, color: MUTED, fontWeight: 600, borderTop: "1px solid #E6E9EF", whiteSpace: "nowrap" }}>{lab}</th>
                    {vals.map((v, i) => {
                      const last = i === vals.length - 1;
                      return (
                        <td key={i} style={{ padding: "14px 16px", fontSize: 15, lineHeight: 1.5, borderTop: "1px solid #E6E9EF", background: last ? "#F3F6FB" : undefined, fontWeight: last ? 600 : undefined }}>{v}</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 15, color: MUTED, margin: "18px 0 0", lineHeight: 1.6 }}>{sd.compare.note}</p>
        </div>
        {sectionCta}
      </section>

      {/* FAQ */}
      <section style={{ padding: "110px 24px", background: "#FFFFFF" }}>
        <div style={{ maxWidth: 900, margin: "0 auto" }}>
          <Eyebrow>{ad ? "ANTES DE ENTRAR" : "PREGUNTAS FRECUENTES"}</Eyebrow>
          <h2 style={H2}>{ad ? "Lo que todos preguntan antes de entrar." : sd.faq_h2}</h2>
          {(ad ? ad.faq : c.faq).map(([group, qs]) => (
            <div key={group}>
              <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.6, color: MUTED, margin: "48px 0 6px" }}>{group.toUpperCase()}</div>
              <div style={{ borderTop: "1px solid #E6E9EF" }}>
                {qs.map(([q, a]) => {
                  n += 1;
                  return (
                    <details key={q} className="lp-q" style={{ borderBottom: "1px solid #E6E9EF" }}>
                      <summary style={{ display: "flex", gap: 16, alignItems: "flex-start", padding: "20px 0", minHeight: 44 }}>
                        <span style={{ fontFamily: MONO, fontSize: 12, color: GOLDTXT, paddingTop: 4, flex: "0 0 26px" }}>{String(n).padStart(2, "0")}</span>
                        <h3 style={{ flex: 1, fontSize: 17.5, fontWeight: 700, lineHeight: 1.45, margin: 0 }}>{q}</h3>
                        <span className="lp-plus" aria-hidden="true" style={{ flex: "0 0 auto", width: 28, height: 28, borderRadius: "50%", border: "1px solid #DDE3EC", display: "inline-flex", alignItems: "center", justifyContent: "center", transition: "transform .2s" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                        </span>
                      </summary>
                      <Html as="div" html={a} style={{ padding: "0 44px 22px 42px", color: "#23395E", fontSize: 16, lineHeight: 1.7 }} />
                      {ad && (
                        <p style={{ margin: "-10px 0 22px 42px" }}>
                          <a href={c.ctaHref} style={{ color: GOLDTXT, fontWeight: 700 }}>{c.cta} →</a>
                        </p>
                      )}
                    </details>
                  );
                })}
              </div>
            </div>
          ))}
          {!ad && (
          <div style={{ marginTop: 48, background: GRAY, borderRadius: 18, padding: "22px 26px" }}>
            <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.4, color: MUTED }}>
              FUENTES · ACTUALIZADO EL <time dateTime={sd.updated}>{sd.updated_txt.toUpperCase()}</time>
            </div>
            <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: 15, lineHeight: 1.6 }}>
              {sd.sources.map(([t, u]) => (
                <li key={u} style={{ margin: "6px 0" }}>
                  <a href={u} rel="noopener" style={{ color: GOLDTXT }}>{t}</a>
                </li>
              ))}
            </ul>
          </div>
          )}
        </div>
        {sectionCta}
      </section>

      {/* ENLACES INTERNOS */}
      {!ad && (
      <section style={{ padding: "90px 24px", background: GRAY }}>
        <div style={WRAP}>
          <Eyebrow>SIGUE LEYENDO</Eyebrow>
          <h2 style={H2}>Guías relacionadas de FlightPath.</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: "36px 0 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
            {sd.related.map(([t, href, d]) => (
              <li key={href} style={{ background: "#FFFFFF", border: "1px solid #E6E9EF", borderRadius: 16, padding: "20px 22px" }}>
                <a href={href} style={{ color: NAVY, fontWeight: 700, fontSize: 17, textDecoration: "none" }}>{t}</a>
                <p style={{ margin: "6px 0 0", color: MUTED, fontSize: 14.5, lineHeight: 1.55 }}>{d}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      )}

      {/* DOS CAMINOS */}
      <section style={{ position: "relative", background: `radial-gradient(120% 90% at 50% 100%, #0F2A52 0%, ${NAVY} 60%)`, color: "#FFFFFF", padding: "110px 24px 90px", overflow: "hidden" }}>
        <div style={{ position: "relative", ...WRAP, textAlign: "center" }}>
          <Eyebrow dark center>LA DECISIÓN</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 860, marginLeft: "auto", marginRight: "auto" }}>Tienes dos caminos.</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18, marginTop: 44, textAlign: "left" }}>
            <div style={{ border: "1px solid rgba(255,255,255,0.14)", borderRadius: 20, padding: 28, background: "rgba(255,255,255,0.03)" }}>
              <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.4, color: "#AEBBD1" }}>CAMINO 1</div>
              <p style={{ fontSize: 19, lineHeight: 1.55, margin: "12px 0 0", color: "#C9D3E3" }}>{h.path1}</p>
            </div>
            <div style={{ border: `1px solid ${GOLD}`, borderRadius: 20, padding: 28, background: "rgba(199,160,82,0.08)" }}>
              <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.4, color: GOLD }}>CAMINO 2</div>
              <p style={{ fontSize: 19, lineHeight: 1.55, margin: "12px 0 0" }}>{h.path2}</p>
            </div>
          </div>
          <div style={{ marginTop: 40 }}>
            <Cta href={c.ctaHref}>{c.cta}</Cta>
          </div>
          <div style={{ fontSize: 13.5, color: "#AEBBD1", marginTop: 14 }}>{c.micro}</div>
          <p style={{ fontSize: 12.5, color: "#AEBBD1", lineHeight: 1.65, margin: "56px auto 0", textAlign: "left", maxWidth: 900 }}>{c.legal}{ad ? <> <a href="/legal" style={{ color: "#C9D3E3" }}>Términos y privacidad</a>.</> : null}</p>
        </div>
      </section>
      {!ad && <Footer />}
      {ad && (
        <div className="lpa-bar">
          <Cta href={c.ctaHref} big={false}>{c.cta}</Cta>
        </div>
      )}
    </div>
  );
}

export function PriceSection({
  c,
  precios,
}: {
  c: Pick<LpContent, "stackH2" | "stack" | "ctaHref" | "cta">;
  precios: Precios;
}) {
  const { mensual, anual, inscripcion } = precios;
  return (
    <section style={{ background: `radial-gradient(120% 90% at 80% 0%, #0F2A52 0%, ${NAVY} 60%)`, color: "#FFFFFF", padding: "110px 24px" }}>
      <div style={{ ...WRAP, display: "flex", flexWrap: "wrap", gap: 48, alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 520px", minWidth: 0 }}>
          <Eyebrow dark>TODO LO QUE TE LLEVAS</Eyebrow>
          <h2 style={H2}>{c.stackH2}</h2>
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", marginTop: 34, borderTop: "1px solid rgba(255,255,255,0.12)" }}>
            {c.stack.map(([t, w]) => (
              <li key={t} style={{ display: "flex", gap: 14, padding: "18px 0", borderBottom: "1px solid rgba(255,255,255,0.12)" }}>
                <Check color={GOLD} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 17 }}>{t}</div>
                  <div style={{ color: "#C9D3E3", fontSize: 15, lineHeight: 1.55, marginTop: 4 }}>{w}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div style={{ flex: "1 1 380px", minWidth: 0, maxWidth: 460, background: "#FFFFFF", color: NAVY, borderRadius: 22, padding: 32, boxShadow: "0 40px 80px -30px rgba(0,0,0,0.6)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: 0.6, color: MUTED }}>FLIGHTPATH PRO</span>
            <span style={{ fontFamily: MONO, fontSize: 11, background: GOLD, color: NAVY, borderRadius: 999, padding: "5px 10px", fontWeight: 600 }}>ACCESO COMPLETO</span>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 14 }}>
            <span style={{ fontFamily: SERIF, fontSize: 68, lineHeight: 1 }}>${mensual.toLocaleString("es-MX")}</span>
            <span style={{ color: MUTED }}>MXN / mes</span>
          </div>
          <div style={{ fontSize: 14.5, color: MUTED, marginTop: 6 }}>
            O ${anual.toLocaleString("es-MX")} MXN al año.
            {anual === mensual * 10 && " 12 meses por el precio de 10."}
          </div>
          <div style={{ background: GRAY, borderRadius: 12, padding: "12px 14px", fontSize: 14, color: "#23395E", marginTop: 16, lineHeight: 1.5 }}>
            {inscripcion ? (
              <>Más inscripción única de <strong>{inscripcion}</strong>, con el primer pago mensual o anual.</>
            ) : (
              <strong>Sin costo de inscripción.</strong>
            )}
          </div>
          <div style={{ marginTop: 22, display: "flex", flexDirection: "column" }}>
            <Cta href={c.ctaHref} big={false}>{c.cta}</Cta>
          </div>
          <div style={{ fontSize: 13, color: MUTED, textAlign: "center", marginTop: 12, lineHeight: 1.5 }}>Empiezas gratis y sin tarjeta. Pago seguro con Stripe.</div>
        </div>
      </div>
    </section>
  );
}

function Extra({ c, cta }: { c: LpContent; cta?: ReactNode }) {
  const x = c.extra;
  if (x.kind === "timeline")
    return (
      <section style={{ padding: "100px 24px" }}>
        <div style={WRAP}>
          <Eyebrow>{x.eyebrow}</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 820 }}>{x.h2}</h2>
          <ol style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginTop: 44 }}>
            {x.items.map(([d, t, hi]) => (
              <li key={t} style={{ background: hi ? NAVY : "#FFFFFF", color: hi ? "#FFFFFF" : NAVY, border: `1px solid ${hi ? NAVY : "#E6E9EF"}`, borderRadius: 16, padding: 18 }}>
                <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: 1, color: hi ? GOLD : MUTED }}>{d}</div>
                <div style={{ fontWeight: 700, marginTop: 10, fontSize: 16 }}>{t}</div>
              </li>
            ))}
          </ol>
          <p style={{ fontSize: 15, color: MUTED, margin: "18px 0 0", maxWidth: 760, lineHeight: 1.6 }}>{x.note}</p>
        </div>
      {cta}
      </section>
    );
  if (x.kind === "temario") {
    const max = Math.max(...x.materias.map(([, v]) => v));
    return (
      <section style={{ padding: "100px 24px" }}>
        <div style={{ ...WRAP, display: "flex", flexWrap: "wrap", gap: 48 }}>
          <div style={{ flex: "1 1 480px", minWidth: 0 }}>
            <Eyebrow>{x.eyebrow}</Eyebrow>
            <h2 style={H2}>{x.h2}</h2>
            <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10, marginTop: 32 }}>
              {x.items.map(([code, name, sub]) => (
                <li key={code} style={{ display: "flex", gap: 14, alignItems: "flex-start", background: "#FFFFFF", border: "1px solid #E6E9EF", borderRadius: 14, padding: "16px 18px" }}>
                  <span style={{ fontFamily: MONO, fontSize: 11.5, background: GRAY, borderRadius: 6, padding: "5px 8px", color: "#163D70", whiteSpace: "nowrap" }}>FAA-H-{code}</span>
                  <span style={{ fontSize: 16, lineHeight: 1.45 }}>
                    <strong>{name}</strong>
                    {sub ? <><br /><span style={{ color: MUTED }}>{sub}</span></> : null}
                  </span>
                </li>
              ))}
            </ul>
            <p style={{ fontSize: 14, color: MUTED, margin: "14px 0 0", lineHeight: 1.6 }}>{x.note}</p>
          </div>
          <div style={{ flex: "1 1 380px", minWidth: 0, background: GRAY, borderRadius: 22, padding: 30, alignSelf: "flex-start" }}>
            <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.4, color: GOLDTXT }}>BANCO FLIGHTPATH · POR MATERIA</div>
            <h3 style={{ fontSize: 22, margin: "12px 0 24px" }}>Así se reparten las preguntas</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {x.materias.map(([name, count]) => (
                <div key={name}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15 }}>
                    <span style={{ fontWeight: 600 }}>{name}</span>
                    <span style={{ fontFamily: MONO, color: MUTED }}>{count}</span>
                  </div>
                  <div style={{ height: 8, background: "#EEF1F6", borderRadius: 99, marginTop: 8 }}>
                    <div style={{ width: `${Math.round((count / max) * 100)}%`, height: 8, background: GOLD, borderRadius: 99 }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      {cta}
      </section>
    );
  }
  return (
    <section style={{ padding: "100px 24px" }}>
      <div style={WRAP}>
        <Eyebrow>{x.eyebrow}</Eyebrow>
        <h2 style={{ ...H2, maxWidth: 860 }}>{x.h2}</h2>
        <p style={{ fontSize: 17, lineHeight: 1.65, color: MUTED, maxWidth: 720, margin: "18px 0 0" }}>{x.note}</p>
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 14, marginTop: 40 }}>
          {x.items.map(([img, name, skill]) => (
            <li key={name} style={{ background: NAVY, color: "#FFFFFF", borderRadius: 18, overflow: "hidden", border: "1px solid rgba(255,255,255,0.08)" }}>
              {img ? (
                <img src={img} alt={`Ejercicio ${name} del simulador AON de FlightPath`} loading="lazy" width={1280} height={714} style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block" }} />
              ) : (
                <div aria-hidden="true" style={{ width: "100%", aspectRatio: "16 / 9", background: `radial-gradient(circle at 50% 40%, #163D70, ${NAVY})` }} />
              )}
              <div style={{ padding: "18px 18px 20px" }}>
                <h3 style={{ fontSize: 18, margin: 0 }}>{name}</h3>
                <p style={{ margin: "6px 0 0", color: "#C9D3E3", fontSize: 14, lineHeight: 1.5 }}>{skill}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {cta}
    </section>
  );
}

const AD_CSS = `
.lpa-bar{display:none}
@media (max-width: 720px){
  .lpa-bar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:40;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(8,26,53,.94);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-top:1px solid rgba(255,255,255,.12)}
  .lpa-bar a{flex:1}
  .lpa-root{padding-bottom:76px}
}
`;

/** Muestra del producto: una pregunta ilustrativa con su explicación. */
function AdDemo({ d, c }: { d: AdDemoData; c: LpContent }) {
  return (
    <section style={{ padding: "100px 24px", background: GRAY }}>
      <div style={{ ...WRAP, display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
        <div style={{ flex: "1 1 380px", minWidth: 0 }}>
          <Eyebrow>EL PRODUCTO</Eyebrow>
          <h2 style={H2}>{d.h2}</h2>
          <p style={{ fontSize: 18, lineHeight: 1.6, color: MUTED, margin: "18px 0 0" }}>Contestas, ves por qué y sabes qué repasar. Sin armar cuestionarios.</p>
          <div style={{ marginTop: 28 }}>
            <Cta href={c.ctaHref}>{c.cta}</Cta>
          </div>
        </div>
        <div style={{ flex: "1 1 480px", minWidth: 0, background: "#FFFFFF", borderRadius: 22, padding: 26, boxShadow: "0 30px 60px -40px rgba(8,26,53,0.5)" }}>
          <div style={{ fontFamily: MONO, fontSize: 11.5, letterSpacing: 1.4, color: GOLDTXT }}>{d.tag}</div>
          <p style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.4, margin: "12px 0 16px" }}>{d.q}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {d.opts.map((o, i) => (
              <div key={o} style={{ display: "flex", gap: 12, alignItems: "flex-start", border: `1px solid ${i === 0 ? "#1F7A4D" : "#E6E9EF"}`, background: i === 0 ? "#F1F8F4" : "#FFFFFF", borderRadius: 12, padding: "13px 14px", fontSize: 15.5, lineHeight: 1.45 }}>
                <span style={{ fontFamily: MONO, fontSize: 12, color: MUTED, paddingTop: 2 }}>{"ABC"[i]}</span>
                <span style={{ flex: 1 }}>{o}</span>
                {i === 0 ? <Check /> : null}
              </div>
            ))}
          </div>
          <div style={{ background: GRAY, borderRadius: 12, padding: "14px 16px", marginTop: 14, fontSize: 14.5, lineHeight: 1.55, color: "#23395E" }}>
            <strong style={{ color: NAVY }}>Por qué:</strong> {d.why}
            <div style={{ fontFamily: MONO, fontSize: 11.5, color: MUTED, marginTop: 8 }}>{d.ref}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
