import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  MP_QUEUE_RE,
  MP_ROYALE_RE,
  queueDef,
  type MpAdminHistory,
  type MpAnswerReply,
  type MpCareer,
  type MpHome,
  type MpLeaderboard,
  type MpMatchInfo,
  type MpPilot,
  type MpStore,
  type MpSync,
} from "./shared";

const id = z.string().uuid();
const queue = z
  .string()
  .max(64)
  .regex(MP_QUEUE_RE)
  .refine((k) => queueDef(k) !== null);
const power = z.enum([
  "niebla",
  "turbulencia",
  "escudo",
  "combustible",
  "falla",
  "tormenta",
  "descompresion",
  "cizalladura",
  "derribo",
]);

interface Ctx {
  supabase: unknown;
  userId: string;
}

async function plan(context: Ctx): Promise<{ paid: boolean; admin: boolean }> {
  const { loadRouteProfile } = await import("@/lib/route-auth.server");
  const profile = await loadRouteProfile({
    supabase: context.supabase as never,
    userId: context.userId,
  });
  return { paid: profile.isPro, admin: profile.isAdmin };
}

export const mpHome = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MpHome> => {
    const { home } = await import("./mp.server");
    const p = await plan(context);
    return home(context.userId, p.paid);
  });

export const mpQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ queue }).parse(d))
  .handler(async ({ data, context }) => {
    const { queueTick } = await import("./mp.server");
    const p = await plan(context);
    return queueTick(context.userId, data.queue, p.paid);
  });

export const mpLeave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { leaveQueue } = await import("./mp.server");
    await leaveQueue(context.userId);
    return { ok: true };
  });

export const mpLobbyCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ queue }).parse(d))
  .handler(async ({ data, context }) => {
    const { createLobby } = await import("./mp.server");
    const p = await plan(context);
    return createLobby(context.userId, data.queue, p.paid);
  });

export const mpLobbyJoin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ code: z.string().min(4).max(12) }).parse(d))
  .handler(async ({ data, context }) => {
    const { joinLobby } = await import("./mp.server");
    const p = await plan(context);
    return joinLobby(context.userId, data.code, p.paid);
  });

export const mpRoyaleCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        queue: z
          .string()
          .max(64)
          .regex(MP_ROYALE_RE)
          .refine((k) => queueDef(k) !== null),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { createRoyale } = await import("./mp.server");
    const p = await plan(context);
    return createRoyale(context.userId, data.queue, p.paid);
  });

export const mpRoyaleStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matchId: id }).parse(d))
  .handler(async ({ data, context }) => {
    const { startRoyale } = await import("./mp.server");
    return startRoyale(context.userId, data.matchId);
  });

export const mpLobbyCancel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matchId: id }).parse(d))
  .handler(async ({ data, context }) => {
    const { cancelLobby } = await import("./mp.server");
    await cancelLobby(context.userId, data.matchId);
    return { ok: true };
  });

export const mpMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matchId: id }).parse(d))
  .handler(async ({ data, context }): Promise<MpMatchInfo> => {
    const { matchInfo } = await import("./mp.server");
    return matchInfo(context.userId, data.matchId);
  });

export const mpSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matchId: id }).parse(d))
  .handler(async ({ data, context }): Promise<MpSync> => {
    const { runMatch } = await import("./mp.server");
    return (await runMatch(context.userId, data.matchId, { t: "sync" })) as MpSync;
  });

export const mpAnswer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        matchId: id,
        idx: z.number().int().min(0).max(500),
        choice: z.number().int().min(-1).max(8),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<MpAnswerReply> => {
    const { runMatch } = await import("./mp.server");
    const out = await runMatch(context.userId, data.matchId, {
      t: "answer",
      idx: data.idx,
      choice: data.choice,
    });
    if ("sync" in out) return out;
    return { accepted: false, correct: false, correctIndex: -1, earned: null, sync: out };
  });

export const mpPower = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matchId: id, power }).parse(d))
  .handler(async ({ data, context }): Promise<MpSync> => {
    const { runMatch } = await import("./mp.server");
    return (await runMatch(context.userId, data.matchId, {
      t: "power",
      power: data.power,
    })) as MpSync;
  });

export const mpScore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        matchId: id,
        score: z.number().finite().min(0).max(100),
        sec: z.number().finite().min(0).max(7200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<MpSync> => {
    const { runMatch } = await import("./mp.server");
    return (await runMatch(context.userId, data.matchId, {
      t: "score",
      score: data.score,
      sec: data.sec,
    })) as MpSync;
  });

export const mpForfeit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ matchId: id }).parse(d))
  .handler(async ({ data, context }): Promise<MpSync> => {
    const { runMatch } = await import("./mp.server");
    return (await runMatch(context.userId, data.matchId, { t: "forfeit" })) as MpSync;
  });

export const mpAbandon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { abandon } = await import("./mp.server");
    return abandon(context.userId);
  });

export const mpAdminHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: id }).parse(d))
  .handler(async ({ data, context }): Promise<MpAdminHistory> => {
    const p = await plan(context);
    if (!p.admin) throw new Error("Solo administradores");
    const { adminHistory } = await import("./mp.server");
    return adminHistory(data.userId);
  });

export const mpLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MpLeaderboard> => {
    const { leaderboard } = await import("./mp.server");
    const p = await plan(context);
    return leaderboard(context.userId, p.admin);
  });

export const mpCareer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MpCareer> => {
    const { career } = await import("./mp.server");
    return career(context.userId);
  });

export const mpPilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ matchId: id.optional(), pilotId: z.string().max(36).optional() })
      .refine((v) => !!v.matchId || !!v.pilotId)
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<MpPilot> => {
    const { pilot } = await import("./mp.server");
    return pilot(context.userId, data);
  });

export const mpPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        pilotId: z
          .string()
          .regex(/^[0-9a-f-]{36}$/)
          .nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { pinPilot } = await import("./mp.server");
    return pinPilot(context.userId, data.pilotId);
  });

export const mpStore = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MpStore> => {
    const { store } = await import("./mp.server");
    return store(context.userId);
  });

const card = z.object({ cardId: z.string().max(24) });

export const mpBuyCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => card.parse(d))
  .handler(async ({ data, context }): Promise<MpStore> => {
    const { buyCard } = await import("./mp.server");
    return buyCard(context.userId, data.cardId);
  });

export const mpEquipCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => card.parse(d))
  .handler(async ({ data, context }): Promise<MpStore> => {
    const { equipCard } = await import("./mp.server");
    return equipCard(context.userId, data.cardId);
  });
