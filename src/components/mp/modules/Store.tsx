import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { Check, Sparkle } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { MP_CARD_TIERS, MP_FEATURED_OFF, cardOf } from "@/lib/mp/cards";
import { mpBuyCard, mpStore } from "@/lib/mp/mp.functions";
import type { MpStore } from "@/lib/mp/shared";
import { play, useTicker } from "../pieces";
import { CardArt, CardLabel } from "./CallingCard";
import { untilText } from "./format";

const fmt = (n: number) => n.toLocaleString("es-MX");

export function Price({ n, was }: { n: number; was?: number }) {
  return (
    <span className="mpk-price">
      <Sparkle size={15} weight="duotone" />
      <b>{fmt(n)}</b>
      {was && was !== n && <s>{fmt(was)}</s>}
    </span>
  );
}

export function useStore(): {
  data: MpStore | null;
  failed: boolean;
  setData: (d: MpStore) => void;
  reload: () => void;
} {
  const [data, setData] = useState<MpStore | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    mpStore()
      .then((d) => {
        setData(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(reload, [reload]);
  return { data, failed, setData, reload };
}

export function Store({ onEquipped }: { onEquipped: () => void }) {
  const { data, failed, setData, reload } = useStore();
  const [buying, setBuying] = useState<{ id: string; price: number } | null>(null);
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [error, setError] = useState<string | null>(null);
  const client = useQueryClient();
  useTicker(true, 30000);

  const ends = data?.dailyEndsAt ?? 0;
  useEffect(() => {
    if (!ends) return;
    const t = window.setTimeout(reload, Math.max(1000, ends - Date.now() + 1500));
    return () => window.clearTimeout(t);
  }, [ends, reload]);

  const ask = (id: string, price: number) => {
    setBuying({ id, price });
    setState("ask");
    setError(null);
    play("ui_select");
  };
  const buy = async () => {
    if (!buying || state !== "ask") return;
    setState("busy");
    try {
      setData(await mpBuyCard({ data: { cardId: buying.id } }));
      setState("done");
      play("level_up");
      onEquipped();
      void client.invalidateQueries({ queryKey: ["flightdeck-points"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar la compra");
      setState("ask");
    }
  };

  if (!data)
    return (
      <p className="mpk-muted">
        {failed ? "La tienda no está disponible por ahora." : "Abriendo la tienda…"}
      </p>
    );
  const f = data.featured;
  const star = cardOf(f.id);
  return (
    <div className="mpk-store">
      <header className="mpk-store-head">
        <div>
          <p className="fd-eyebrow">CALLING CARDS</p>
          <h1>Tienda</h1>
        </div>
        <div className="fd-panel mpk-wallet">
          <small className="fd-eyebrow">DISPONIBLES</small>
          <Price n={data.balance} />
          <small>Comprar no baja tu lugar en Comunidad: ahí cuentan los que has ganado.</small>
        </div>
      </header>

      <section
        className="mpk-featured"
        style={{ ["--t" as string]: MP_CARD_TIERS[star.tier].color }}
      >
        <CardArt id={f.id} className="mpk-featured-bg" />
        <div>
          <p className="fd-eyebrow">DESTACADA · {untilText(f.endsAt - Date.now())}</p>
          <h2>{star.name}</h2>
          <p>
            {star.style} · {MP_CARD_TIERS[star.tier].label} con {Math.round(MP_FEATURED_OFF * 100)}%
            de descuento esta semana.
          </p>
          {f.owned ? (
            <span className="mpk-owned">
              <Check size={15} weight="bold" /> Ya es tuya
            </span>
          ) : (
            <button type="button" className="cx-btn is-gold" onClick={() => ask(f.id, f.price)}>
              <Price n={f.price} was={f.full} />
            </button>
          )}
        </div>
        <CardArt id={f.id} className="mpk-featured-card" />
      </section>

      <div className="mpk-head">
        <h2>Ofertas de hoy</h2>
        <span className="mpk-timer">Cambian en {untilText(data.dailyEndsAt - Date.now())}</span>
      </div>
      <ul className="mpk-offers">
        {data.daily.map((o) => (
          <li key={o.id}>
            <button type="button" disabled={o.owned} onClick={() => ask(o.id, o.price)}>
              <CardArt id={o.id}>
                <CardLabel id={o.id} />
              </CardArt>
              <span className="mpk-offer-foot">
                {o.owned ? (
                  <span className="mpk-owned">
                    <Check size={15} weight="bold" /> Tuya
                  </span>
                ) : (
                  <Price n={o.price} />
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mpk-muted">
        Ganas FlightPoints estudiando y jugando ranked. Otras cards se desbloquean solas al subir tu
        total: míralas en{" "}
        <Link to={"/dashboard/multijugador/perfil" as "/dashboard"}>tu perfil</Link>.
      </p>

      {buying &&
        createPortal(
          <div
            className="mp-root mpk-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Comprar calling card"
          >
            <section className={"fd-panel mpk-buy is-" + state}>
              <CardArt id={buying.id}>
                <CardLabel id={buying.id} />
              </CardArt>
              <div>
                <p className="fd-eyebrow">
                  {state === "done" ? "DESBLOQUEADA" : "CONFIRMAR COMPRA"}
                </p>
                <h2>{cardOf(buying.id).name}</h2>
                {state === "done" ? (
                  <p>Ya la llevas puesta. Tus rivales la verán en la pantalla de VS.</p>
                ) : (
                  <dl>
                    <div>
                      <dt>Tienes</dt>
                      <dd>{fmt(data.balance)}</dd>
                    </div>
                    <div>
                      <dt>Precio</dt>
                      <dd>−{fmt(buying.price)}</dd>
                    </div>
                    <div>
                      <dt>Te quedan</dt>
                      <dd>
                        {data.balance >= buying.price
                          ? fmt(data.balance - buying.price)
                          : `Faltan ${fmt(buying.price - data.balance)}`}
                      </dd>
                    </div>
                  </dl>
                )}
                {error && <p className="mpc-error">{error}</p>}
                <footer>
                  <button
                    type="button"
                    className={"cx-btn" + (state === "done" ? " is-gold" : "")}
                    disabled={state === "busy"}
                    onClick={() => setBuying(null)}
                  >
                    {state === "done" ? "Listo" : "Cancelar"}
                  </button>
                  {state !== "done" && (
                    <button
                      type="button"
                      className="cx-btn is-gold"
                      disabled={state === "busy" || data.balance < buying.price}
                      onClick={() => void buy()}
                    >
                      {state === "busy" ? "Comprando…" : "Comprar"}
                    </button>
                  )}
                </footer>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  );
}
