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
import { MotionLayer } from "@/components/mp/motion/MotionLayer";
import { auraScene, runwayScene } from "@/components/mp/motion/scenes";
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
import "@/components/mp/mp-play.css";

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
  const [picking, setPicking] = useState(false);
  const [hotGo, setHotGo] = useState(false);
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
    <div className="mp-root mp-lobby mpp-lobby">
      <header className="mpp-lhead">
        <div className="mpp-lhead-title">
          <p className="mpp-eyebrow">ARENA · NUEVA YORK · JFK</p>
          <h1>Multijugador</h1>
          <p className="mpp-lhead-lead">
            Duelos 1 contra 1 en tiempo real. Gana partidas, suma RR y sube de Hierro a Rubí.
          </p>
        </div>
        {home && (
          <p className="mpp-season">
            <CalendarCheck size={18} weight="duotone" />
            <span>
              <strong>Temporada {home.season.label}</strong>
              <em>{daysLeft(home.season.endsAt)}</em>
              <small>
                Al cerrar, tu RR baja 35% y arrancas de nuevo.
                {home.last && (
                  <>
                    {" "}
                    La pasada cerraste con pico en <b>{rankFromRp(home.last.rp).label}</b>.
                  </>
                )}
              </small>
            </span>
          </p>
        )}
      </header>

      {pending && screen.t === "lobby" && (
        <div className="mpp-resume">
          <i className="mpp-resume-pulse" aria-hidden="true" />
          <div>
            <p className="mpp-eyebrow">PARTIDA EN CURSO</p>
            <strong>Tienes un duelo abierto</strong>
            <small>Vuelve a él o ciérralo para poder buscar otro rival.</small>
          </div>
          <button
            type="button"
            className="mpp-btn is-gold"
            onClick={() => setScreen({ t: "match", id: pending })}
          >
            Volver a la partida
            <ArrowRight size={16} weight="bold" />
          </button>
          <button
            type="button"
            className="mpp-btn"
            disabled={busy}
            onClick={() => void dropMatch()}
          >
            Abandonarla
          </button>
        </div>
      )}
      {failed && (
        <p className="mpp-alert is-bad">
          No pudimos cargar tu perfil de multijugador.{" "}
          <button type="button" onClick={() => void load()}>
            Reintentar
          </button>
        </p>
      )}

      <div className="mpp-lgrid">
        <aside className="mpp-id">
          <section
            className={"mpp-rank" + (placing ? " is-placing" : "")}
            style={{ ["--mp-tier" as string]: rank.tier.glow }}
          >
            <i className="mpp-rank-beam" aria-hidden="true" />
            <i className="mpp-rank-grid" aria-hidden="true" />
            {!placing && home && (
              <MotionLayer
                scene={auraScene}
                params={{ color: rank.tier.glow, x: 92, y: 96, r: 74, level: tierIndex }}
              />
            )}
            {placing ? (
              <div className="mpp-rank-hero">
                <span className="mpp-rank-emblem">
                  <Unranked size={118} />
                </span>
                <div className="mpp-rank-copy">
                  <p className="mpp-eyebrow">POSICIONAMIENTO</p>
                  <h2>Sin rango</h2>
                  <p className="mpp-rank-rr">
                    <b>{home.placement.played}</b> / {home.placement.total} partidas
                  </p>
                </div>
                <ol className="mpp-place" aria-hidden="true">
                  {Array.from({ length: home.placement.total }, (_, i) => (
                    <li
                      key={i}
                      className={
                        i < home.placement.played
                          ? "is-on"
                          : i === home.placement.played
                            ? "is-next"
                            : ""
                      }
                      style={{ ["--i" as string]: i }}
                    />
                  ))}
                </ol>
                <p className="mpp-place-note">
                  Juega {home.placement.total} partidas ranked. Al terminar te asignamos rango según
                  tu precisión y tus resultados, no solo por ganar.
                </p>
              </div>
            ) : (
              <div className="mpp-rank-hero">
                <span className="mpp-rank-emblem">
                  <RankEmblem rank={rank} size={136} />
                </span>
                <div className="mpp-rank-copy">
                  <p className="mpp-eyebrow">TU RANGO</p>
                  <h2>{rank.label}</h2>
                  <p className="mpp-rank-rr">
                    <b>{rankFromRp(rp).rr}</b>
                    {rank.top ? " RR" : ` / ${MP_RR_PER_DIVISION} RR`}
                  </p>
                </div>
                <span className="mpp-rank-bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${(rank.top ? 100 : rank.rr) / 100})` }} />
                  {Array.from({ length: 9 }, (_, i) => (
                    <b key={i} style={{ left: `${(i + 1) * 10}%` }} />
                  ))}
                </span>
              </div>
            )}
            <dl className="mpp-rank-stats">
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
            <ol className="mpp-tiers" aria-label="Rangos">
              {MP_TIERS.map((t, i) => (
                <li
                  key={t.id}
                  className={i === tierIndex ? "is-current" : i < tierIndex ? "is-past" : ""}
                  style={{ ["--mp-tier" as string]: t.glow, ["--i" as string]: i }}
                >
                  <RankEmblem
                    rp={i * 300 + (i === 5 ? 0 : 200)}
                    size={36}
                    animated={i === tierIndex}
                  />
                  <span>{t.label}</span>
                </li>
              ))}
            </ol>
            {home && (
              <p className="mpp-rank-id">
                <MpAvatar who={home.me} size={28} />
                <span>
                  Apareces como{" "}
                  <strong>
                    <PlayerName who={home.me} />
                  </strong>
                  .{" "}
                  <button type="button" className="mpp-rank-swap" onClick={() => setPicking(true)}>
                    Cambiar
                  </button>
                </span>
              </p>
            )}
          </section>

          {home && (
            <section className="mpp-daily" data-state={home.daily.available ? "ready" : "done"}>
              <span className="mpp-daily-icon">
                <Gift size={24} weight="duotone" />
              </span>
              <div className="mpp-daily-copy">
                <p className="mpp-eyebrow">PRIMERA VICTORIA DEL DÍA</p>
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
              </div>
              <ol className="mpp-daily-days" aria-label={`Racha de ${home.daily.days} días`}>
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
            </section>
          )}
        </aside>

        <section className="mpp-play" aria-label="Elige tu duelo">
          <p className="mpp-eyebrow">ELIGE TU DUELO</p>
          <div className="mpp-modes" role="tablist" aria-label="Modo de juego">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "quiz"}
              className="mpp-mode"
              onClick={() => {
                setMode("quiz");
                play("ui_select");
              }}
            >
              <span className="mpp-mode-icon">
                <Exam size={28} weight="duotone" />
              </span>
              <span className="mpp-mode-copy">
                <strong>Cuestionarios</strong>
                <small>Mismas preguntas, 30 s cada una y powerups por racha.</small>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "aon"}
              className="mpp-mode"
              onClick={() => {
                setMode("aon");
                play("ui_select");
              }}
            >
              <span className="mpp-mode-icon">
                <PuzzlePiece size={28} weight="duotone" />
              </span>
              <span className="mpp-mode-copy">
                <strong>AON</strong>
                <small>Un ejercicio al azar, igual para los dos. Gana la mejor puntuación.</small>
              </span>
            </button>
          </div>

          {mode === "quiz" ? (
            <div className="mpp-config" key="quiz">
              <div className="mpp-field">
                <p className="mpp-label">Banco</p>
                <div className="mpp-seg">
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
              <div className="mpp-field">
                <p className="mpp-label">Preguntas</p>
                <div className="mpp-seg is-sizes">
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
              <div className="mpp-field is-wide">
                <p className="mpp-label">Cuestionario</p>
                <div className="mpp-topics">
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
            <p className="mpp-config-note" key="aon">
              <PuzzlePiece size={18} weight="duotone" />
              El ejercicio se sortea al emparejar y el nivel se ajusta a tu rango. Los dos juegan la
              misma semilla.
            </p>
          )}

          <button
            type="button"
            className={"mpp-go mp-cta is-big" + (locked ? " is-locked" : "")}
            onClick={search}
            onPointerEnter={() => setHotGo(true)}
            onPointerLeave={() => setHotGo(false)}
            disabled={!home || !!pending}
          >
            <i className="mpp-go-sheen" aria-hidden="true" />
            <MotionLayer scene={runwayScene} params={{ hot: hotGo }} />
            <span className="mpp-go-icon" aria-hidden="true">
              <Sword size={30} weight="duotone" />
            </span>
            <span className="mpp-go-copy">
              <strong>Buscar rival</strong>
              <small>
                {rankedQueue(queue)
                  ? mode === "quiz"
                    ? `RANKED · RR ×${mpStake(queue)}`
                    : "RANKED"
                  : "AMISTOSO · SIN RR"}{" "}
                · {def?.title} ·{" "}
                {def?.kind === "quiz" ? `${def.total} preguntas` : "ejercicio al azar"}
              </small>
            </span>
            <span className="mpp-go-arrow" aria-hidden="true">
              {locked ? (
                <LockSimple size={24} weight="fill" />
              ) : (
                <>
                  <ArrowRight size={26} weight="bold" />
                  <ArrowRight size={26} weight="bold" />
                </>
              )}
            </span>
          </button>

          <div className="mpp-friends mp-friend">
            <p className="mpp-label">
              <UsersThree size={14} weight="duotone" /> Con amigos · amistoso
            </p>
            <div className="mpp-friends-row">
              <button
                type="button"
                className="mpp-btn"
                onClick={() => void createRoom()}
                disabled={busy || !home || !!pending}
              >
                <Sword size={15} weight="duotone" />
                Duelo 1 vs 1
              </button>
              <button
                type="button"
                className="mpp-btn is-royale mp-ghost"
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
                className="mpp-code"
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
          {notice && <p className="mpp-alert is-bad">{notice}</p>}
          {home && home.dailyLimit !== null && (
            <p className="mpp-alert">
              Plan Básica: {Math.min(home.duelsToday, home.dailyLimit)} de {home.dailyLimit} duelos
              de hoy.{" "}
              <button type="button" onClick={() => setUpgrade(true)}>
                Duelos sin límite con Pro
              </button>
            </p>
          )}
        </section>
      </div>

      <section className="mpp-legend">
        <header>
          <p className="mpp-eyebrow">RACHAS</p>
          <h2>Mientras no falles, subes. Si fallas, vuelves a cero.</h2>
        </header>
        <ol>
          {MP_POWER_LADDER.map((id, i) => {
            const p = MP_POWERS[id];
            const Glyph = POWER_ICON[id];
            return (
              <li
                key={id}
                className={p.big ? "is-big" : undefined}
                style={{ ["--c" as string]: p.color, ["--i" as string]: i }}
              >
                <span className="mpp-legend-num">
                  <b>{p.streak}</b>
                  <small>Racha de {p.streak}</small>
                </span>
                <span className="mpp-legend-icon">
                  <Glyph size={24} weight="duotone" />
                </span>
                <strong>{p.label}</strong>
                <small>{p.detail}</small>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="mpp-lower">
        <section className="mpp-history">
          <header>
            <p className="mpp-eyebrow">ÚLTIMAS PARTIDAS</p>
          </header>
          {home && home.history.length === 0 && (
            <p className="mpp-empty">
              Aún no tienes partidas. La primera define tu punto de partida.
            </p>
          )}
          <ul>
            {(home?.history ?? []).map((h, i) => (
              <li key={h.id} data-outcome={h.outcome} style={{ ["--i" as string]: i }}>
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
                <i className={h.dRr < 0 ? "is-down" : h.ranked && h.dRr > 0 ? "is-up" : ""}>
                  {h.ranked ? `${h.dRr > 0 ? "+" : ""}${h.dRr} RR` : "Amistoso"}
                </i>
              </li>
            ))}
          </ul>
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
          className="mp-root mpp-who"
          role="dialog"
          aria-modal="true"
          aria-label="Cómo apareces en el multijugador"
        >
          <div className="mpp-who-box">
            <p className="mpp-eyebrow">ANTES DE DESPEGAR</p>
            <h2>¿Cómo quieres aparecer ante tus rivales?</h2>
            <p>
              Tus rivales te verán así en la búsqueda, el VS y el ranking. Puedes cambiarlo cuando
              quieras.
            </p>
            <div className="mpp-who-options">
              <button
                type="button"
                className="mpp-who-option is-real"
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
                className="mpp-who-option"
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
                className="mp-ghost"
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
