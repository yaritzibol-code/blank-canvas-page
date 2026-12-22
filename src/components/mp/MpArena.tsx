import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react";
import { gameAudio } from "@/lib/game-audio";
import { mpAbandon, mpLeave, mpLobbyCancel, mpQueue } from "@/lib/mp/mp.functions";
import { queueDef, rankFromRp, rankedQueue, type MpIdentity } from "@/lib/mp/shared";
import { AonDuel } from "./AonDuel";
import { MpResult } from "./MpResult";
import { QuizDuel } from "./QuizDuel";
import { MotionLayer } from "./motion/MotionLayer";
import { searchScene } from "./motion/scenes";
import { RankEmblem } from "./RankEmblem";
import { RoyaleGame, RoyalePodium, RoyaleRoom } from "./Royale";
import { VsScreen } from "./VsScreen";
import { CodeTiles, Loader, Portrait, RankPlate } from "./flow-pieces";
import { useNarrow } from "./flow-utils";
import { PlayerName, clockText, play, useTicker } from "./pieces";
import { useMatch } from "./use-match";
import "./mp.css";
import "./mp-flow.css";

const TIPS = [
  "Racha de 3 correctas: ganas Niebla para nublarle la pantalla al rival.",
  "Tu RR sube más cuando vences a alguien con mejor nivel que tú.",
  "Responde con A, B, C, D. Lanza powerups con Q, W y E.",
  "El Escudo bloquea el siguiente powerup que te envíen.",
  "Racha de 10: Falla de motor. El rival tiene 5 segundos o pierde la pregunta.",
  "Si empatan en aciertos, gana quien respondió más rápido.",
];

export function Stage({ children, label }: { children: ReactNode; label: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  if (!ready) return null;
  return createPortal(
    <div className="mp-root mp-stage" role="dialog" aria-modal="true" aria-label={label}>
      <i className="mp-stage-grid" aria-hidden="true" />
      {children}
    </div>,
    document.body,
  );
}

const CALL_A = ["Cirro", "Nimbo", "Estrato", "Ráfaga", "Cúmulo", "Alisio", "Céfiro", "Brisa"];
const CALL_B = ["Halcón", "Cóndor", "Lince", "Vega", "Águila", "Albatros", "Gavilán", "Colibrí"];
const STEPS = ["Tu nivel", "Rango ampliado", "Todas las frecuencias"];

export function Matchmaking({
  queue,
  me,
  onMatched,
  onCancel,
  onLocked,
}: {
  queue: string;
  me: MpIdentity;
  onMatched: (matchId: string) => void;
  onCancel: () => void;
  onLocked: () => void;
}) {
  const def = queueDef(queue);
  const narrow = useNarrow();
  const started = useRef(Date.now());
  const now = useTicker(true, 110);
  const elapsed = now - started.current;
  const matched = useRef(false);
  const found = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const handlers = useRef({ onMatched, onLocked });
  handlers.current = { onMatched, onLocked };

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let fails = 0;
    gameAudio.music("mp_search");
    const tick = async () => {
      if (!alive) return;
      try {
        const r = await mpQueue({ data: { queue } });
        fails = 0;
        if (!alive) return;
        if (r.state === "matched" && r.matchId) {
          matched.current = true;
          found.current = true;
          play("mp_found");
          handlers.current.onMatched(r.matchId);
          return;
        }
        if (r.state === "locked") {
          matched.current = true;
          handlers.current.onLocked();
          return;
        }
      } catch (e) {
        fails += 1;
        if (fails >= 4 && alive) setError(e instanceof Error ? e.message : "Sin conexión");
      }
      timer = window.setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
      if (!found.current) gameAudio.music(null);
      if (!matched.current) void mpLeave().catch(() => undefined);
    };
  }, [queue]);

  const step = elapsed < 12000 ? 0 : elapsed < 30000 ? 1 : 2;
  const phase = [
    "Buscando un rival de tu nivel",
    "Ampliando el rango de búsqueda",
    "Buscando en todas las frecuencias",
  ][step]!;
  const tip = TIPS[Math.floor(elapsed / 5000) % TIPS.length]!;
  const spin = Math.floor(now / 110);
  const ghost = `${CALL_A[spin % CALL_A.length]} ${CALL_B[(spin * 3 + 1) % CALL_B.length]}`;
  const ghostNum = `#${String((spin * 7919) % 10000).padStart(4, "0")}`;
  const ghostRank = rankFromRp((Math.floor(now / 420) % 6) * 300 + 120);
  const stepStart = [0, 12000, 30000][step]!;
  const stepLen = [12000, 18000, 0][step]!;
  const stepFill = stepLen ? Math.min(1, (elapsed - stepStart) / stepLen) : 1;

  return (
    <Stage label="Buscando rival">
      <section className="mpf-search">
        <MotionLayer scene={searchScene} params={{ step }} className="is-back is-search" />
        <header className="mpf-search-top">
          <div className="mpf-search-mode">
            <span className="mpf-chip">{rankedQueue(queue) ? "Ranked" : "Amistoso"}</span>
            <strong>{def?.title}</strong>
            <small>{def?.detail}</small>
          </div>
          <div className="mpf-search-clock">
            <small>En cola</small>
            <b>{clockText(elapsed)}</b>
          </div>
        </header>

        <div className="mpf-lineup">
          <div className="mpf-card is-me">
            <i className="mpf-card-edge" aria-hidden="true" />
            <Portrait who={me} size={narrow ? 64 : 112} tone="gold" />
            <p className="mpf-label">Tú</p>
            <strong className="mpf-card-name">
              <PlayerName who={me} />
            </strong>
            <RankPlate who={me} size={narrow ? 30 : 40} />
          </div>
          <div className="mpf-core" aria-hidden="true">
            <i className="mpf-core-beam" />
            <i className="mpf-core-ping" />
            <i className="mpf-core-ping is-late" />
            <span>VS</span>
          </div>
          <div className="mpf-card is-opp is-scan" aria-hidden="true">
            <i className="mpf-card-edge" />
            <i className="mpf-card-scan" />
            <span
              className="mpf-ghost-face"
              style={{ width: (narrow ? 64 : 112) + 6, height: (narrow ? 64 : 112) + 6 }}
            >
              <b>?</b>
            </span>
            <p className="mpf-label">Rival</p>
            <strong className="mpf-card-name is-scramble">
              {ghost}
              <em className="mp-callsign-num">{ghostNum}</em>
            </strong>
            <div
              className="mpf-plate is-ghost"
              style={{ ["--mp-tier" as string]: ghostRank.tier.glow }}
            >
              <RankEmblem rank={ghostRank} size={narrow ? 30 : 40} animated={false} />
              <span>
                <strong>{ghostRank.tier.label}</strong>
                <small>Buscando</small>
              </span>
            </div>
          </div>
        </div>

        <div className="mpf-search-status" aria-live="polite">
          <h1>
            {phase}
            <span className="mpf-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </h1>
          <ol className="mpf-steps" aria-hidden="true">
            {STEPS.map((label, i) => (
              <li key={label} className={i < step ? "is-done" : i === step ? "is-on" : ""}>
                <span>
                  <i style={{ transform: `scaleX(${i < step ? 1 : i === step ? stepFill : 0})` }} />
                </span>
                {label}
              </li>
            ))}
          </ol>
          <p className={"mpf-tip" + (error ? " is-bad" : "")} key={error ?? tip}>
            <span>{error ? "Sin señal" : "Consejo"}</span>
            {error ?? tip}
          </p>
        </div>
        <button type="button" className="mp-ghost mpf-ghost" onClick={onCancel}>
          <X size={16} weight="bold" />
          Cancelar búsqueda
        </button>
      </section>
    </Stage>
  );
}

export function MpArena({
  matchId,
  onExit,
  onAgain,
}: {
  matchId: string;
  onExit: () => void;
  onAgain: (queue: string, ranked: boolean) => void;
}) {
  const api = useMatch(matchId);
  const { info, sync } = api;
  useTicker(true, 200);
  const [copied, setCopied] = useState(false);
  const [quit, setQuit] = useState<"ask" | "leaving" | null>(null);
  const askQuit = useCallback(() => setQuit("ask"), []);
  const now = api.serverNow();
  const royale = info?.mode === "royale";
  const seat = sync?.royale?.seats.find((s) => s.me) ?? null;
  const grounded = royale && !!seat && !seat.alive;
  const delivered = sync?.duel?.me.done === true || sync?.score?.me.done === true;
  const phase =
    !info || !sync
      ? "loading"
      : sync.result
        ? "result"
        : sync.status === "cancelled"
          ? "cancelled"
          : sync.status === "lobby"
            ? "lobby"
            : royale
              ? info.status === "lobby" || !sync.royale || sync.status === "finished"
                ? "loading"
                : "play"
              : !info.opp || (sync.status === "active" && info.status === "lobby")
                ? "loading"
                : now < sync.startsAt
                  ? "vs"
                  : sync.status === "finished"
                    ? "loading"
                    : "play";

  const live = phase === "play" && (!royale || now >= (sync?.startsAt ?? 0));

  useEffect(() => {
    gameAudio.music(live ? "exam" : null);
  }, [live]);

  const leave = async () => {
    if (quit === "leaving") return;
    if (delivered || phase === "result" || phase === "cancelled") {
      onExit();
      return;
    }
    setQuit("leaving");
    await Promise.race([
      mpAbandon().catch(() => null),
      new Promise((r) => window.setTimeout(r, 7000)),
    ]);
    onExit();
  };
  useEffect(() => () => gameAudio.music(null), []);

  let body: ReactNode;
  if (api.error && phase !== "result") {
    body = (
      <section className="mpf-notice is-bad">
        <i className="mpf-notice-bar" aria-hidden="true" />
        <p className="mpf-label">Sin señal</p>
        <h1>Perdimos contacto con la partida</h1>
        <p>{api.error}</p>
        <div className="mpf-notice-actions">
          <button type="button" className="mp-ghost mpf-ghost" onClick={onExit}>
            Volver al lobby
          </button>
          <button type="button" className="mp-ghost mpf-ghost is-danger" onClick={askQuit}>
            Abandonar la partida
          </button>
        </div>
      </section>
    );
  } else if (phase === "loading") {
    body = (
      <section className="mpf-notice">
        <Loader />
        <p className="mpf-label">Arena</p>
        <h1>Preparando la partida…</h1>
      </section>
    );
  } else if (phase === "cancelled") {
    body = (
      <section className="mpf-notice is-bad">
        <i className="mpf-notice-bar" aria-hidden="true" />
        <p className="mpf-label">Partida cancelada</p>
        <h1>{royale ? "La sala se cerró" : "Esta partida ya no está disponible"}</h1>
        {royale && <p>El anfitrión cerró la sala o la partida empezó sin ti.</p>}
        <div className="mpf-notice-actions">
          <button type="button" className="mp-ghost mpf-ghost" onClick={onExit}>
            Volver al lobby
          </button>
        </div>
      </section>
    );
  } else if (phase === "lobby" && royale) {
    body = sync!.royale ? (
      <RoyaleRoom info={info!} view={sync!.royale} api={api} matchId={matchId} onExit={onExit} />
    ) : (
      <section className="mpf-notice">
        <Loader />
        <p className="mpf-label">Battle Royale</p>
        <h1>Abriendo la sala…</h1>
      </section>
    );
  } else if (phase === "result" && sync!.result!.royale) {
    body = <RoyalePodium info={info!} result={sync!.result!} onExit={onExit} />;
  } else if (phase === "play" && royale) {
    body = <RoyaleGame info={info!} sync={sync!} api={api} onQuit={askQuit} />;
  } else if (phase === "lobby") {
    const def = queueDef(info!.queue);
    const code = info!.code ?? "";
    body = (
      <section className="mpf-room">
        <i className="mpf-hatch" aria-hidden="true" />
        <header className="mpf-room-head">
          <p className="mpf-label">
            <span className="mpf-chip">Amistoso</span>Sala privada · Duelo 1 vs 1
          </p>
          <h1>Comparte este código</h1>
          <p>
            {def?.title} · {def?.detail}. La partida arranca en cuanto tu rival lo escriba en
            «Unirme con código».
          </p>
        </header>
        <CodeTiles
          code={code}
          copied={copied}
          onCopy={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              play("ui_confirm");
              window.setTimeout(() => setCopied(false), 1800);
            });
          }}
        />
        <div className="mpf-room-pair">
          <div className="mpf-slot is-me">
            <Portrait who={info!.me} size={56} tone="gold" />
            <span>
              <small>Tú</small>
              <strong>
                <PlayerName who={info!.me} />
              </strong>
            </span>
          </div>
          <span className="mpf-room-link" aria-hidden="true">
            <i />
          </span>
          <div className="mpf-slot is-empty">
            <span className="mpf-ghost-face" style={{ width: 62, height: 62 }}>
              <b>?</b>
            </span>
            <span>
              <small>Rival</small>
              <strong>
                Esperando
                <span className="mpf-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </strong>
            </span>
          </div>
        </div>
        <button
          type="button"
          className="mp-ghost mpf-ghost"
          onClick={() => {
            void mpLobbyCancel({ data: { matchId } }).catch(() => undefined);
            onExit();
          }}
        >
          <X size={16} weight="bold" />
          Cerrar sala
        </button>
      </section>
    );
  } else if (phase === "vs") {
    body = <VsScreen info={info!} serverNow={api.serverNow} />;
  } else if (phase === "result") {
    body = (
      <MpResult
        info={info!}
        result={sync!.result!}
        onExit={onExit}
        onAgain={() => onAgain(info!.queue, info!.ranked)}
      />
    );
  } else if (info!.kind === "quiz" && sync!.duel) {
    body = <QuizDuel info={info!} sync={sync!} api={api} onQuit={askQuit} />;
  } else if (info!.kind === "score" && sync!.score) {
    body = <AonDuel info={info!} sync={sync!} api={api} onQuit={askQuit} />;
  } else {
    body = (
      <section className="mpf-notice">
        <Loader />
        <p className="mpf-label">Arena</p>
        <h1>Sincronizando…</h1>
      </section>
    );
  }

  const corner = phase === "loading" || phase === "vs";
  return (
    <Stage label="Partida multijugador">
      {body}
      {corner && !api.error && (
        <button type="button" className="mpf-exit" onClick={askQuit}>
          <X size={14} weight="bold" />
          Salir
        </button>
      )}
      {quit && (
        <div
          className="mpf-quit"
          role="alertdialog"
          aria-modal="true"
          aria-label="Salir de la partida"
        >
          <div className={"mpf-quit-box" + (delivered || grounded ? " is-calm" : "")}>
            <i className="mpf-quit-bar" aria-hidden="true" />
            <p className="mpf-label">{delivered || grounded ? "Salir" : "Abandonar"}</p>
            <h2>¿Salir de la partida?</h2>
            <p>
              {grounded
                ? "Ya estás fuera de la ronda. Puedes salir: tu lugar queda guardado en tus últimas partidas."
                : royale
                  ? "Pierdes tus vidas y quedas fuera. La partida sigue para los demás pilotos."
                  : delivered
                    ? "Tu resultado ya está entregado. Puedes salir: el duelo se cierra cuando tu rival termine y lo verás en tus últimas partidas."
                    : info?.ranked
                      ? "Cuenta como derrota en ranked y la partida termina para los dos."
                      : "La partida termina para los dos."}
            </p>
            <div className="mpf-quit-actions">
              <button
                type="button"
                className="mpf-danger"
                disabled={quit === "leaving"}
                onClick={() => void leave()}
              >
                {quit === "leaving" ? "Saliendo…" : "Sí, salir"}
              </button>
              <button
                type="button"
                className="mp-ghost mpf-ghost"
                disabled={quit === "leaving"}
                onClick={() => setQuit(null)}
              >
                Seguir jugando
              </button>
            </div>
          </div>
        </div>
      )}
    </Stage>
  );
}
