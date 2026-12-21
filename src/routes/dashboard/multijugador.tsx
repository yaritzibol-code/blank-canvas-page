import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  Crown,
  Exam,
  Fire,
  Gift,
  Key,
  LockSimple,
  PuzzlePiece,
  Sword,
  UsersThree,
} from "@phosphor-icons/react";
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

  const back = () => {
    setScreen({ t: "lobby" });
    void load();
  };

  return (
    <div className="mp-root mp-lobby">
      <aside className="mp-lobby-side">
        <p className="mp-eyebrow">ARENA · NUEVA YORK · JFK</p>
        <h1>Multijugador</h1>
        <p className="mp-lobby-lead">
          Duelos 1 contra 1 en tiempo real. Gana partidas, suma RR y sube de Hierro a Rubí.
        </p>

        <section className="mp-rankcard" style={{ ["--mp-tier" as string]: rank.tier.glow }}>
          <i className="mp-rankcard-beam" aria-hidden="true" />
          {placing ? (
            <>
              <div className="mp-rankcard-top">
                <Unranked size={112} />
                <div>
                  <p className="mp-eyebrow">POSICIONAMIENTO</p>
                  <h2>Sin rango</h2>
                  <p className="mp-rankcard-rr">
                    <b>{home.placement.played}</b> / {home.placement.total} partidas
                  </p>
                </div>
              </div>
              <ol className="mp-place-pips" aria-hidden="true">
                {Array.from({ length: home.placement.total }, (_, i) => (
                  <li key={i} className={i < home.placement.played ? "is-on" : ""} />
                ))}
              </ol>
              <p className="mp-place-note">
                Juega {home.placement.total} partidas ranked. Al terminar te asignamos rango según
                tu precisión y tus resultados, no solo por ganar.
              </p>
            </>
          ) : (
            <>
              <div className="mp-rankcard-top">
                <RankEmblem rank={rank} size={124} />
                <div>
                  <p className="mp-eyebrow">TU RANGO</p>
                  <h2>{rank.label}</h2>
                  <p className="mp-rankcard-rr">
                    <b>{rankFromRp(rp).rr}</b>
                    {rank.top ? " RR" : ` / ${MP_RR_PER_DIVISION} RR`}
                  </p>
                </div>
              </div>
              <span className="mp-rr-bar">
                <i style={{ width: `${rank.top ? 100 : rank.rr}%` }} />
              </span>
            </>
          )}
          <dl>
            <div>
              <dt>Partidas</dt>
              <dd>{home?.games ?? "—"}</dd>
            </div>
            <div>
              <dt>Victorias</dt>
              <dd>
                {home ? `${home.wins}` : "—"}
                {home && home.games > 0 && <small>{winRate(home.wins, home.games)}%</small>}
              </dd>
            </div>
            <div>
              <dt>Racha</dt>
              <dd>
                {home && home.streak > 1 && <Fire size={15} weight="fill" />}
                {home ? Math.max(0, home.streak) : "—"}
              </dd>
            </div>
            <div>
              <dt>Puesto</dt>
              <dd>{home?.position && !placing ? `#${home.position}` : "—"}</dd>
            </div>
          </dl>
          {home && (
            <p className="mp-rankcard-id">
              <MpAvatar who={home.me} size={26} />
              <span>
                Apareces como{" "}
                <strong>
                  <PlayerName who={home.me} />
                </strong>
                . <Link to="/dashboard/comunidad">Cambiar</Link>
              </span>
            </p>
          )}
        </section>

        {home && (
          <section className="mp-daily" data-state={home.daily.available ? "ready" : "done"}>
            <span className="mp-daily-icon">
              <Gift size={26} weight="duotone" />
            </span>
            <div>
              <p className="mp-eyebrow">PRIMERA VICTORIA DEL DÍA</p>
              <strong>
                {home.daily.available ? `+${home.daily.bonus} RR extra` : "Bono de hoy cobrado"}
              </strong>
              <small>
                {home.daily.available
                  ? home.daily.days > 0
                    ? `Llevas ${home.daily.days} ${home.daily.days === 1 ? "día" : "días"} seguidos. Gana hoy una ranked y no pierdas la racha.`
                    : "Gana una ranked hoy. Si juegas días seguidos, el bono sube hasta +20 RR."
                  : `Vuelve en ${untilText(home.daily.resetAt - Date.now())}: mañana vale +${dailyBonus(home.daily.days + 1)} RR.`}
              </small>
              <ol className="mp-daily-days" aria-label={`Racha de ${home.daily.days} días`}>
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
          </section>
        )}

        {home && (
          <p className="mp-season">
            <CalendarCheck size={16} weight="duotone" />
            <span>
              <strong>Temporada {home.season.label}</strong> · {daysLeft(home.season.endsAt)}. Al
              cerrar, tu RR baja 35% y arrancas de nuevo.
              {home.last && (
                <>
                  {" "}
                  La pasada cerraste con pico en <b>{rankFromRp(home.last.rp).label}</b>.
                </>
              )}
            </span>
          </p>
        )}

        <ol className="mp-tiers" aria-label="Rangos">
          {MP_TIERS.map((t, i) => (
            <li
              key={t.id}
              className={i === rank.tierIndex ? "is-current" : i < rank.tierIndex ? "is-past" : ""}
              style={{ ["--mp-tier" as string]: t.glow, ["--i" as string]: i }}
            >
              <RankEmblem
                rp={i * 300 + (i === 5 ? 0 : 200)}
                size={46}
                animated={i === rank.tierIndex}
              />
              <span>{t.label}</span>
            </li>
          ))}
        </ol>
      </aside>

      <div className="mp-lobby-main">
        {pending && screen.t === "lobby" && (
          <div className="mp-resume">
            <div>
              <p className="mp-eyebrow">PARTIDA EN CURSO</p>
              <strong>Tienes un duelo abierto</strong>
              <small>Vuelve a él o ciérralo para poder buscar otro rival.</small>
            </div>
            <button
              type="button"
              className="mp-cta is-small"
              onClick={() => setScreen({ t: "match", id: pending })}
            >
              <span>
                <strong>Volver a la partida</strong>
              </span>
              <ArrowRight size={18} weight="bold" />
            </button>
            <button
              type="button"
              className="mp-ghost"
              disabled={busy}
              onClick={() => void dropMatch()}
            >
              Abandonarla
            </button>
          </div>
        )}
        {failed && (
          <p className="mp-banner is-bad">
            No pudimos cargar tu perfil de multijugador.{" "}
            <button type="button" onClick={() => void load()}>
              Reintentar
            </button>
          </p>
        )}

        <section className="mp-panel mp-setup">
          <p className="mp-eyebrow">ELIGE TU DUELO</p>
          <div className="mp-modes" role="tablist" aria-label="Modo de juego">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "quiz"}
              className="mp-mode"
              onClick={() => {
                setMode("quiz");
                play("ui_select");
              }}
            >
              <Exam size={30} weight="duotone" />
              <strong>Cuestionarios</strong>
              <small>Mismas preguntas, 30 s cada una y powerups por racha.</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "aon"}
              className="mp-mode"
              onClick={() => {
                setMode("aon");
                play("ui_select");
              }}
            >
              <PuzzlePiece size={30} weight="duotone" />
              <strong>AON</strong>
              <small>Un ejercicio al azar, igual para los dos. Gana la mejor puntuación.</small>
            </button>
          </div>

          {mode === "quiz" ? (
            <div className="mp-config">
              <div>
                <p className="mp-eyebrow">BANCO</p>
                <div className="mp-chips">
                  {MP_BANKS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={bank === b.id}
                      onClick={() => {
                        setBank(b.id);
                        setTopic(null);
                        play("ui_click");
                      }}
                    >
                      <strong>{b.label}</strong>
                      <small>{b.detail}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mp-eyebrow">PREGUNTAS</p>
                <div className="mp-chips is-sizes">
                  {MP_SIZES.filter(
                    (s) => s.id !== "full" || (bankDef.full > 0 && !activeTopic),
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={topicSize === s.id}
                      onClick={() => {
                        setSize(s.id);
                        play("ui_click");
                      }}
                    >
                      <strong>{s.id === "full" ? bankDef.full : s.label}</strong>
                      <small>{s.detail}</small>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {mode === "quiz" ? (
            <div className="mp-topics">
              <p className="mp-eyebrow">CUESTIONARIO</p>
              <div className="mp-chips is-topics">
                <button
                  type="button"
                  aria-pressed={activeTopic === null}
                  onClick={() => {
                    setTopic(null);
                    play("ui_click");
                  }}
                >
                  <strong>Todo {bankDef.label}</strong>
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
                    <strong>{t.label}</strong>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="mp-config-note">
              El ejercicio se sortea al emparejar y el nivel se ajusta a tu rango. Los dos juegan la
              misma semilla.
            </p>
          )}

          <div className="mp-actions">
            <button
              type="button"
              className="mp-cta is-big"
              onClick={search}
              disabled={!home || !!pending}
            >
              <i className="mp-cta-ring" aria-hidden="true" />
              <Sword size={30} weight="duotone" />
              <span>
                <strong>Buscar rival</strong>
                <small>
                  {rankedQueue(queue) ? "RANKED" : "AMISTOSO · SIN RR"} · {def?.title} ·{" "}
                  {def?.kind === "quiz" ? `${def.total} preguntas` : "ejercicio al azar"}
                </small>
              </span>
              {locked ? (
                <LockSimple size={22} weight="fill" />
              ) : (
                <ArrowRight size={24} weight="bold" />
              )}
            </button>

            <div className="mp-friend">
              <p className="mp-eyebrow">
                <UsersThree size={14} weight="duotone" /> CON AMIGOS · AMISTOSO
              </p>
              <div className="mp-friend-row">
                <button
                  type="button"
                  className="mp-ghost"
                  onClick={() => void createRoom()}
                  disabled={busy || !home || !!pending}
                >
                  Duelo 1 vs 1
                </button>
                <button
                  type="button"
                  className="mp-ghost is-royale"
                  onClick={() => void createRoyale()}
                  disabled={busy || !home || !!pending || mode !== "quiz"}
                  title={
                    mode === "quiz"
                      ? "Sala de 2 a 5 pilotos: 3 vidas, último en pie gana"
                      : "El Battle Royale se juega con cuestionarios"
                  }
                >
                  <Crown size={15} weight="fill" />
                  Battle Royale · 2 a 5
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void joinRoom();
                  }}
                >
                  <Key size={16} weight="duotone" />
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
              </div>
            </div>
          </div>
          {notice && <p className="mp-banner is-bad">{notice}</p>}
          {home && home.dailyLimit !== null && (
            <p className="mp-banner">
              Plan Básica: {Math.min(home.duelsToday, home.dailyLimit)} de {home.dailyLimit} duelos
              de hoy.{" "}
              <button type="button" onClick={() => setUpgrade(true)}>
                Duelos sin límite con Pro
              </button>
            </p>
          )}
        </section>

        <section className="mp-panel mp-powers">
          <p className="mp-eyebrow">
            RACHAS · MIENTRAS NO FALLES, SUBES. SI FALLAS, VUELVES A CERO
          </p>
          <ul>
            {MP_POWER_LADDER.map((id, i) => {
              const p = MP_POWERS[id];
              const Glyph = POWER_ICON[id];
              return (
                <li
                  key={id}
                  className={p.big ? "is-big" : undefined}
                  style={{ ["--mp-power" as string]: p.color, ["--i" as string]: i }}
                >
                  <span>
                    <Glyph size={26} weight="duotone" />
                  </span>
                  <strong>{p.label}</strong>
                  <em>Racha de {p.streak}</em>
                  <small>{p.detail}</small>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="mp-lobby-split">
          <section className="mp-panel mp-history">
            <p className="mp-eyebrow">ÚLTIMAS PARTIDAS</p>
            {home && home.history.length === 0 && (
              <p className="mp-empty">
                Aún no tienes partidas. La primera define tu punto de partida.
              </p>
            )}
            <ul>
              {(home?.history ?? []).map((h) => (
                <li key={h.id} data-outcome={h.outcome}>
                  <b>{h.outcome === "win" ? "V" : h.outcome === "loss" ? "D" : "E"}</b>
                  <span>
                    <strong>{queueDef(h.queue)?.title ?? h.queue}</strong>
                    <small>
                      vs {h.opp} · {ago(h.at)}
                    </small>
                  </span>
                  <em>
                    {h.mine}–{h.theirs}
                  </em>
                  <i className={h.dRr < 0 ? "is-down" : ""}>
                    {h.ranked ? `${h.dRr > 0 ? "+" : ""}${h.dRr} RR` : "Amistoso"}
                  </i>
                </li>
              ))}
            </ul>
          </section>
          <MpLeaderboard compact />
        </div>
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
