import { PlaneField } from "@/components/shared/PlaneField";
import type { AdContent } from "@/lib/seo/convocatorias-ads";
import {
  Arrow,
  CSS,
  Check,
  Clouds,
  Cta,
  Eyebrow,
  GOLD,
  GOLDTXT,
  GRAY,
  H2,
  HeroGlobe,
  Html,
  LOGO,
  MONO,
  MUTED,
  NAVY,
  PriceSection,
  SERIF,
  WRAP,
  type Precios,
} from "./ConvocatoriaLanding";

/**
 * Landing de anuncios (Meta Ads): /lp/boeing-737, /lp/embraer-190 y /lp/aon.
 *
 * Versión corta de la landing de convocatoria. Una sola acción en toda la
 * página (crear la cuenta gratis), sin navegación ni enlaces de salida.
 * Orden: promesa → problema → producto → oferta antes del precio → cero
 * riesgo → 5 objeciones → dos caminos. En móvil el botón queda fijo abajo.
 */

const AD_CSS = `
.lpa-bar{display:none}
.lpa-ex{grid-template-columns:repeat(5,minmax(0,1fr))}
@media (max-width: 900px){.lpa-ex{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width: 720px){
  .lpa-bar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:40;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(8,26,53,.94);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-top:1px solid rgba(255,255,255,.12)}
  .lpa-bar a{flex:1}
  .lpa-root{padding-bottom:76px}
}
`;

export function ConvocatoriaAdLanding({ c, precios, risk }: { c: AdContent; precios: Precios; risk: string[] }) {
  const marquee = c.marquee.map((t) => (
    <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 28, paddingRight: 28 }}>
      {t}
      <span style={{ width: 5, height: 5, borderRadius: "50%", background: GOLD }} />
    </span>
  ));
  const d = c.demo;
  return (
    <div className="lpa-root" style={{ fontFamily: "Manrope, system-ui, sans-serif", color: NAVY, background: "#FFFFFF", overflow: "hidden" }}>
      <style>{CSS + AD_CSS}</style>
      <div style={{ background: NAVY, borderBottom: "1px solid rgba(255,255,255,0.08)", color: "#AEBBD1", fontSize: 12.5, textAlign: "center", padding: "9px 20px" }}>
        Práctica independiente · No afiliada a {c.disclaimShort}
      </div>

      {/* PROMESA */}
      <section style={{ position: "relative", background: `radial-gradient(120% 80% at 50% 0%, #0F2A52 0%, ${NAVY} 62%)`, color: "#FFFFFF", isolation: "isolate" }}>
        <PlaneField count={22} color="255,255,255" />
        <div style={{ position: "relative", ...WRAP, padding: "0 24px" }}>
          <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 0", gap: 16, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <img src={LOGO} alt="Logo de FlightPath" width={34} height={34} style={{ borderRadius: 8 }} />
              <span style={{ fontSize: 20, fontWeight: 700 }}>
                Flight<span style={{ color: GOLD }}>Path</span>
              </span>
            </div>
            <a className="lp-cta" href={c.ctaHref} style={{ background: GOLD, color: NAVY, fontWeight: 800, fontSize: 14, textDecoration: "none", borderRadius: 10, padding: "12px 18px", minHeight: 44, boxSizing: "border-box", display: "inline-flex", alignItems: "center", gap: 8 }}>
              {c.navCta} <Arrow />
            </a>
          </header>
          <div style={{ textAlign: "center", padding: "56px 0 0", display: "flex", flexDirection: "column", alignItems: "center" }}>
            <h1 style={{ margin: 0, maxWidth: 980, fontWeight: 400 }}>
              <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 500, letterSpacing: 2, color: GOLD, display: "flex", alignItems: "center", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
                <span style={{ width: 36, height: 1, background: GOLD }} />
                {c.qualifier}
                <span style={{ width: 36, height: 1, background: GOLD }} />
              </span>
              <span style={{ display: "block", fontFamily: SERIF, fontSize: "clamp(44px, 7vw, 86px)", lineHeight: 0.98, letterSpacing: -0.8, margin: "24px 0 0" }}>
                {c.h1a}
                <span style={{ display: "block", color: GOLD, fontStyle: "italic" }}>{c.h1b}</span>
              </span>
            </h1>
            <Html as="p" html={c.subHtml} style={{ fontSize: "clamp(17px, 1.6vw, 20px)", lineHeight: 1.6, color: "#C9D3E3", margin: "26px 0 0", maxWidth: 760 }} />
            <div style={{ marginTop: 34 }}>
              <Cta href={c.ctaHref}>{c.cta}</Cta>
            </div>
            <div style={{ fontSize: 13.5, color: "#AEBBD1", marginTop: 16 }}>{c.micro}</div>
            <ul style={{ listStyle: "none", padding: 0, margin: "26px 0 0", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "10px 26px", fontSize: 15, color: "#E6ECF5" }}>
              {c.bullets.map((b) => (
                <li key={b} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <Check color={GOLD} />
                  {b}
                </li>
              ))}
            </ul>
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

      {/* PROBLEMA */}
      <section style={{ position: "relative", background: `linear-gradient(180deg, ${GRAY} 0%, #fcfbf8 100%)`, padding: "96px 24px", overflow: "hidden", textAlign: "center" }}>
        <div className="lp-grid" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
        <Clouds />
        <div style={{ position: "relative", maxWidth: 860, margin: "0 auto" }}>
          <h2 style={{ ...H2, margin: 0, textWrap: "balance" }}>{c.probBig}</h2>
          <p style={{ fontSize: 19, lineHeight: 1.6, color: "#23395E", margin: "22px auto 0", maxWidth: 640 }}>{c.probSmall}</p>
        </div>
      </section>

      {/* PRODUCTO */}
      <section style={{ padding: "96px 24px" }}>
        <div style={WRAP}>
          {d.kind === "pregunta" ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
              <div style={{ flex: "1 1 380px", minWidth: 0 }}>
                <Eyebrow>EL PRODUCTO</Eyebrow>
                <h2 style={H2}>{d.h2}</h2>
                <p style={{ fontSize: 18, lineHeight: 1.6, color: MUTED, margin: "18px 0 0" }}>Contestas, ves por qué y sabes qué repasar. Sin armar cuestionarios.</p>
              </div>
              <div style={{ flex: "1 1 480px", minWidth: 0, background: GRAY, borderRadius: 22, padding: 26, boxShadow: "0 30px 60px -40px rgba(8,26,53,0.5)" }}>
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
                <div style={{ background: "#FFFFFF", borderRadius: 12, padding: "14px 16px", marginTop: 14, fontSize: 14.5, lineHeight: 1.55, color: "#23395E" }}>
                  <strong style={{ color: NAVY }}>Por qué:</strong> {d.why}
                  <div style={{ fontFamily: MONO, fontSize: 11.5, color: MUTED, marginTop: 8 }}>{d.ref}</div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <Eyebrow>EL PRODUCTO</Eyebrow>
              <h2 style={H2}>{d.h2}</h2>
              <div className="lpa-ex" style={{ display: "grid", gap: 12, marginTop: 34 }}>
                {d.items.map(([img, name]) => (
                  <div key={name} style={{ background: NAVY, color: "#FFFFFF", borderRadius: 14, overflow: "hidden" }}>
                    {img ? (
                      <img src={img} alt="" loading="lazy" width={1280} height={714} style={{ width: "100%", height: "auto", aspectRatio: "16 / 9", objectFit: "cover", display: "block" }} />
                    ) : (
                      <div aria-hidden="true" style={{ width: "100%", aspectRatio: "16 / 9", background: `radial-gradient(circle at 50% 40%, #163D70, ${NAVY})` }} />
                    )}
                    <div style={{ padding: "10px 12px", fontSize: 14, fontWeight: 700 }}>{name}</div>
                  </div>
                ))}
              </div>
              <p style={{ fontSize: 14.5, color: MUTED, margin: "16px 0 0" }}>{d.note}</p>
            </>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", border: "1px solid #E6E9EF", borderRadius: 18, marginTop: 44, overflow: "hidden" }}>
            {d.steps.map(([t, x], i) => (
              <div key={t} style={{ flex: "1 1 200px", padding: "18px 20px", borderLeft: i ? "1px solid #E6E9EF" : undefined }}>
                <div style={{ fontFamily: MONO, fontSize: 11.5, color: GOLDTXT }}>0{i + 1}</div>
                <div style={{ fontWeight: 800, fontSize: 18, marginTop: 4 }}>{t}</div>
                <div style={{ fontSize: 15, color: MUTED, lineHeight: 1.5 }}>{x}</div>
              </div>
            ))}
          </div>
          <div style={{ textAlign: "center", marginTop: 40 }}>
            <Cta href={c.ctaHref}>{c.cta}</Cta>
          </div>
        </div>
      </section>

      {/* OFERTA Y PRECIO */}
      <PriceSection c={c} precios={precios} />

      {/* CERO RIESGO */}
      <section style={{ background: GRAY, padding: "44px 24px" }}>
        <div style={{ ...WRAP, display: "flex", flexWrap: "wrap", gap: "18px 32px" }}>
          {risk.map((r) => (
            <div key={r} style={{ flex: "1 1 240px", display: "flex", gap: 10, alignItems: "flex-start", fontSize: 16, lineHeight: 1.5 }}>
              <Check />
              <Html html={r} />
            </div>
          ))}
        </div>
      </section>

      {/* OBJECIONES */}
      <section style={{ padding: "96px 24px" }}>
        <div style={{ maxWidth: 820, margin: "0 auto" }}>
          <Eyebrow>ANTES DE ENTRAR</Eyebrow>
          <h2 style={H2}>Lo que todos preguntan.</h2>
          <div style={{ borderTop: "1px solid #E6E9EF", marginTop: 34 }}>
            {c.faq.map(([q, a]) => (
              <details key={q} className="lp-q" style={{ borderBottom: "1px solid #E6E9EF" }}>
                <summary style={{ display: "flex", gap: 16, alignItems: "center", padding: "20px 0", minHeight: 44 }}>
                  <h3 style={{ flex: 1, fontSize: 18, fontWeight: 700, lineHeight: 1.4, margin: 0 }}>{q}</h3>
                  <span className="lp-plus" aria-hidden="true" style={{ flex: "0 0 auto", width: 28, height: 28, borderRadius: "50%", border: "1px solid #DDE3EC", display: "inline-flex", alignItems: "center", justifyContent: "center", transition: "transform .2s" }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                  </span>
                </summary>
                <div style={{ padding: "0 44px 22px 0", color: "#23395E", fontSize: 16.5, lineHeight: 1.65 }}>{a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* DOS CAMINOS */}
      <section style={{ background: `radial-gradient(120% 90% at 50% 100%, #0F2A52 0%, ${NAVY} 60%)`, color: "#FFFFFF", padding: "96px 24px 60px" }}>
        <div style={{ ...WRAP, textAlign: "center" }}>
          <Eyebrow dark center>LA DECISIÓN</Eyebrow>
          <h2 style={{ ...H2, maxWidth: 860, marginLeft: "auto", marginRight: "auto" }}>Tienes dos caminos.</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18, marginTop: 44, textAlign: "left" }}>
            <div style={{ border: "1px solid rgba(255,255,255,0.14)", borderRadius: 20, padding: 28, background: "rgba(255,255,255,0.03)" }}>
              <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.4, color: "#AEBBD1" }}>CAMINO 1</div>
              <p style={{ fontSize: 19, lineHeight: 1.55, margin: "12px 0 0", color: "#C9D3E3" }}>{c.path1}</p>
            </div>
            <div style={{ border: `1px solid ${GOLD}`, borderRadius: 20, padding: 28, background: "rgba(199,160,82,0.08)" }}>
              <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.4, color: GOLD }}>CAMINO 2</div>
              <p style={{ fontSize: 19, lineHeight: 1.55, margin: "12px 0 0" }}>{c.path2}</p>
            </div>
          </div>
          <div style={{ marginTop: 40 }}>
            <Cta href={c.ctaHref}>{c.cta}</Cta>
          </div>
          <div style={{ fontSize: 13.5, color: "#AEBBD1", marginTop: 14 }}>{c.micro}</div>
          <p style={{ fontSize: 12.5, color: "#AEBBD1", lineHeight: 1.65, margin: "56px auto 0", textAlign: "left", maxWidth: 900 }}>
            {c.legal}{" "}
            <a href="/legal" style={{ color: "#C9D3E3" }}>Términos y privacidad</a>.
          </p>
        </div>
      </section>

      <div className="lpa-bar">
        <Cta href={c.ctaHref} big={false}>{c.cta}</Cta>
      </div>
    </div>
  );
}
