import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { gameAudio } from "@/lib/game-audio";
import { mpAbandon, mpLeave, mpLobbyCancel, mpQueue } from "@/lib/mp/mp.functions";
import { queueDef, rankedQueue, type MpIdentity } from "@/lib/mp/shared";
import { AonDuel } from "./AonDuel";
import { MpResult } from "./MpResult";
import { QuizDuel } from "./QuizDuel";
import { MotionLayer } from "./motion/MotionLayer";
import { searchScene } from "./motion/scenes";
import { RoyaleGame, RoyalePodium, RoyaleRoom } from "./Royale";
import { VsScreen } from "./VsScreen";
import { Console, Notice, RankTag, Scenery } from "./Console";
import { CodeTiles, Dots } from "./flow-pieces";
import { Earth } from "./motion/Earth";
import { MpAvatar, PlayerName, clockText, play, useTicker } from "./pieces";
import { useMatch } from "./use-match";
import "./mp.css";
import "./mp-console.css";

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
  const view = useRef({ yaw: 0, tilt: 0, r: 0 }).current;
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
  const spin = Math.floor(now / 160);
  const ghost = `${CALL_A[spin % CALL_A.length]} ${CALL_B[(spin * 3 + 1) % CALL_B.length]}`;
  const stepStart = [0, 12000, 30000][step]!;
  const stepLen = [12000, 18000, 0][step]!;
  const stepFill = stepLen ? Math.min(1, (elapsed - stepStart) / stepLen) : 1;

  return (
    <Stage label="Buscando rival">
      <section className="mpc-search">
        <i className="mpc-sky-photo" aria-hidden="true" />
        <div className="mpc-globe" aria-hidden="true">
          <Earth view={view} />
          <MotionLayer scene={searchScene} params={{ step, view }} />
        </div>
        <div className="mpc-search-intro">
          <p className="mpc-eyebrow">
            {rankedQueue(queue) ? "Ranked" : "Amistoso"} · {def?.title}
          </p>
          <h1 aria-live="polite" key={phase}>
            {phase}
          </h1>
          <p className="mpc-search-lead">{def?.detail}</p>
          <ol className="mpc-steps" aria-hidden="true">
            {STEPS.map((label, i) => (
              <li key={label} className={i < step ? "is-done" : i === step ? "is-on" : ""}>
                <span className="mpc-bar">
                  <i style={{ transform: `scaleX(${i < step ? 1 : i === step ? stepFill : 0})` }} />
                </span>
                {label}
              </li>
            ))}
          </ol>
        </div>
        <aside className="mpc-search-side">
          <section className="mpc-panel mpc-queue">
            <header>
              <p className="mpc-eyebrow">Plan de vuelo</p>
              <b className="mpc-queue-clock">{clockText(elapsed)}</b>
            </header>
            <div className="mpc-queue-pilot">
              <MpAvatar who={me} size={48} ring />
              <span>
                <strong>
                  <PlayerName who={me} />
                </strong>
                <RankTag who={me} size={26} />
              </span>
            </div>
            <div className="mpc-queue-pilot is-scan" aria-hidden="true">
              <span className="mpc-ghost">?</span>
              <span>
                <strong>{ghost}</strong>
                <small>
                  Buscando rival
                  <Dots />
                </small>
              </span>
            </div>
            <p className={"mpc-tip" + (error ? " is-bad" : "")} key={error ?? tip}>
              {error ?? tip}
            </p>
          </section>
          <button type="button" className="cx-btn" onClick={onCancel}>
            Cancelar búsqueda
          </button>
        </aside>
      </section>
    </Stage>
  );
}

export function Connecting({ code, onCancel }: { code?: string; onCancel?: () => void }) {
  return (
    <Stage label="Entrando a la sala">
      <Notice
        eyebrow={code ? `Sala ${code}` : "Sala privada"}
        title={code ? "Entrando a la sala…" : "Abriendo la sala…"}
        busy
      >
        <p>
          {code
            ? "Estamos localizando a tu rival y preparando la misma partida para los dos."
            : "Generando el código para compartir."}
        </p>
        {onCancel && (
          <div className="mpc-actions">
            <button type="button" className="cx-btn" onClick={onCancel}>
              Cancelar
            </button>
          </div>
        )}
      </Notice>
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
      <Notice eyebrow="Sin señal" title="Perdimos contacto con la partida" bad>
        <p>{api.error}</p>
        <div className="mpc-actions">
          <button type="button" className="cx-btn" onClick={askQuit}>
            Abandonar la partida
          </button>
          <button type="button" className="cx-btn is-gold" onClick={onExit}>
            Volver al lobby
          </button>
        </div>
      </Notice>
    );
  } else if (phase === "loading") {
    body = <Notice eyebrow="Multijugador" title="Preparando la partida…" busy />;
  } else if (phase === "cancelled") {
    body = (
      <Notice
        eyebrow="Partida cancelada"
        title={royale ? "La sala se cerró" : "Esta partida ya no está disponible"}
        bad
      >
        {royale && <p>El anfitrión cerró la sala o la partida empezó sin ti.</p>}
        <div className="mpc-actions">
          <button type="button" className="cx-btn is-gold" onClick={onExit}>
            Volver al lobby
          </button>
        </div>
      </Notice>
    );
  } else if (phase === "lobby" && royale) {
    body = sync!.royale ? (
      <RoyaleRoom info={info!} view={sync!.royale} api={api} matchId={matchId} onExit={onExit} />
    ) : (
      <Notice eyebrow="Battle Royale" title="Abriendo la sala…" busy />
    );
  } else if (phase === "result" && sync!.result!.royale) {
    body = <RoyalePodium info={info!} result={sync!.result!} onExit={onExit} />;
  } else if (phase === "play" && royale) {
    body = <RoyaleGame info={info!} sync={sync!} api={api} onQuit={askQuit} />;
  } else if (phase === "lobby") {
    const def = queueDef(info!.queue);
    const code = info!.code ?? "";
    const close = () => {
      void mpLobbyCancel({ data: { matchId } }).catch(() => undefined);
      onExit();
    };
    body = (
      <div className="mpc-wrap">
        <Scenery photo="foto-multijugador.webp" />
        <Console
          className="mpc-room"
          title={def?.title ?? "Duelo"}
          badge="Sala privada"
          right={<span className="ax-mode-chip">Amistoso</span>}
          onQuit={close}
          quitLabel="Cerrar sala"
          hint="La partida arranca en cuanto tu rival entre"
        >
          <header className="mpc-room-head">
            <p className="mpc-eyebrow">Duelo 1 vs 1 · con código</p>
            <h1>Comparte este código</h1>
            <p>{def?.detail}. Tu rival lo escribe en «Unirme» y despegan juntos.</p>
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
          <ul className="mpc-seats is-pair">
            <li className="is-me">
              <MpAvatar who={info!.me} size={48} ring />
              <span>
                <strong>
                  <PlayerName who={info!.me} />
                </strong>
                <small>Tú</small>
              </span>
            </li>
            <li className="is-empty">
              <span className="mpc-ghost">?</span>
              <span>
                <strong>Tu rival</strong>
                <small>
                  Esperando
                  <Dots />
                </small>
              </span>
            </li>
          </ul>
        </Console>
      </div>
    );
  } else if (phase === "vs") {
    body = <VsScreen info={info!} serverNow={api.serverNow} onQuit={askQuit} />;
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
    body = <Notice eyebrow="Multijugador" title="Sincronizando…" busy />;
  }

  const corner = phase === "loading";
  return (
    <Stage label="Partida multijugador">
      {body}
      {corner && !api.error && (
        <button type="button" className="ax-exit mpc-exit" onClick={askQuit}>
          ← Salir
        </button>
      )}
      {quit && (
        <div
          className="cx-overlay mpc-quit"
          role="alertdialog"
          aria-modal="true"
          aria-label="Salir de la partida"
        >
          <div className="ax-confirm">
            <strong>
              {delivered || grounded ? "¿Salir de la partida?" : "¿Abandonar la partida?"}
            </strong>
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
            <div>
              <button
                type="button"
                className="cx-btn"
                disabled={quit === "leaving"}
                onClick={() => void leave()}
              >
                {quit === "leaving" ? "Saliendo…" : "Sí, salir"}
              </button>
              <button
                type="button"
                className="cx-btn is-gold"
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
