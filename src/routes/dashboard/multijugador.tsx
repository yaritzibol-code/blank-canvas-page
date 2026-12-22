import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle } from "@phosphor-icons/react";
import { LaunchButton } from "@/components/flightdeck/FlightDeck";
import { MpArena, Matchmaking } from "@/components/mp/MpArena";
import { MpLeaderboard } from "@/components/mp/MpLeaderboard";
import { RankEmblem } from "@/components/mp/RankEmblem";
import {
  MpAvatar,
  POWER_ICON,
  PlayerName,
  Unranked,
  play,
  useCountUp,
} from "@/components/mp/pieces";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { setCommunityPrefs } from "@/lib/fp/fp.functions";
import {
  mpAbandon,
  mpHome,
  mpLobbyCreate,
  mpLobbyJoin,
  mpRoyaleCreate,
  mpScore,
} from "@/lib/mp/mp.functions";
import {
  MP_AON_QUEUE,
  MP_BANKS,
  MP_BASICA_DUELS_PER_DAY,
  MP_DAILY_CAP,
  dailyBonus,
  rankedQueue,
  MP_POWER_LADDER,
  MP_POWERS,
  MP_RR_PER_DIVISION,
  MP_SIZES,
  MP_TIERS,
  MP_TOPICS,
  queueDef,
  mpStake,
  quizQueueKey,
  royaleKey,
  rankFromRp,
  winRate,
  type MpBank,
  type MpHome,
  type MpSize,
} from "@/lib/mp/shared";
import { useSessionUser } from "@/lib/store";
import "@/components/mp/mp.css";
import "@/components/mp/mp-lobby.css";

export const Route = createFileRoute("/dashboard/multijugador")({
  component: MultijugadorPage,
  head: () => ({
    meta: [
      { title: "Multijugador FlightPath: duelos ranked 1 contra 1" },
      {
        name: "description",
        content:
          "Reta a otros pilotos en cuestionarios CIAAC, Línea Aérea, Inglés y ejercicios AON. Sube de Hierro a Rubí ganando RR en partidas ranked.",
      },
    ],
  }),
});

const MODES = [
  {
    id: "quiz",
    tag: "CONOCIMIENTOS",
    title: "Cuestionarios",
    photo: "foto-cuestionario-tablet.webp",
    text: "Las mismas preguntas para los dos, 30 segundos cada una.",
    features: ["Powerups por racha de aciertos", "CIAAC, Línea Aérea e Inglés"],
  },
  {
    id: "aon",
    tag: "APTITUDES",
    title: "AON",
    photo: "foto-aptitudes.webp",
    text: "Un ejercicio al azar, idéntico para los dos.",
    features: ["Gana la mejor puntuación", "Nivel ajustado a tu rango"],
  },
] as const;

type Screen = { t: "lobby" } | { t: "search"; queue: string } | { t: "match"; id: string };

function ago(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

function untilText(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min`;
}

function daysLeft(endsAt: number): string {
  const d = Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));
  return d <= 1 ? "termina hoy" : `termina en ${d} días`;
}

function MultijugadorPage() {
  const user = useSessionUser();
  const [home, setHome] = useState<MpHome | null>(null);
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ t: "lobby" });
  const [mode, setMode] = useState<"quiz" | "aon">("quiz");
  const [bank, setBank] = useState<MpBank>("ciaac");
  const [size, setSize] = useState<MpSize>("30");
  const [topic, setTopic] = useState<string | null>(null);
  const auto = useRef(true);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState<"nombre" | "folio" | null>(null);
  const [skipped, setSkipped] = useState(false);

  const load = useCallback(async () => {
    try {
      let h = await mpHome();
      if (h.activeMatch) {
        try {
          const raw = window.localStorage.getItem(`fp.mp.score.${h.activeMatch}`);
          const p = raw ? (JSON.parse(raw) as { score?: number; sec?: number }) : null;
          if (p && typeof p.score === "number" && typeof p.sec === "number") {
            await mpScore({ data: { matchId: h.activeMatch, score: p.score, sec: p.sec } });
            h = await mpHome();
          }
        } catch {
          setFailed(false);
        }
      }
      setHome(h);
      setFailed(false);
      if (h.activeMatch && auto.current)
        setScreen((s) => (s.t === "lobby" ? { t: "match", id: h.activeMatch! } : s));
      auto.current = false;
    } catch {
      setFailed(true);
    }
  }, []);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (userId) void load();
  }, [userId, load]);

  const bankDef = MP_BANKS.find((b) => b.id === bank)!;
  const effectiveSize: MpSize = size === "full" && bankDef.full <= 0 ? "100" : size;
  const topics = MP_TOPICS[bank];
  const activeTopic = topic && topics.some((t) => t.id === topic) ? topic : null;
  const topicSize: MpSize = activeTopic && effectiveSize === "full" ? "100" : effectiveSize;
  const queue = mode === "aon" ? MP_AON_QUEUE : quizQueueKey(bank, topicSize, activeTopic);
  const def = queueDef(queue);
  const sizes = MP_SIZES.filter((s) => s.id !== "full" || (bankDef.full > 0 && !activeTopic));
  const sizeDef = sizes.find((s) => s.id === topicSize);
  const rp = useCountUp(home?.rp ?? 0, 900);

  if (!user) return null;

  const rank = rankFromRp(home?.rp ?? 0);
  const placing = !!home && home.placement.played < home.placement.total;
  const pending = home?.activeMatch ?? null;
  const dropMatch = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await mpAbandon();
    } catch {
      setNotice("No pudimos cerrar la partida. Intenta de nuevo.");
    } finally {
      setBusy(false);
      void load();
    }
  };
  const locked = !!home && home.dailyLimit !== null && home.duelsToday >= home.dailyLimit;

  const search = () => {
    if (locked) {
      setUpgrade(true);
      return;
    }
    play("ui_confirm");
    setNotice(null);
    setScreen({ t: "search", queue });
  };

  const createRoom = async () => {
    if (busy) return;
    if (locked) {
      setUpgrade(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const r = await mpLobbyCreate({ data: { queue } });
      if ("locked" in r) setUpgrade(true);
      else setScreen({ t: "match", id: r.matchId });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo crear la sala");
    } finally {
      setBusy(false);
    }
  };

  const createRoyale = async () => {
    if (busy || mode !== "quiz") return;
    if (locked) {
      setUpgrade(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const r = await mpRoyaleCreate({ data: { queue: royaleKey(bank, topicSize, activeTopic) } });
      if ("locked" in r) setUpgrade(true);
      else setScreen({ t: "match", id: r.matchId });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo crear la sala");
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async () => {
    if (busy || code.trim().length < 6) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await mpLobbyJoin({ data: { code } });
      if ("locked" in r) setUpgrade(true);
      else {
        setCode("");
        setScreen({ t: "match", id: r.matchId });
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo entrar a la sala");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (privacidad: "nombre" | "folio") => {
    if (saving) return;
    setSaving(privacidad);
    play("ui_confirm");
    try {
      await setCommunityPrefs({ data: { privacidad } });
      await load();
      setPicking(false);
    } catch {
      setNotice("No pudimos guardar cómo apareces. Intenta de nuevo desde «Cambiar».");
      setPicking(false);
      setSkipped(true);
    } finally {
      setSaving(null);
    }
  };
  const askIdentity = !!home && !pending && (picking || (!home.identity.chosen && !skipped));

  const back = () => {
    setScreen({ t: "lobby" });
    void load();
  };

  const tierIndex = placing ? -1 : rank.tierIndex;

  return (
    <div className="mp-root mp-lobby">
      {pending && screen.t === "lobby" && (
        <div className="mpl-resume fd-panel">
          <div>
            <p className="fd-eyebrow">PARTIDA EN CURSO</p>
            <strong>Tienes un duelo abierto</strong>
            <small>Vuelve a él o ciérralo para poder buscar otro rival.</small>
          </div>
          <button type="button" className="cx-btn" disabled={busy} onClick={() => void dropMatch()}>
            Abandonarla
          </button>
          <button
            type="button"
            className="cx-btn is-gold"
            onClick={() => setScreen({ t: "match", id: pending })}
          >
            Volver a la partida
          </button>
        </div>
      )}
      {failed && (
        <p className="mpl-alert is-bad">
          No pudimos cargar tu perfil de multijugador.{" "}
          <button type="button" onClick={() => void load()}>
            Reintentar
          </button>
        </p>
      )}

      <div className="fd-bank-layout mpl-layout">
        <section className="fd-bank-intro">
          <p className="fd-eyebrow">DUELOS EN VIVO · 1 CONTRA 1</p>
          <h1>Multijugador</h1>
          <p>
            Mide lo que sabes contra otro piloto en tiempo real. Gana partidas, suma RR y sube de
            Hierro a Rubí.
          </p>
          <div className="fd-bank-score">
            <div
              className="fd-score-ring"
              style={
                {
                  "--score": `${placing ? (home.placement.played / home.placement.total) * 100 : rank.top ? 100 : rank.rr}%`,
                } as React.CSSProperties
              }
            >
              {placing ? <Unranked size={64} /> : <RankEmblem rank={rank} size={88} />}
            </div>
            <div>
              <small className="fd-eyebrow">{placing ? "POSICIONAMIENTO" : "TU RANGO"}</small>
              <h2>{placing ? "Sin rango" : rank.label}</h2>
              <p className="mpl-rr">
                {placing
                  ? `${home.placement.played} de ${home.placement.total} partidas`
                  : `${rankFromRp(rp).rr}${rank.top ? " RR" : ` / ${MP_RR_PER_DIVISION} RR`}`}
              </p>
            </div>
          </div>
          <div className="fd-bank-resume">
            <div className="fd-panel mpl-id">
              <dl>
                <div>
                  <dt>Partidas</dt>
                  <dd>{home?.games ?? "—"}</dd>
                </div>
                <div>
                  <dt>Ganadas</dt>
                  <dd>{home && home.games > 0 ? `${winRate(home.wins, home.games)}%` : "—"}</dd>
                </div>
                <div>
                  <dt>Racha</dt>
                  <dd>{home ? Math.max(0, home.streak) : "—"}</dd>
                </div>
                <div>
                  <dt>Puesto</dt>
                  <dd>{home?.position && !placing ? `#${home.position}` : "—"}</dd>
                </div>
              </dl>
              {placing && (
                <p>
                  Juega {home.placement.total} partidas ranked. Tu rango se asigna según tu
                  precisión y tus resultados, no solo por ganar.
                </p>
              )}
              {home && (
                <div className="mpl-me">
                  <MpAvatar who={home.me} size={34} />
                  <span>
                    <small>Apareces como</small>
                    <strong>
                      <PlayerName who={home.me} />
                    </strong>
                  </span>
                  <button type="button" onClick={() => setPicking(true)}>
                    Cambiar
                  </button>
                </div>
              )}
            </div>
            {home && (
              <div className="fd-panel mpl-daily">
                <p className="fd-eyebrow">PRIMERA VICTORIA DEL DÍA</p>
                <strong>
                  {home.daily.available ? `+${home.daily.bonus} RR extra` : "Bono de hoy cobrado"}
                </strong>
                <p>
                  {home.daily.available
                    ? home.daily.days > 0
                      ? `Llevas ${home.daily.days} ${home.daily.days === 1 ? "día" : "días"} seguidos. Gana hoy una ranked y no pierdas la racha.`
                      : "Gana una ranked hoy. Si juegas días seguidos, el bono sube hasta +20 RR."
                    : `Vuelve en ${untilText(home.daily.resetAt - Date.now())}: mañana vale +${dailyBonus(home.daily.days + 1)} RR.`}
                </p>
                <ol aria-label={`Racha de ${home.daily.days} días`}>
                  {Array.from({ length: MP_DAILY_CAP + 1 }, (_, i) => (
                    <li
                      key={i}
                      className={
                        i < home.daily.days
                          ? "is-on"
                          : home.daily.available && i === Math.min(home.daily.days, MP_DAILY_CAP)
                            ? "is-next"
                            : ""
                      }
                    >
                      +{dailyBonus(i + 1)}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </section>

        <section className="fd-bank-center" aria-label="Elige tu duelo">
          <div className="fd-mode-cards" role="group" aria-label="Seleccionar modo">
            {MODES.map((m, index) => (
              <button
                key={m.id}
                type="button"
                className={"fd-mode-card" + (mode === m.id ? " is-selected" : "")}
                aria-pressed={mode === m.id}
                onClick={() => {
                  setMode(m.id);
                  play("ui_select");
                }}
                style={{
                  backgroundImage: `linear-gradient(180deg,rgba(2,7,15,.12),rgba(2,7,15,.96) 68%),url(/flightdeck/${m.photo})`,
                }}
              >
                <span className="fd-mode-number">
                  <kbd>{index + 1}</kbd>
                  {m.tag}
                </span>
                <span className="fd-mode-copy">
                  <small className="fd-eyebrow">DUELO</small>
                  <strong>{m.title}</strong>
                  <span>{m.text}</span>
                  <span className="fd-mode-features">
                    {m.features.map((f) => (
                      <span key={f}>
                        <CheckCircle size={14} weight="duotone" />
                        {f}
                      </span>
                    ))}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {mode === "quiz" ? (
            <div className="fd-panel mpl-config">
              <div>
                <p className="fd-eyebrow">BANCO</p>
                <div className="mpl-seg">
                  {MP_BANKS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={bank === b.id}
                      title={b.detail}
                      onClick={() => {
                        setBank(b.id);
                        setTopic(null);
                        play("ui_click");
                      }}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="fd-eyebrow">PREGUNTAS · {sizeDef?.detail}</p>
                <div className="mpl-seg">
                  {sizes.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={topicSize === s.id}
                      title={s.detail}
                      onClick={() => {
                        setSize(s.id);
                        play("ui_click");
                      }}
                    >
                      {s.id === "full" ? `Todas · ${bankDef.full}` : s.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="fd-eyebrow">CUESTIONARIO</p>
                <div className="mpl-topics">
                  <button
                    type="button"
                    aria-pressed={activeTopic === null}
                    onClick={() => {
                      setTopic(null);
                      play("ui_click");
                    }}
                  >
                    Todo {bankDef.label}
                  </button>
                  {topics.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={activeTopic === t.id}
                      onClick={() => {
                        setTopic(t.id);
                        play("ui_click");
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="fd-panel mpl-config">
              <p className="mpl-config-note">
                El ejercicio se sortea al emparejar y el nivel se ajusta a tu rango. Los dos juegan
                la misma semilla.
              </p>
            </div>
          )}
        </section>

        <aside className="fd-bank-log">
          <section className="fd-panel mpl-history">
            <p className="fd-eyebrow">BITÁCORA DE DUELOS</p>
            {(home?.history ?? []).slice(0, 4).map((h) => (
              <div className="fd-log-summary" key={h.id} data-outcome={h.outcome}>
                <div>
                  <strong>
                    {h.outcome === "win" ? "Victoria" : h.outcome === "loss" ? "Derrota" : "Empate"}{" "}
                    {h.mine}–{h.theirs}
                  </strong>
                  <small>
                    vs {h.opp} · {ago(h.at)}
                  </small>
                  <small>{queueDef(h.queue)?.title ?? h.queue}</small>
                </div>
                <span>{h.ranked ? `${h.dRr > 0 ? "+" : ""}${h.dRr}` : "—"}</span>
              </div>
            ))}
            {(!home || home.history.length === 0) && (
              <p>Aún no tienes partidas. La primera define tu punto de partida.</p>
            )}
          </section>
          <div className="mpl-launch">
            <LaunchButton
              onClick={search}
              disabled={!home || !!pending}
              subtitle={`${
                rankedQueue(queue)
                  ? mode === "quiz"
                    ? `RANKED · RR ×${mpStake(queue)}`
                    : "RANKED"
                  : "AMISTOSO · SIN RR"
              } · ${def?.kind === "quiz" ? `${def.total} PREGUNTAS` : "EJERCICIO AL AZAR"}`}
            >
              Buscar rival
            </LaunchButton>
            {notice && <p className="mpl-alert is-bad">{notice}</p>}
            {home && home.dailyLimit !== null && (
              <p className="mpl-alert">
                Plan Básica: {Math.min(home.duelsToday, home.dailyLimit)} de {home.dailyLimit}{" "}
                duelos de hoy.{" "}
                <button type="button" onClick={() => setUpgrade(true)}>
                  Duelos sin límite con Pro
                </button>
              </p>
            )}
          </div>
          <section className="fd-panel mpl-friends">
            <p className="fd-eyebrow">CON AMIGOS · AMISTOSO</p>
            <button
              type="button"
              className="cx-btn"
              onClick={() => void createRoom()}
              disabled={busy || !home || !!pending}
            >
              Duelo 1 vs 1
            </button>
            <button
              type="button"
              className="cx-btn"
              onClick={() => void createRoyale()}
              disabled={busy || !home || !!pending || mode !== "quiz"}
              title={
                mode === "quiz"
                  ? "Sala de 2 a 5 pilotos: 3 vidas, último en pie gana"
                  : "El Battle Royale se juega con cuestionarios"
              }
            >
              Battle Royale · 2 a 5
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void joinRoom();
              }}
            >
              <input
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 6),
                  )
                }
                placeholder="CÓDIGO"
                aria-label="Código de sala"
                autoComplete="off"
                spellCheck={false}
                inputMode="text"
              />
              <button type="submit" disabled={busy || code.length < 6}>
                Unirme
              </button>
            </form>
          </section>
        </aside>
      </div>

      <div className="mpl-lower">
        <section>
          <p className="fd-eyebrow">
            RANGOS{home ? ` · TEMPORADA ${home.season.label.toUpperCase()}` : ""}
          </p>
          <ol className="mpl-tiers" aria-label="Rangos">
            {MP_TIERS.map((t, i) => (
              <li
                key={t.id}
                className={i === tierIndex ? "is-current" : i < tierIndex ? "is-past" : ""}
              >
                <RankEmblem
                  rp={i * 300 + (i === 5 ? 0 : 200)}
                  size={44}
                  animated={i === tierIndex}
                />
                <span>{t.label}</span>
              </li>
            ))}
          </ol>
          {home && (
            <p className="mpl-season">
              La temporada {daysLeft(home.season.endsAt)}. Al cerrar, tu RR baja 35% y arrancas de
              nuevo.
              {home.last && ` La pasada cerraste con pico en ${rankFromRp(home.last.rp).label}.`}
            </p>
          )}
          <p className="fd-eyebrow">POWERUPS · RACHA DE ACIERTOS SEGUIDOS</p>
          <ol className="mpl-powers">
            {MP_POWER_LADDER.map((id) => {
              const p = MP_POWERS[id];
              const Glyph = POWER_ICON[id];
              return (
                <li key={id}>
                  <b>{p.streak}</b>
                  <Glyph size={20} weight="duotone" />
                  <span>
                    <strong>{p.label}</strong>
                    <small>{p.detail}</small>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
        <MpLeaderboard compact />
      </div>

      {screen.t === "search" && home && (
        <Matchmaking
          queue={screen.queue}
          me={home.me}
          onMatched={(id) => setScreen({ t: "match", id })}
          onCancel={() => {
            play("ui_back");
            back();
          }}
          onLocked={() => {
            setScreen({ t: "lobby" });
            setUpgrade(true);
            void load();
          }}
        />
      )}
      {screen.t === "match" && (
        <MpArena
          key={screen.id}
          matchId={screen.id}
          onExit={back}
          onAgain={(q, ranked) => {
            void load();
            if (ranked) setScreen({ t: "search", queue: q });
            else setScreen({ t: "lobby" });
          }}
        />
      )}
      {askIdentity && screen.t === "lobby" && home && (
        <div
          className="mp-root mpl-who"
          role="dialog"
          aria-modal="true"
          aria-label="Cómo apareces en el multijugador"
        >
          <div className="fd-panel mpl-who-box">
            <p className="fd-eyebrow">ANTES DE DESPEGAR</p>
            <h2>¿Cómo quieres aparecer ante tus rivales?</h2>
            <p>
              Tus rivales te verán así en la búsqueda, el VS y el ranking. Puedes cambiarlo cuando
              quieras.
            </p>
            <div className="mpl-who-options">
              <button
                type="button"
                className="mpl-who-option is-real"
                disabled={saving !== null}
                onClick={() => void choose("nombre")}
              >
                <MpAvatar
                  who={{
                    display: home.identity.nombre || home.identity.callsign,
                    callsign: home.identity.callsign,
                    anonimo: false,
                    avatarUrl: home.identity.avatarUrl,
                  }}
                  size={64}
                  ring
                />
                <small>RECOMENDADO</small>
                <strong>{home.identity.nombre || "Tu nombre"}</strong>
                <span>Con mi nombre y mi foto</span>
                <em>{saving === "nombre" ? "Guardando…" : "Aparecer así"}</em>
              </button>
              <button
                type="button"
                className="mpl-who-option"
                disabled={saving !== null}
                onClick={() => void choose("folio")}
              >
                <MpAvatar
                  who={{
                    display: home.identity.callsign,
                    callsign: home.identity.callsign,
                    anonimo: true,
                    avatarUrl: null,
                  }}
                  size={64}
                />
                <small>ANÓNIMO</small>
                <strong>{home.identity.callsign}</strong>
                <span>Con mi gamertag de FlightPath</span>
                <em>{saving === "folio" ? "Guardando…" : "Aparecer así"}</em>
              </button>
            </div>
            {home.identity.chosen && (
              <button
                type="button"
                className="cx-btn"
                disabled={saving !== null}
                onClick={() => setPicking(false)}
              >
                Dejarlo como está
              </button>
            )}
          </div>
        </div>
      )}
      <UpgradeModal
        open={upgrade}
        onClose={() => setUpgrade(false)}
        feature="Multijugador sin límite"
        benefit={`Tu plan Básica incluye ${MP_BASICA_DUELS_PER_DAY} duelos al día. Con Pro juegas todas las partidas ranked y amistosas que quieras.`}
        userId={user.id}
      />
    </div>
  );
}
