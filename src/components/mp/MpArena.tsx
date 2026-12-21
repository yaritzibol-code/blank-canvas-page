import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, X } from "@phosphor-icons/react";
import { gameAudio } from "@/lib/game-audio";
import { mpAbandon, mpLeave, mpLobbyCancel, mpQueue } from "@/lib/mp/mp.functions";
import { queueDef, rankFromRp, rankedQueue, type MpIdentity } from "@/lib/mp/shared";
import { AonDuel } from "./AonDuel";
import { MpResult } from "./MpResult";
import { QuizDuel } from "./QuizDuel";
import { RankEmblem } from "./RankEmblem";
import { RoyaleGame, RoyalePodium, RoyaleRoom } from "./Royale";
import { VsScreen } from "./VsScreen";
import { MpAvatar, PlayerName, RankLine, clockText, play, useTicker } from "./pieces";
import { useMatch } from "./use-match";
import "./mp.css";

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
  const started = useRef(Date.now());
  const now = useTicker(true, 110);
  const elapsed = now - started.current;
  const matched = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const handlers = useRef({ onMatched, onLocked });
  handlers.current = { onMatched, onLocked };

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let fails = 0;
    gameAudio.music(null);
    const tick = async () => {
      if (!alive) return;
      try {
        const r = await mpQueue({ data: { queue } });
        fails = 0;
        if (!alive) return;
        if (r.state === "matched" && r.matchId) {
          matched.current = true;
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
      if (!matched.current) void mpLeave().catch(() => undefined);
    };
  }, [queue]);

  useEffect(() => {
    let echo = 0;
    const ping = () => {
      play("radar_ping", 0.28);
      echo = window.setTimeout(() => play("dot_light", 0.18, 1.4), 620);
    };
    ping();
    const t = window.setInterval(ping, 2400);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(echo);
    };
  }, []);

  const step = elapsed < 20000 ? 0 : elapsed < 60000 ? 1 : 2;
  useEffect(() => {
    if (step > 0) play("squelch_on", 0.35);
  }, [step]);

  const phase = [
    "Buscando un rival de tu nivel",
    "Ampliando el rango de búsqueda",
    "Buscando en todas las frecuencias",
  ][step]!;
  const tip = TIPS[Math.floor(elapsed / 5000) % TIPS.length]!;
  const spin = Math.floor(now / 110);
  const ghost = `${CALL_A[spin % CALL_A.length]} ${CALL_B[(spin * 3 + 1) % CALL_B.length]} #${String((spin * 7919) % 10000).padStart(4, "0")}`;
  const ghostRank = rankFromRp((Math.floor(now / 420) % 6) * 300 + 120);

  return (
    <Stage label="Buscando rival">
      <section className="mp-search">
        <header>
          <span className="mp-tag">{rankedQueue(queue) ? "RANKED" : "AMISTOSO"}</span>
          <strong>{def?.title}</strong>
          <small>{def?.detail}</small>
        </header>
        <div className="mp-search-duel">
          <div className="mp-search-card is-me">
            <MpAvatar who={me} size={84} ring />
            <p className="mp-eyebrow">TÚ</p>
            <strong>
              <PlayerName who={me} />
            </strong>
            <RankLine rp={me.rp} size={24} placed={me.placed} />
          </div>
          <div className="mp-radar" aria-hidden="true">
            <i className="mp-radar-ring" />
            <i className="mp-radar-ring is-2" />
            <i className="mp-radar-ring is-3" />
            <i className="mp-radar-cross" />
            <i className="mp-radar-sweep" />
            <i className="mp-radar-beam" />
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} className="mp-radar-blip" style={{ ["--i" as string]: i }} />
            ))}
            <span className="mp-radar-core">
              <b>VS</b>
            </span>
          </div>
          <div className="mp-search-card is-opp" aria-hidden="true">
            <span className="mp-search-ghost" style={{ ["--h" as string]: (spin * 37) % 360 }}>
              <i />
              <b>?</b>
            </span>
            <p className="mp-eyebrow">RIVAL</p>
            <strong className="mp-search-scramble">{ghost}</strong>
            <span className="mp-rankline" style={{ ["--mp-tier" as string]: ghostRank.tier.glow }}>
              <RankEmblem rank={ghostRank} size={24} animated={false} />
              <strong>{ghostRank.tier.label}</strong>
            </span>
          </div>
        </div>
        <ol className="mp-search-steps" aria-hidden="true">
          {STEPS.map((label, i) => (
            <li key={label} className={i < step ? "is-done" : i === step ? "is-on" : ""}>
              <i />
              {label}
            </li>
          ))}
        </ol>
        <div className="mp-search-text" aria-live="polite">
          <p className="mp-eyebrow">{clockText(elapsed)}</p>
          <h1>
            {phase}
            <span className="mp-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </h1>
          <p className="mp-search-tip" key={tip}>
            {error ?? tip}
          </p>
        </div>
        <button type="button" className="mp-ghost" onClick={onCancel}>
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
      <section className="mp-notice">
        <p className="mp-eyebrow">SIN SEÑAL</p>
        <h1>Perdimos contacto con la partida</h1>
        <p>{api.error}</p>
        <button type="button" className="mp-ghost" onClick={onExit}>
          Volver al lobby
        </button>
        <button type="button" className="mp-ghost" onClick={askQuit}>
          Abandonar la partida
        </button>
      </section>
    );
  } else if (phase === "loading") {
    body = (
      <section className="mp-notice">
        <i className="mp-wait-pulse" aria-hidden="true" />
        <p className="mp-eyebrow">ARENA</p>
        <h1>Preparando la partida…</h1>
      </section>
    );
  } else if (phase === "cancelled") {
    body = (
      <section className="mp-notice">
        <p className="mp-eyebrow">PARTIDA CANCELADA</p>
        <h1>{royale ? "La sala se cerró" : "Esta partida ya no está disponible"}</h1>
        {royale && <p>El anfitrión cerró la sala o la partida empezó sin ti.</p>}
        <button type="button" className="mp-ghost" onClick={onExit}>
          Volver al lobby
        </button>
      </section>
    );
  } else if (phase === "lobby" && royale) {
    body = sync!.royale ? (
      <RoyaleRoom info={info!} view={sync!.royale} api={api} matchId={matchId} onExit={onExit} />
    ) : (
      <section className="mp-notice">
        <i className="mp-wait-pulse" aria-hidden="true" />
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
      <section className="mp-room">
        <p className="mp-eyebrow">SALA PRIVADA · AMISTOSO</p>
        <h1>Comparte este código</h1>
        <p>
          {def?.title} · {def?.detail}. La partida arranca en cuanto tu rival lo escriba en «Unirme
          con código».
        </p>
        <button
          type="button"
          className="mp-code"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              play("ui_confirm");
              window.setTimeout(() => setCopied(false), 1800);
            });
          }}
          aria-label={`Copiar código ${code}`}
        >
          {code.split("").map((ch, i) => (
            <b key={i} style={{ ["--i" as string]: i }}>
              {ch}
            </b>
          ))}
          <span>
            {copied ? <Check size={16} weight="bold" /> : <Copy size={16} weight="duotone" />}
            {copied ? "Copiado" : "Copiar"}
          </span>
        </button>
        <div className="mp-room-wait">
          <MpAvatar who={info!.me} size={56} ring />
          <span className="mp-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="mp-avatar is-empty" style={{ width: 56, height: 56 }}>
            ?
          </span>
        </div>
        <button
          type="button"
          className="mp-ghost"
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
      <section className="mp-notice">
        <i className="mp-wait-pulse" aria-hidden="true" />
        <h1>Sincronizando…</h1>
      </section>
    );
  }

  const corner = phase === "loading" || phase === "vs";
  return (
    <Stage label="Partida multijugador">
      {body}
      {corner && !api.error && (
        <button type="button" className="mp-stage-exit" onClick={askQuit}>
          <X size={14} weight="bold" />
          Salir
        </button>
      )}
      {quit && (
        <div
          className="mp-quit"
          role="alertdialog"
          aria-modal="true"
          aria-label="Salir de la partida"
        >
          <div className="mp-quit-box">
            <p className="mp-eyebrow">{delivered || grounded ? "SALIR" : "ABANDONAR"}</p>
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
            <div>
              <button
                type="button"
                className="mp-cta is-small is-danger"
                disabled={quit === "leaving"}
                onClick={() => void leave()}
              >
                <span>
                  <strong>{quit === "leaving" ? "Saliendo…" : "Sí, salir"}</strong>
                </span>
              </button>
              <button
                type="button"
                className="mp-ghost"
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
