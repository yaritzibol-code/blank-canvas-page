import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle } from "@phosphor-icons/react";
import { LaunchButton } from "@/components/flightdeck/FlightDeck";
import { Connecting, MpArena, Matchmaking } from "@/components/mp/MpArena";
import { MpLeaderboard } from "@/components/mp/MpLeaderboard";
import { CardArt } from "@/components/mp/modules/CallingCard";
import { Career } from "@/components/mp/modules/Career";
import { PilotSheet, type PilotRef } from "@/components/mp/modules/PilotSheet";
import { Powers } from "@/components/mp/modules/Powers";
import { Profile } from "@/components/mp/modules/Profile";
import { Store } from "@/components/mp/modules/Store";
import { TargetPanel } from "@/components/mp/modules/TargetPanel";
import { OUTCOME, ago, daysLeft, signed, untilText } from "@/components/mp/modules/format";
import { RankEmblem } from "@/components/mp/RankEmblem";
import { MpAvatar, PlayerName, play, useCountUp } from "@/components/mp/pieces";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { getFlightPoints, setCommunityPrefs } from "@/lib/fp/fp.functions";
import {
  mpAbandon,
  mpHome,
  mpLobbyCreate,
  mpLobbyJoin,
  mpRoyaleCreate,
  mpScore,
} from "@/lib/mp/mp.functions";
import {
  MP_AON_EXERCISES,
  MP_BANKS,
  MP_BASICA_DUELS_PER_DAY,
  MP_DAILY_CAP,
  dailyBonus,
  rankedQueue,
  MP_QUICK_QUEUE,
  MP_RR_PER_DIVISION,
  MP_SIZES,
  MP_TOPICS,
  aonLevel,
  aonQueueKey,
  queueDef,
  mpStake,
  quizQueueKey,
  royaleKey,
  rankFromRp,
  type MpBank,
  type MpHome,
  type MpSize,
} from "@/lib/mp/shared";
import { useSessionUser } from "@/lib/store";
import "@/components/mp/mp.css";
import "@/components/mp/mp-lobby.css";
import "@/components/mp/mp-modules.css";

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
    id: "quick",
    tag: "AL AZAR",
    title: "Partida Rápida",
    photo: "foto-multijugador.webp",
    text: "Cualquier cuestionario o ejercicio AON, contra quien esté buscando.",
    features: ["Encuentra rival más rápido", "Cuenta para tu rango"],
  },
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
    text: "Elige el ejercicio. Los dos juegan exactamente el mismo.",
    features: ["Gana la mejor puntuación", "Nivel 2, y 3 desde Diamante"],
  },
] as const;

type Mode = (typeof MODES)[number]["id"];

type Screen =
  | { t: "lobby" }
  | { t: "joining"; code: string }
  | { t: "opening" }
  | { t: "search"; queue: string }
  | { t: "match"; id: string };

const MODULES = ["carrera", "ranking", "perfil", "powerups", "tienda"] as const;

function anyQueue(): string {
  const roll = (n: number) => Math.floor(Math.random() * n);
  if (roll(2) === 0) return aonQueueKey(MP_AON_EXERCISES[roll(MP_AON_EXERCISES.length)]!.id);
  return quizQueueKey(
    MP_BANKS[roll(MP_BANKS.length)]!.id,
    (["10", "20", "30"] as MpSize[])[roll(3)]!,
  );
}

function MultijugadorPage() {
  const user = useSessionUser();
  const [home, setHome] = useState<MpHome | null>(null);
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ t: "lobby" });
  const [mode, setMode] = useState<Mode>("quick");
  const [exercise, setExercise] = useState<string | null>(null);
  const [target, setTarget] = useState<PilotRef | null>(null);
  const joining = useRef(0);
  const wanted = useRef<string>(MP_QUICK_QUEUE);
  const slug = useRouterState({ select: (s) => s.location.pathname.split("/")[3] ?? "" });
  const module = MODULES.find((m) => m === slug) ?? null;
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
  const queue =
    mode === "quick"
      ? MP_QUICK_QUEUE
      : mode === "aon"
        ? aonQueueKey(exercise)
        : quizQueueKey(bank, topicSize, activeTopic);
  const points = useQuery({
    queryKey: ["flightdeck-points", userId],
    queryFn: () => getFlightPoints(),
    enabled: false,
  });
  const closeSheet = useCallback(() => setTarget(null), []);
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
    wanted.current = queue;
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
    setScreen({ t: "opening" });
    try {
      const r = await mpLobbyCreate({ data: { queue: mode === "quick" ? anyQueue() : queue } });
      if ("locked" in r) {
        setUpgrade(true);
        setScreen({ t: "lobby" });
      } else setScreen({ t: "match", id: r.matchId });
    } catch (e) {
      setScreen({ t: "lobby" });
      setNotice(e instanceof Error ? e.message : "No se pudo crear la sala");
    } finally {
      setBusy(false);
    }
  };

  const createRoyale = async () => {
    if (busy || mode === "aon") return;
    if (locked) {
      setUpgrade(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    setScreen({ t: "opening" });
    try {
      const r = await mpRoyaleCreate({
        data: {
          queue: mode === "quick" ? royaleKey(bank, "30") : royaleKey(bank, topicSize, activeTopic),
        },
      });
      if ("locked" in r) {
        setUpgrade(true);
        setScreen({ t: "lobby" });
      } else setScreen({ t: "match", id: r.matchId });
    } catch (e) {
      setScreen({ t: "lobby" });
      setNotice(e instanceof Error ? e.message : "No se pudo crear la sala");
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async () => {
    if (busy || code.trim().length < 6) return;
    if (locked) {
      setUpgrade(true);
      return;
    }
    const turn = ++joining.current;
    const since = Date.now();
    setBusy(true);
    setNotice(null);
    play("ui_confirm");
    setScreen({ t: "joining", code });
    try {
      const r = await mpLobbyJoin({ data: { code } });
      const rest = 900 - (Date.now() - since);
      if (rest > 0) await new Promise((done) => window.setTimeout(done, rest));
      if (turn !== joining.current) return;
      if ("locked" in r) {
        setUpgrade(true);
        setScreen({ t: "lobby" });
      } else {
        setCode("");
        setScreen({ t: "match", id: r.matchId });
      }
    } catch (e) {
      if (turn !== joining.current) return;
      play("ui_back");
      setScreen({ t: "lobby" });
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

  const level = aonLevel(home ? rank.tierIndex : 0);
  const openPilot = (t: PilotRef) => {
    play("ui_select");
    setTarget(t);
  };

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

      {module === "ranking" && (
        <MpLeaderboard onPilot={(id: string) => openPilot({ pilotId: id })} />
      )}
      {module === "powerups" && <Powers />}
      {module === "tienda" && <Store onEquipped={() => void load()} />}
      {module === "carrera" && home && <Career home={home} onPilot={openPilot} />}
      {module === "perfil" && home && (
        <Profile home={home} onIdentity={() => setPicking(true)} onEquipped={() => void load()} />
      )}
      {(module === "carrera" || module === "perfil") && !home && !failed && (
        <p className="mpk-muted">Cargando…</p>
      )}

      {!module && (
        <div className="fd-bank-layout mpl-layout">
          <section className="fd-bank-intro">
            <p className="fd-eyebrow">
              {home ? `TEMPORADA ${home.season.label.toUpperCase()}` : "DUELOS EN VIVO"}
            </p>
            <h1>Multijugador</h1>
            <Link className="mpk-lobbycard" to={"/dashboard/multijugador/perfil" as "/dashboard"}>
              <CardArt id={home?.me.card ?? "horizonte"}>
                <span className="mpk-sheet-id">
                  {home && <MpAvatar who={home.me} size={52} ring />}
                  <strong>{home ? <PlayerName who={home.me} /> : "Cargando…"}</strong>
                  <span className="mpk-rank">
                    {home && !placing && <RankEmblem rank={rank} size={44} />}
                    <span>
                      {placing ? "En posicionamiento" : rank.label}
                      <small>
                        {placing
                          ? `${home.placement.played} de ${home.placement.total} partidas`
                          : `${rankFromRp(rp).rr}${rank.top ? " RR" : ` / ${MP_RR_PER_DIVISION} RR`}`}
                        {home?.position && !placing ? ` · #${home.position}` : ""}
                      </small>
                    </span>
                  </span>
                </span>
              </CardArt>
            </Link>
            <div className="fd-bank-resume">
              {home && <TargetPanel home={home} onOpen={(id) => openPilot({ pilotId: id })} />}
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
            ) : mode === "aon" ? (
              <div className="fd-panel mpl-config">
                <div>
                  <p className="fd-eyebrow">EJERCICIO · NIVEL {level}</p>
                  <div className="mpk-exercises">
                    <button
                      type="button"
                      aria-pressed={exercise === null}
                      onClick={() => {
                        setExercise(null);
                        play("ui_click");
                      }}
                    >
                      <strong>Al azar</strong>
                      <small>Se sortea al encontrar rival</small>
                    </button>
                    {MP_AON_EXERCISES.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        aria-pressed={exercise === x.id}
                        onClick={() => {
                          setExercise(x.id);
                          play("ui_click");
                        }}
                      >
                        <strong>{x.label}</strong>
                        <small>{x.skill}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mpl-config-note">
                  Todos los ejercicios se juegan en nivel 2. Desde Diamante suben a nivel 3.
                </p>
              </div>
            ) : (
              <div className="fd-panel mpl-config">
                <p className="mpl-config-note">
                  Te emparejamos con cualquiera que esté buscando partida, sin importar qué haya
                  elegido. Si no hay nadie, sorteamos entre los cuestionarios de CIAAC, Línea Aérea
                  e Inglés (10, 20 o 30 preguntas) y los 10 ejercicios AON.
                </p>
              </div>
            )}
          </section>

          <aside className="fd-bank-log">
            <section className="fd-panel mpl-history">
              <p className="fd-eyebrow">BITÁCORA DE DUELOS</p>
              {(home?.history ?? []).slice(0, 3).map((h) => (
                <button
                  type="button"
                  className="fd-log-summary"
                  key={h.id}
                  data-outcome={h.outcome}
                  disabled={h.opp.endsWith("pilotos")}
                  onClick={() => openPilot({ matchId: h.id })}
                >
                  <span>
                    <strong>
                      {OUTCOME[h.outcome]} {h.mine}–{h.theirs}
                    </strong>
                    <small>
                      vs {h.opp} · {ago(h.at)}
                    </small>
                    <small>{queueDef(h.queue)?.title ?? h.queue}</small>
                  </span>
                  <span>{h.ranked ? signed(h.dRr) : "—"}</span>
                </button>
              ))}
              {(!home || home.history.length === 0) && (
                <p>Aún no tienes partidas. La primera define tu punto de partida.</p>
              )}
              {!!home?.history.length && (
                <Link className="mpk-all" to={"/dashboard/multijugador/carrera" as "/dashboard"}>
                  Ver toda mi bitácora
                </Link>
              )}
            </section>
            <div className="mpl-launch">
              <LaunchButton
                onClick={search}
                disabled={!home || !!pending}
                subtitle={
                  mode === "quick"
                    ? "RANKED · CUALQUIER MODO"
                    : mode === "aon"
                      ? `RANKED · ${exercise ? def?.title.toUpperCase() : "EJERCICIO AL AZAR"}`
                      : rankedQueue(queue)
                        ? `RANKED · RR ×${mpStake(queue)} · ${def?.total} PREGUNTAS`
                        : `AMISTOSO · SIN RR · ${def?.total} PREGUNTAS`
                }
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
                disabled={busy || !home || !!pending || mode === "aon"}
                title={
                  mode !== "aon"
                    ? "Sala de 2 a 5 pilotos: 3 vidas, último en pie gana"
                    : "El Battle Royale se juega con cuestionarios"
                }
              >
                Battle Royale · 2 a 5
              </button>
              <small className="mpk-muted">
                {mode === "quick"
                  ? `El duelo se sortea; el Battle Royale usa ${bankDef.label}, 30 preguntas.`
                  : mode === "aon"
                    ? "El Battle Royale se juega con Cuestionarios."
                    : `Se juega ${def?.title}, ${def?.total} preguntas.`}
              </small>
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
      )}

      {screen.t === "joining" && (
        <Connecting
          code={screen.code}
          onCancel={() => {
            joining.current++;
            play("ui_back");
            setScreen({ t: "lobby" });
          }}
        />
      )}
      {screen.t === "opening" && <Connecting />}
      {target && home && screen.t === "lobby" && (
        <PilotSheet
          target={target}
          home={home}
          fp={points.data?.total ?? 0}
          onClose={closeSheet}
          onPinned={() => void load()}
        />
      )}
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
            if (ranked)
              setScreen({
                t: "search",
                queue: wanted.current === MP_QUICK_QUEUE ? MP_QUICK_QUEUE : q,
              });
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
