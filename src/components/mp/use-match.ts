import { useCallback, useEffect, useRef, useState } from "react";
import { mpAnswer, mpForfeit, mpMatch, mpPower, mpScore, mpSync } from "@/lib/mp/mp.functions";
import type { MpAnswerReply, MpMatchInfo, MpPowerId, MpSync } from "@/lib/mp/shared";

export interface MatchApi {
  info: MpMatchInfo | null;
  sync: MpSync | null;
  error: string | null;
  serverNow: () => number;
  answer: (idx: number, choice: number) => Promise<MpAnswerReply | null>;
  power: (id: MpPowerId) => Promise<void>;
  score: (score: number, sec: number) => Promise<void>;
  forfeit: () => Promise<void>;
}

export function useMatch(matchId: string): MatchApi {
  const [info, setInfo] = useState<MpMatchInfo | null>(null);
  const [sync, setSync] = useState<MpSync | null>(null);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const alive = useRef(true);
  const status = useRef<MpSync["status"] | null>(null);
  const infoStatus = useRef<MpMatchInfo["status"] | null>(null);
  const kind = useRef<MpMatchInfo["kind"]>("quiz");
  const fails = useRef(0);

  const enqueue = useCallback(<T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.current.then(fn, fn);
    chain.current = p.catch(() => undefined);
    return p;
  }, []);

  const apply = useCallback((s: MpSync) => {
    if (!alive.current) return;
    offset.current = s.now - Date.now();
    status.current = s.status;
    fails.current = 0;
    setSync(s);
  }, []);

  const loadInfo = useCallback(async () => {
    const i = await mpMatch({ data: { matchId } });
    if (!alive.current) return;
    offset.current = i.now - Date.now();
    infoStatus.current = i.status;
    kind.current = i.kind;
    setInfo(i);
  }, [matchId]);

  useEffect(() => {
    alive.current = true;
    let timer = 0;
    const loop = async () => {
      if (!alive.current) return;
      try {
        if (
          !infoStatus.current ||
          (infoStatus.current === "lobby" && status.current === "active")
        ) {
          await enqueue(loadInfo);
        }
        const s = await enqueue(() => mpSync({ data: { matchId } }));
        apply(s);
      } catch (e) {
        fails.current += 1;
        if (fails.current >= 6 && alive.current) {
          setError(e instanceof Error ? e.message : "Sin conexión con la partida");
        }
      }
      if (!alive.current) return;
      const done = status.current === "finished" || status.current === "cancelled";
      if (done) return;
      const wait = status.current === "lobby" ? 1500 : kind.current === "score" ? 2200 : 1000;
      timer = window.setTimeout(loop, wait);
    };
    void loop();
    return () => {
      alive.current = false;
      window.clearTimeout(timer);
    };
  }, [matchId, enqueue, apply, loadInfo]);

  const serverNow = useCallback(() => Date.now() + offset.current, []);

  const answer = useCallback(
    async (idx: number, choice: number) => {
      try {
        const r = await enqueue(() => mpAnswer({ data: { matchId, idx, choice } }));
        apply(r.sync);
        return r;
      } catch {
        return null;
      }
    },
    [matchId, enqueue, apply],
  );

  const power = useCallback(
    async (id: MpPowerId) => {
      try {
        apply(await enqueue(() => mpPower({ data: { matchId, power: id } })));
      } catch {
        return;
      }
    },
    [matchId, enqueue, apply],
  );

  const score = useCallback(
    async (value: number, sec: number) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          apply(await enqueue(() => mpScore({ data: { matchId, score: value, sec } })));
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        }
      }
    },
    [matchId, enqueue, apply],
  );

  const forfeit = useCallback(async () => {
    try {
      apply(await enqueue(() => mpForfeit({ data: { matchId } })));
    } catch {
      return;
    }
  }, [matchId, enqueue, apply]);

  return { info, sync, error, serverNow, answer, power, score, forfeit };
}
