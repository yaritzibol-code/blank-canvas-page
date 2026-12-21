import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, X } from "@phosphor-icons/react";
import { gameAudio } from "@/lib/game-audio";
import { mpLeave, mpLobbyCancel, mpQueue } from "@/lib/mp/mp.functions";
import { queueDef, rankFromRp, type MpIdentity } from "@/lib/mp/shared";
import { AonDuel } from "./AonDuel";
import { MpResult } from "./MpResult";
import { QuizDuel } from "./QuizDuel";
import { RankEmblem } from "./RankEmblem";
import { VsScreen } from "./VsScreen";
import { MpAvatar, PlayerName, clockText, play, useTicker } from "./pieces";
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
  const now = useTicker(true, 250);
  const elapsed = now - started.current;
  const matched = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const handlers = useRef({ onMatched, onLocked });
  handlers.current = { onMatched, onLocked };

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let fails = 0;
    gameAudio.music("practice");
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
    const t = window.setInterval(() => play("radar_ping", 0.35), 2400);
    return () => window.clearInterval(t);
  }, []);

  const phase =
    elapsed < 20000
      ? "Buscando un rival de tu nivel"
      : elapsed < 60000
        ? "Ampliando el rango de búsqueda"
        : "Buscando en todas las frecuencias";
  const tip = TIPS[Math.floor(elapsed / 5000) % TIPS.length]!;
  const rank = rankFromRp(me.rp);

  return (
    <Stage label="Buscando rival">
      <section className="mp-search">
        <header>
          <span className="mp-tag">RANKED</span>
          <strong>{def?.title}</strong>
          <small>{def?.detail}</small>
        </header>
        <div className="mp-radar" aria-hidden="true">
          <i className="mp-radar-ring" />
          <i className="mp-radar-ring is-2" />
          <i className="mp-radar-ring is-3" />
          <i className="mp-radar-cross" />
          <i className="mp-radar-sweep" />
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} className="mp-radar-blip" style={{ ["--i" as string]: i }} />
          ))}
          <span className="mp-radar-core">
            <MpAvatar who={me} size={92} ring />
          </span>
        </div>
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
          <p className="mp-search-me">
            <RankEmblem rank={rank} size={34} animated={false} />
            <PlayerName who={me} /> · {rank.label} · {rank.rr} RR
          </p>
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
  const now = api.serverNow();
  const phase =
    !info || !sync
      ? "loading"
      : sync.result
        ? "result"
        : sync.status === "cancelled"
          ? "cancelled"
          : sync.status === "lobby"
            ? "lobby"
            : !info.opp || (sync.status === "active" && info.status === "lobby")
              ? "loading"
              : now < sync.startsAt
                ? "vs"
                : sync.status === "finished"
                  ? "loading"
                  : "play";

  useEffect(() => {
    if (phase === "play") gameAudio.music("exam");
    else if (phase === "result" || phase === "cancelled") gameAudio.music(null);
    else gameAudio.music("practice");
  }, [phase]);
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
        <h1>Esta partida ya no está disponible</h1>
        <button type="button" className="mp-ghost" onClick={onExit}>
          Volver al lobby
        </button>
      </section>
    );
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
    body = <QuizDuel info={info!} sync={sync!} api={api} />;
  } else if (info!.kind === "score" && sync!.score) {
    body = <AonDuel info={info!} sync={sync!} api={api} />;
  } else {
    body = (
      <section className="mp-notice">
        <i className="mp-wait-pulse" aria-hidden="true" />
        <h1>Sincronizando…</h1>
      </section>
    );
  }

  return <Stage label="Partida multijugador">{body}</Stage>;
}
