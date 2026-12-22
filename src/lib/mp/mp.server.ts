import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  identidadPorDefecto,
  rutasAvatarPublicas,
  type IdentidadComunidad,
} from "@/lib/fp/community-display";
import { diaMx } from "@/lib/fp/shared";
import { MATERIAS_DEF } from "@/lib/store/materias";
import { B737_DIC_2026 } from "@/lib/store/b737-meta";
import { LA_FUENTES } from "@/lib/store/linea-aerea-meta";
import { AON_EXERCISES } from "@/modules/aon/config";
import { ENGLISH_EXERCISE_MAP } from "@/modules/english/config";
import { COMPLETION_BANK } from "@/modules/english/banks/completion";
import { DEFINITIONS_BANK } from "@/modules/english/banks/definitions";
import { GROUPING_BANK } from "@/modules/english/banks/grouping";
import { SPELLING_BANK } from "@/modules/english/banks/spelling";
import type { EnglishBank, EnglishExerciseId } from "@/modules/english/types";
import {
  botAdvance,
  botPace,
  botReplan,
  botSprint,
  botProfile,
  botScorePlan,
  newBotBrain,
  type BotBrain,
  type BotScorePlan,
} from "./bot";
import {
  answer,
  cloneDuel,
  clinched,
  rush,
  decideDuel,
  duelView,
  newDuelPlayer,
  receive,
  settle,
  spend,
  type DuelPlayer,
} from "./duel";
import {
  applyResult,
  placementMmr,
  placementRp,
  skillFromQuiz,
  skillFromScore,
  type PlacementGame,
} from "./rating";
import { MP_CARDS, cardOf, dailyCards, defaultCard, featuredCard, isCard, weekOf } from "./cards";
import {
  LADDER_FILL,
  ROSTER_SIZE,
  roster,
  rosterIndex,
  rosterPilot,
  rosterRival,
  type RosterPilot,
} from "./roster";
import {
  ROYALE_GRACE_MS,
  ROYALE_MAX,
  ROYALE_MIN,
  newRoyaleState,
  royaleCapMs,
  royaleTimeline,
  type RoyaleState,
  type RoyaleTimeline,
} from "./royale";
import {
  MP_ABANDON_MS,
  MP_BASICA_DUELS_PER_DAY,
  MP_POWERS,
  MP_PRESTART_MS,
  MP_QUESTION_MS,
  queueDef,
  rankFromRp,
  type MpAnswerReply,
  type MpAonConfig,
  type MpEvent,
  type MpHistoryRow,
  type MpHome,
  type MpIdentity,
  type MpLeaderboard,
  type MpLeaderRow,
  type MpMatchInfo,
  type MpPowerId,
  type MpQuestion,
  type MpQueueDef,
  type MpResult,
  type MpResultSide,
  type MpScoreView,
  type MpSync,
  MP_PLACEMENT,
  MP_REAL_SEARCH_MS,
  type MpAdminHistory,
  type MpCareer,
  type MpCareerMatch,
  type MpPilot,
  type MpStore,
  MP_AON_EXERCISES,
  MP_BANKS,
  MP_FP_DAILY,
  MP_QUICK_QUEUE,
  aonLevel,
  aonQueueKey,
  quizQueueKey,
  rankedFp,
  type MpSize,
  type MpAdminMatch,
  mpStake,
  type MpRoyaleStanding,
  type MpRoyaleView,
  dailyBonus,
  isRoyale,
  royaleBase,
  royaleCode,
  dayBefore,
  nextDays,
  rankedQueue,
  seasonLabel,
  seasonOf,
} from "./shared";

interface DbError {
  code?: string;
  message?: string;
}
interface DbResult {
  data: unknown;
  error: DbError | null;
  count?: number | null;
}
interface Chain extends PromiseLike<DbResult> {
  select(cols?: string, opts?: Record<string, unknown>): Chain;
  insert(v: unknown): Chain;
  update(v: unknown): Chain;
  delete(): Chain;
  eq(c: string, v: unknown): Chain;
  neq(c: string, v: unknown): Chain;
  gt(c: string, v: unknown): Chain;
  gte(c: string, v: unknown): Chain;
  in(c: string, v: unknown[]): Chain;
  upsert(v: unknown, o?: Record<string, unknown>): Chain;
  order(c: string, o?: Record<string, unknown>): Chain;
  limit(n: number): Chain;
  maybeSingle(): Chain;
}
interface Db {
  from(t: string): Chain;
  rpc(n: string, a: Record<string, unknown>): PromiseLike<DbResult>;
  storage: {
    from(b: string): {
      createSignedUrls(
        p: string[],
        ttl: number,
      ): Promise<{ data: { path: string | null; signedUrl: string }[] | null }>;
    };
  };
}

const db = supabaseAdmin as unknown as Db;

type Slot = 1 | 2;
type Row = Record<string, unknown>;

interface Ident {
  mmr: number;
  rp: number;
  display: string;
  callsign: string;
  anonimo: boolean;
  avatar: string | null;
  placed?: boolean;
  card?: string;
  ref?: string;
}

interface ScoreState {
  done: number | null;
  score: number | null;
  sec: number | null;
  quit: boolean;
  seen: number;
}

interface MatchRow {
  id: string;
  queue: string;
  kind: "quiz" | "score";
  ranked: boolean;
  status: "lobby" | "active" | "finished" | "cancelled";
  code: string | null;
  config: { total?: number; aon?: MpAonConfig; royale?: { host: string } };
  created_at?: string | null;
  starts_at: string | null;
  deadline: string | null;
  result: StoredResult | null;
}

interface PlayerRow {
  match_id: string;
  slot: Slot;
  user_id: string | null;
  ident: Ident;
  state: DuelPlayer | ScoreState;
  brain: BotBrain | BotScorePlan | null;
  rev: number;
}

interface StoredSide extends MpResultSide {
  rpBefore: number;
  rpAfter: number;
  dRr: number;
  bonus?: number;
  fp?: number;
  placement?: number;
}
interface StoredResult {
  winner: 0 | 1 | 2;
  reason: MpResult["reason"];
  sides: Record<"1" | "2", StoredSide>;
  royale?: { seat: number; standings: Omit<MpRoyaleStanding, "me">[] };
}

export type MpAction =
  | { t: "sync" }
  | { t: "answer"; idx: number; choice: number }
  | { t: "power"; power: MpPowerId }
  | { t: "score"; score: number; sec: number }
  | { t: "forfeit" };

const AON_EST_SEC: Record<string, number> = {
  calculos: 210,
  conteo: 70,
  figuras: 50,
  flechas: 90,
  instrumentos: 100,
  multitarea: 120,
  tunel: 75,
  memoria: 170,
  sudoku: 150,
  razonamiento: 200,
};
const LEVEL_BY_TIER = [1, 2, 3, 4, 5, 5];
const SCORE_ABANDON_MS = 75000;
const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function fail(message: string): never {
  throw new Error(message);
}

function ok(res: DbResult, message: string): unknown {
  if (res.error) fail(message);
  return res.data;
}

function rnd32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

interface Prefs {
  card: string | null;
  pin: string | null;
}

const PREFS = "mp_prefs";

function prefsFrom(data: unknown): Prefs {
  const d = (data ?? {}) as Row;
  const card = typeof d["card"] === "string" && isCard(d["card"]) ? d["card"] : null;
  const pin = typeof d["pin"] === "string" && /^[0-9a-f-]{36}$/.test(d["pin"]) ? d["pin"] : null;
  return { card, pin };
}

async function prefsOf(userId: string): Promise<Prefs> {
  const res = await db
    .from("user_state")
    .select("data")
    .eq("user_id", userId)
    .eq("collection", PREFS)
    .maybeSingle();
  return prefsFrom((res.data as Row | null)?.["data"]);
}

async function savePrefs(userId: string, patch: Partial<Prefs>): Promise<void> {
  const next = { ...(await prefsOf(userId)), ...patch };
  const res = await db.from("user_state").upsert(
    {
      user_id: userId,
      collection: PREFS,
      data: next,
      updated_at: new Date(Date.now()).toISOString(),
    },
    { onConflict: "user_id,collection" },
  );
  if (res.error) fail("No se pudo guardar");
}

async function cardsOf(ids: string[]): Promise<Map<string, string>> {
  const out = new Map(ids.map((id) => [id, defaultCard(id)]));
  if (ids.length === 0) return out;
  const res = await db
    .from("user_state")
    .select("user_id,data")
    .eq("collection", PREFS)
    .in("user_id", ids);
  const wanted = new Map<string, string>();
  for (const r of (res.data ?? []) as Row[]) {
    const card = prefsFrom(r["data"]).card;
    if (card) wanted.set(String(r["user_id"]), card);
  }
  if (wanted.size === 0) return out;
  const who = [...wanted.keys()];
  const [bought, saldos] = await Promise.all([
    db
      .from("fp_transactions")
      .select("user_id,activity_id")
      .eq("activity_type", "tienda")
      .eq("status", "canjeada")
      .in("user_id", who),
    db.from("fp_balances").select("user_id,total").in("user_id", who),
  ]);
  const owned = new Set(
    ((bought.data ?? []) as Row[]).map((b) => `${b["user_id"]}:${b["activity_id"]}`),
  );
  const earned = new Map(
    ((saldos.data ?? []) as Row[]).map((b) => [String(b["user_id"]), Number(b["total"] ?? 0)]),
  );
  for (const [id, cardId] of wanted) {
    const card = cardOf(cardId);
    const okCard =
      card.price > 0 ? owned.has(`${id}:${cardId}`) : (earned.get(id) ?? 0) >= card.level;
    if (okCard) out.set(id, cardId);
  }
  return out;
}

type PilotIdentity = IdentidadComunidad & { card: string };

async function identitiesOf(ids: string[]): Promise<Map<string, PilotIdentity>> {
  const map = new Map<string, PilotIdentity>();
  if (ids.length === 0) return map;
  const [cartas, cuentas, comunidad] = await Promise.all([
    cardsOf(ids),
    db
      .from("profiles")
      .select("id,email,nombre:data->>nombre,avatar:data->>avatarPath")
      .in("id", ids),
    db
      .from("fp_community_profiles")
      .select("user_id,folio,callsign,privacidad,privacidad_elegida")
      .in("user_id", ids),
  ]);
  const perfil = new Map<string, Row>();
  ((comunidad.data ?? []) as Row[]).forEach((p) => perfil.set(String(p["user_id"]), p));
  const cuenta = new Map<string, Row>();
  ((cuentas.data ?? []) as Row[]).forEach((c) => cuenta.set(String(c["id"]), c));
  for (const id of ids) {
    const c = cuenta.get(id);
    const p = perfil.get(id);
    const real = String(c?.["nombre"] ?? "").trim();
    const nombre = real || String(c?.["email"] ?? "").split("@")[0] || "";
    const base = identidadPorDefecto(id, nombre);
    const hidden = p?.["privacidad"] === "folio" && p?.["privacidad_elegida"] === true;
    map.set(id, {
      ...base,
      folio: String(p?.["folio"] ?? "") || base.folio,
      callsign: (p?.["callsign"] as string | null) || base.callsign,
      privacidad: p?.["privacidad"] === "nombre" || (!hidden && real) ? "nombre" : "folio",
      avatar: (c?.["avatar"] as string | null) || null,
      card: cartas.get(id) ?? defaultCard(id),
    });
  }
  return map;
}

async function signAvatars(paths: (string | null)[]): Promise<Map<string, string>> {
  const rutas = rutasAvatarPublicas(
    paths.filter((p): p is string => !!p).map((p) => ({ privacidad: "nombre", avatar: p })),
  );
  const out = new Map<string, string>();
  if (rutas.length === 0) return out;
  try {
    const { data } = await db.storage.from("avatars").createSignedUrls(rutas, 3600);
    (data ?? []).forEach((d) => {
      if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
    });
  } catch {
    return out;
  }
  return out;
}

function toIdent(i: PilotIdentity, mmr: number, rp: number, placed = true): Ident {
  const anonimo = i.privacidad !== "nombre";
  const callsign = i.callsign ?? i.folio;
  return {
    mmr,
    rp,
    placed,
    display: anonimo ? callsign : i.nombre || callsign,
    callsign,
    anonimo,
    avatar: anonimo ? null : i.avatar,
    card: i.card,
  };
}

function publicIdent(i: Ident, fotos: Map<string, string>): MpIdentity {
  return {
    display: i.display,
    callsign: i.callsign,
    anonimo: i.anonimo,
    avatarUrl: !i.anonimo && i.avatar ? (fotos.get(i.avatar) ?? null) : null,
    rp: i.rp,
    placed: i.placed !== false,
    card: i.card && isCard(i.card) ? i.card : defaultCard(i.callsign),
  };
}

interface RatingRow {
  mmr: number;
  rp: number;
  peak_rp: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  season: string | null;
  last_day: string | null;
  day_streak: number;
  bonus_day: string | null;
}

const RATING_COLS =
  "mmr,rp,peak_rp,games,wins,losses,draws,streak,season,last_day,day_streak,bonus_day";

function dayStr(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function today(): string {
  return diaMx(new Date(Date.now()));
}

async function ratingOf(userId: string): Promise<RatingRow> {
  const read = () => db.from("mp_ratings").select(RATING_COLS).eq("user_id", userId).maybeSingle();
  let res = await read();
  if (res.error) fail("El multijugador no está disponible por ahora");
  const season = seasonOf(today()).id;
  const found = res.data as Partial<RatingRow> | null;
  if (found && found.season !== season) {
    await db.rpc("mp_roll_season", { p_user: userId, p_season: season });
    res = await read();
  }
  const r = (res.data ?? {}) as Partial<RatingRow>;
  return {
    season: r.season ?? null,
    last_day: dayStr(r.last_day),
    day_streak: Number(r.day_streak ?? 0),
    bonus_day: dayStr(r.bonus_day),
    mmr: Number(r.mmr ?? 0),
    rp: Number(r.rp ?? 0),
    peak_rp: Number(r.peak_rp ?? 0),
    games: Number(r.games ?? 0),
    wins: Number(r.wins ?? 0),
    losses: Number(r.losses ?? 0),
    draws: Number(r.draws ?? 0),
    streak: Number(r.streak ?? 0),
  };
}

interface RankedGame extends PlacementGame {
  id: string;
}

async function rankedGames(userId: string): Promise<RankedGame[]> {
  const res = await db
    .from("mp_players")
    .select("match_id,slot,mp_matches!inner(id,queue,kind,ranked,status,result)")
    .eq("user_id", userId)
    .eq("mp_matches.status", "finished")
    .eq("mp_matches.ranked", true)
    .neq("mp_matches.queue", "quiz:ciaac:full")
    .neq("mp_matches.queue", "quiz:linea:full")
    .order("created_at", { ascending: false })
    .limit(MP_PLACEMENT + 1);
  const out: RankedGame[] = [];
  for (const r of (res.data ?? []) as Row[]) {
    const m = r["mp_matches"] as unknown as MatchRow;
    const slot = Number(r["slot"]) as Slot;
    const side = m.result?.sides[String(slot) as "1" | "2"];
    if (!m.result || !side) continue;
    out.push({
      id: m.id,
      skill: m.kind === "quiz" ? skillFromQuiz(side.ok, side.bad) : skillFromScore(side.score ?? 0),
      outcome: m.result.winner === 0 ? 0.5 : m.result.winner === slot ? 1 : 0,
      quit: m.result.reason !== "score" && m.result.reason !== "time" && m.result.winner !== slot,
    });
  }
  return out;
}

async function placedGames(userId: string, rating: RatingRow): Promise<number> {
  if (rating.peak_rp > 0 || rating.rp > 0) return MP_PLACEMENT;
  return Math.min(MP_PLACEMENT, (await rankedGames(userId)).length);
}

async function duelsToday(userId: string): Promise<number> {
  const day = diaMx(new Date());
  const since = new Date(`${day}T00:00:00-06:00`).toISOString();
  const res = await db
    .from("mp_players")
    .select("match_id,mp_matches!inner(status)", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since)
    .in("mp_matches.status", ["active", "finished"]);
  return Number(res.count ?? 0);
}

const ENGLISH_BANKS: [Exclude<EnglishExerciseId, "atc">, EnglishBank][] = [
  ["completion", COMPLETION_BANK],
  ["definitions", DEFINITIONS_BANK],
  ["grouping", GROUPING_BANK],
  ["spelling", SPELLING_BANK],
];

function englishQuiz(
  total: number,
  tier: number,
  seed: number,
  topic?: string,
): { questions: MpQuestion[]; keys: number[] } {
  const rng = seeded(seed);
  const center = LEVEL_BY_TIER[Math.min(tier, LEVEL_BY_TIER.length - 1)]!;
  const pool: { q: MpQuestion; key: number; dist: number }[] = [];
  for (const [id, bank] of ENGLISH_BANKS) {
    if (topic && id !== topic) continue;
    const instruction = ENGLISH_EXERCISE_MAP[id].instruction;
    for (const item of bank) {
      const head = item.prompt ?? instruction;
      pool.push({
        q: { text: item.stem ? `${head}\n${item.stem}` : head, options: [...item.options] },
        key: item.answer,
        dist: Math.abs(item.level - center),
      });
    }
  }
  const ordered = shuffled(pool, rng).sort((a, b) => a.dist - b.dist);
  const chosen = shuffled(ordered.slice(0, total), rng);
  return { questions: chosen.map((c) => c.q), keys: chosen.map((c) => c.key) };
}

async function bankQuiz(def: MpQueueDef): Promise<{ questions: MpQuestion[]; keys: number[] }> {
  const full = def.size === "full";
  const dist =
    def.bank === "ciaac" && def.topic
      ? { [def.topic]: def.total }
      : def.bank === "ciaac" && full
        ? Object.fromEntries(MATERIAS_DEF.map((m) => [m.slug, m.simTotal]))
        : null;
  const figures = def.bank === "linea" && def.topic === B737_DIC_2026;
  const res = await db.rpc("mp_pick_questions", {
    p_bank: def.bank,
    p_limit: def.total + (figures ? 6 : 0),
    p_fuentes: def.bank === "linea" ? (def.topic ? [def.topic] : [...LA_FUENTES]) : null,
    p_dist: dist,
  });
  let rows = (ok(res, "No se pudo preparar el cuestionario") ?? []) as Row[];
  if (figures && rows.length) {
    const full = await db
      .from("content")
      .select("id,data")
      .in(
        "id",
        rows.map((r) => String(r["id"])),
      );
    const blocked = new Set(
      ((full.data ?? []) as Row[])
        .filter((r) => {
          const ev = (r["data"] as { b737Evidence?: { assetsBeforeAnswer?: unknown } } | null)
            ?.b737Evidence;
          return Array.isArray(ev?.assetsBeforeAnswer) && ev.assetsBeforeAnswer.length > 0;
        })
        .map((r) => String(r["id"])),
    );
    rows = rows.filter((r) => !blocked.has(String(r["id"]))).slice(0, def.total);
  }
  const questions: MpQuestion[] = [];
  const keys: number[] = [];
  for (const r of rows) {
    const options = Array.isArray(r["options"]) ? (r["options"] as unknown[]).map(String) : [];
    const key = Number(r["correctIndex"]);
    if (options.length < 2 || !(key >= 0 && key < options.length)) continue;
    questions.push({ text: String(r["text"] ?? ""), options });
    keys.push(key);
  }
  return { questions, keys };
}

interface Content {
  config: MatchRow["config"];
  questions: MpQuestion[];
  keys: number[];
  capMs: number;
  estSec: number;
}

async function buildContent(def: MpQueueDef, rp: number, seed: number): Promise<Content> {
  const tier = rankFromRp(rp).tierIndex;
  if (def.kind === "score") {
    const rng = seeded(seed);
    const drawn = AON_EXERCISES[Math.floor(rng() * AON_EXERCISES.length)]!;
    const ex = AON_EXERCISES.find((e) => e.id === def.topic) ?? drawn;
    const estSec = AON_EST_SEC[ex.id] ?? 150;
    const capSec = Math.round(estSec * 2.5 + 90);
    const aon: MpAonConfig = {
      exercise: ex.id,
      level: aonLevel(tier),
      seed: seed >>> 0,
      capSec,
      estSec,
    };
    return { config: { aon }, questions: [], keys: [], capMs: capSec * 1000, estSec };
  }
  const quiz =
    def.bank === "ingles" ? englishQuiz(def.total, tier, seed, def.topic) : await bankQuiz(def);
  if (quiz.questions.length < Math.min(10, def.total))
    fail("No hay preguntas suficientes para este duelo");
  const total = quiz.questions.length;
  return {
    config: { total },
    questions: quiz.questions,
    keys: quiz.keys,
    capMs: total * (MP_QUESTION_MS + 3000) + 120000,
    estSec: 0,
  };
}

function freshState(kind: "quiz" | "score", start: number): DuelPlayer | ScoreState {
  if (kind === "quiz") return newDuelPlayer(start);
  return { done: null, score: null, sec: null, quit: false, seen: 0 };
}

async function recentRivals(userId: string): Promise<Set<string>> {
  const mine = await db
    .from("mp_players")
    .select("match_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(4);
  const ids = ((mine.data ?? []) as Row[]).map((r) => String(r["match_id"]));
  if (ids.length === 0) return new Set();
  const res = await db.from("mp_players").select("ident").eq("slot", 2).in("match_id", ids);
  return new Set(
    ((res.data ?? []) as Row[])
      .map((r) => (r["ident"] as Ident | null)?.ref)
      .filter((v): v is string => !!v),
  );
}

async function openRanked(
  def: MpQueueDef,
  userId: string,
  oppId: string | null,
): Promise<string | null> {
  const seed = rnd32();
  const mine = await ratingOf(userId);
  const start = Date.now() + MP_PRESTART_MS;
  let i1: Ident;
  let i2: Ident;
  let brain: BotBrain | BotScorePlan | null = null;
  const s1 = freshState(def.kind, start);
  const s2 = freshState(def.kind, start);
  let content: Content;
  const minePlaced = (await placedGames(userId, mine)) >= MP_PLACEMENT;
  if (oppId) {
    const [theirs, ids] = await Promise.all([ratingOf(oppId), identitiesOf([userId, oppId])]);
    const theirsPlaced = (await placedGames(oppId, theirs)) >= MP_PLACEMENT;
    i1 = toIdent(ids.get(userId)!, mine.mmr, mine.rp, minePlaced);
    i2 = toIdent(ids.get(oppId)!, theirs.mmr, theirs.rp, theirsPlaced);
    content = await buildContent(def, Math.round((mine.rp + theirs.rp) / 2), seed);
  } else {
    const [ids, recent] = await Promise.all([identitiesOf([userId]), recentRivals(userId)]);
    const profile = botProfile(seed, mine.mmr, mine.rp);
    const rival = rosterRival(
      minePlaced ? mine.rp : profile.mmr,
      seed,
      recent,
      today(),
      Date.now(),
    );
    i1 = toIdent(ids.get(userId)!, mine.mmr, mine.rp, minePlaced);
    i2 = {
      mmr: profile.mmr,
      rp: rival.rp,
      placed: true,
      display: rival.callsign,
      callsign: rival.callsign,
      anonimo: true,
      avatar: null,
      card: rival.card,
      ref: rival.user_id,
    };
    content = await buildContent(def, mine.rp, seed);
    brain =
      def.kind === "quiz"
        ? newBotBrain(
            seed,
            profile.mmr,
            s2 as DuelPlayer,
            content.questions.map((q) => q.text.length + q.options.join("").length),
          )
        : botScorePlan(seed, profile.mmr, start, content.estSec);
  }
  const res = await db.rpc("mp_open_match", {
    p_queue: def.key,
    p_kind: def.kind,
    p_u1: userId,
    p_u2: oppId,
    p_start_ms: start,
    p_cap_ms: content.capMs,
    p_config: content.config,
    p_questions: content.questions,
    p_keys: content.keys,
    p_i1: i1,
    p_i2: i2,
    p_s1: s1,
    p_s2: s2,
    p_brain: brain,
  });
  const out = ok(res, "No se pudo crear la partida") as { match?: string } | null;
  return out?.match ?? null;
}

function quickPick(): MpQueueDef {
  const roll = (n: number) => rnd32() % n;
  const key =
    roll(2) === 0
      ? aonQueueKey(MP_AON_EXERCISES[roll(MP_AON_EXERCISES.length)]!.id)
      : quizQueueKey(
          MP_BANKS[roll(MP_BANKS.length)]!.id,
          (["10", "20", "30"] as MpSize[])[roll(3)]!,
        );
  return queueDef(key)!;
}

async function moveQueue(userId: string, from: string, to: string): Promise<boolean> {
  const res = await db
    .from("mp_queue")
    .update({ queue: to })
    .eq("user_id", userId)
    .eq("queue", from)
    .select("user_id");
  return !res.error && ((res.data ?? []) as Row[]).length === 1;
}

async function crossPair(
  userId: string,
  def: MpQueueDef,
  mmr: number,
  waitedMs: number,
): Promise<string | null> {
  const quick = def.key === MP_QUICK_QUEUE;
  if (!quick && !rankedQueue(def.key)) return null;
  const base = db
    .from("mp_queue")
    .select("user_id,queue,mmr,enqueued_at")
    .neq("user_id", userId)
    .gt("seen_at", new Date(Date.now() - 6000).toISOString());
  const res = await (
    quick ? base.neq("queue", MP_QUICK_QUEUE) : base.eq("queue", MP_QUICK_QUEUE)
  ).limit(60);
  const now = Date.now();
  const options = ((res.data ?? []) as Row[])
    .map((q) => ({
      id: String(q["user_id"]),
      def: queueDef(String(q["queue"])),
      gap: Math.abs(Number(q["mmr"] ?? 0) - mmr),
      waited: Math.max(waitedMs, now - ms(q["enqueued_at"])) / 1000,
    }))
    .filter((q) => q.def && (!quick || rankedQueue(q.def.key)) && q.gap <= 150 + 30 * q.waited)
    .sort((a, b) => a.gap - b.gap);
  const opp = options[0];
  if (!opp) return null;
  const target = quick ? opp.def! : def;
  const mover = quick ? userId : opp.id;
  if (!(await moveQueue(mover, MP_QUICK_QUEUE, target.key))) return null;
  const id = await openRanked(target, userId, opp.id);
  if (!id) await moveQueue(mover, target.key, MP_QUICK_QUEUE);
  return id;
}

export interface QueueTick {
  state: "searching" | "matched" | "locked";
  matchId: string | null;
  waitedMs: number;
}

export async function queueTick(userId: string, key: string, paid: boolean): Promise<QueueTick> {
  const def = queueDef(key) ?? fail("Modo no disponible");
  const rating = await ratingOf(userId);
  const res = await db.rpc("mp_matchmake", {
    p_user: userId,
    p_queue: def.key,
    p_mmr: rating.mmr,
    p_bot_ms: Math.floor(Math.random() * 10000),
  });
  const r = ok(res, "No se pudo buscar rival") as {
    state: "matched" | "pair" | "wait";
    match?: string;
    opponent?: string;
    bot?: boolean;
    waited?: number;
  };
  const waitedMs = Math.round(Number(r.waited ?? 0) * 1000);
  if (r.state === "matched") return { state: "matched", matchId: r.match ?? null, waitedMs };
  if (!paid && (await duelsToday(userId)) >= MP_BASICA_DUELS_PER_DAY) {
    await db.from("mp_queue").delete().eq("user_id", userId);
    return { state: "locked", matchId: null, waitedMs: 0 };
  }
  const quick = def.key === MP_QUICK_QUEUE;
  if (r.state === "pair" && r.opponent) {
    const pick = quick ? quickPick() : def;
    if (quick) {
      const both = [
        await moveQueue(userId, MP_QUICK_QUEUE, pick.key),
        await moveQueue(r.opponent, MP_QUICK_QUEUE, pick.key),
      ];
      if (!both[0] || !both[1]) {
        if (both[0]) await moveQueue(userId, pick.key, MP_QUICK_QUEUE);
        if (both[1]) await moveQueue(r.opponent, pick.key, MP_QUICK_QUEUE);
        return { state: "searching", matchId: null, waitedMs };
      }
    }
    const id = await openRanked(pick, userId, r.opponent);
    if (id) return { state: "matched", matchId: id, waitedMs };
    if (quick) {
      await moveQueue(userId, pick.key, MP_QUICK_QUEUE);
      await moveQueue(r.opponent, pick.key, MP_QUICK_QUEUE);
    }
  } else if (r.state === "wait") {
    const crossed = await crossPair(userId, def, rating.mmr, waitedMs);
    if (crossed) return { state: "matched", matchId: crossed, waitedMs };
    let bot = r.bot === true;
    if (!bot && waitedMs >= MP_REAL_SEARCH_MS) {
      const row = await db
        .from("mp_queue")
        .select("enqueued_at,bot_at")
        .eq("user_id", userId)
        .maybeSingle();
      const q = row.data as { enqueued_at?: unknown; bot_at?: unknown } | null;
      const extra = q ? ms(q.bot_at) - ms(q.enqueued_at) - 60000 : 0;
      bot = waitedMs >= MP_REAL_SEARCH_MS + Math.max(0, Math.min(10000, extra));
    }
    if (bot) {
      const pick = quick ? quickPick() : def;
      if (quick && !(await moveQueue(userId, MP_QUICK_QUEUE, pick.key)))
        return { state: "searching", matchId: null, waitedMs };
      const id = await openRanked(pick, userId, null);
      if (id) return { state: "matched", matchId: id, waitedMs };
      if (quick) await moveQueue(userId, pick.key, MP_QUICK_QUEUE);
    }
  }
  return { state: "searching", matchId: null, waitedMs };
}

export async function leaveQueue(userId: string): Promise<void> {
  await db.from("mp_queue").delete().eq("user_id", userId);
}

export async function createLobby(
  userId: string,
  key: string,
  paid: boolean,
): Promise<{ matchId: string; code: string } | { locked: true }> {
  const def = queueDef(key) ?? fail("Modo no disponible");
  if (def.key === MP_QUICK_QUEUE) fail("Elige un modo para la sala");
  if (!paid && (await duelsToday(userId)) >= MP_BASICA_DUELS_PER_DAY) return { locked: true };
  const [rating, ids] = await Promise.all([ratingOf(userId), identitiesOf([userId])]);
  const ident = toIdent(
    ids.get(userId)!,
    rating.mmr,
    rating.rp,
    (await placedGames(userId, rating)) >= MP_PLACEMENT,
  );
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const code = [...bytes].map((b) => CODE_ABC[b % CODE_ABC.length]).join("");
    const res = await db.rpc("mp_open_lobby", {
      p_user: userId,
      p_queue: def.key,
      p_kind: def.kind,
      p_code: code,
      p_ident: ident,
    });
    if (res.error?.code === "23505") continue;
    const id = ok(res, "No se pudo crear la sala") as string | null;
    if (!id) fail("Ya tienes una partida en curso");
    return { matchId: id, code };
  }
  return fail("No se pudo crear la sala");
}

export async function joinLobby(
  userId: string,
  codeRaw: string,
  paid: boolean,
): Promise<{ matchId: string } | { locked: true }> {
  const code = codeRaw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) fail("Código inválido");
  if (!paid && (await duelsToday(userId)) >= MP_BASICA_DUELS_PER_DAY) return { locked: true };
  const found = await db
    .from("mp_matches")
    .select("id,queue,kind")
    .eq("code", code)
    .eq("status", "lobby")
    .maybeSingle();
  const m = found.data as { id: string; queue: string; kind: "quiz" | "score" } | null;
  if (!m) fail("No encontramos esa sala. Revisa el código.");
  if (isRoyale(m.queue)) return joinRoyale(userId, m, code);
  const def = queueDef(m.queue) ?? fail("Modo no disponible");
  const host = await db
    .from("mp_players")
    .select("user_id,ident")
    .eq("match_id", m.id)
    .eq("slot", 1)
    .maybeSingle();
  const hostRow = host.data as { user_id: string; ident: Ident } | null;
  if (!hostRow) fail("La sala ya no está disponible");
  if (hostRow.user_id === userId) fail("Esa es tu propia sala: comparte el código con tu rival.");
  const [rating, ids] = await Promise.all([ratingOf(userId), identitiesOf([userId])]);
  const i2 = toIdent(
    ids.get(userId)!,
    rating.mmr,
    rating.rp,
    (await placedGames(userId, rating)) >= MP_PLACEMENT,
  );
  const start = Date.now() + MP_PRESTART_MS;
  const content = await buildContent(def, Math.round((rating.rp + hostRow.ident.rp) / 2), rnd32());
  const res = await db.rpc("mp_join_lobby", {
    p_match: m.id,
    p_user: userId,
    p_start_ms: start,
    p_cap_ms: content.capMs,
    p_config: content.config,
    p_questions: content.questions,
    p_keys: content.keys,
    p_i2: i2,
    p_s1: freshState(def.kind, start),
    p_s2: freshState(def.kind, start),
  });
  const out = ok(res, "No se pudo entrar a la sala") as { match?: string } | null;
  if (!out?.match) fail("La sala ya no está disponible");
  return { matchId: out.match };
}

export async function cancelLobby(userId: string, matchId: string): Promise<void> {
  const host = await db
    .from("mp_players")
    .select("user_id")
    .eq("match_id", matchId)
    .eq("slot", 1)
    .maybeSingle();
  if ((host.data as { user_id?: string } | null)?.user_id !== userId) return;
  await db
    .from("mp_matches")
    .update({ status: "cancelled", finished_at: new Date().toISOString() })
    .eq("id", matchId)
    .eq("status", "lobby");
}

interface Loaded {
  m: MatchRow;
  me: PlayerRow;
  opp: PlayerRow | null;
}

async function load(matchId: string, userId: string): Promise<Loaded> {
  const [mRes, pRes] = await Promise.all([
    db
      .from("mp_matches")
      .select("id,queue,kind,ranked,status,code,config,starts_at,deadline,result")
      .eq("id", matchId)
      .maybeSingle(),
    db
      .from("mp_players")
      .select("match_id,slot,user_id,ident,state,brain,rev")
      .eq("match_id", matchId),
  ]);
  const m = mRes.data as MatchRow | null;
  const players = (pRes.data ?? []) as PlayerRow[];
  const me = players.find((p) => p.user_id === userId);
  if (!m || !me) fail("Partida no encontrada");
  m.ranked = m.ranked && rankedQueue(m.queue);
  return { m, me, opp: players.find((p) => p.slot !== me.slot) ?? null };
}

function resultFor(m: MatchRow, slot: Slot): MpResult | null {
  const r = m.result;
  if (!r) return null;
  if (r.royale) {
    const seat = r.royale.seat;
    const st = r.royale.standings;
    const mine = st.find((x) => x.seat === seat);
    const none: MpResultSide = { ok: 0, bad: 0, ms: 0, score: null, best: 0 };
    return {
      outcome: mine?.place === 1 ? "win" : "loss",
      reason: mine?.quit ? "forfeit" : "score",
      ranked: false,
      me: { ...none, ok: mine?.ok ?? 0, ms: mine?.ms ?? 0 },
      opp: none,
      rpBefore: 0,
      rpAfter: 0,
      dRr: 0,
      bonus: 0,
      fp: 0,
      placement: null,
      royale: {
        place: mine?.place ?? st.length,
        standings: st.map((x) => ({ ...x, me: x.seat === seat })),
      },
    };
  }
  const mine = r.sides[String(slot) as "1" | "2"];
  const theirs = r.sides[String(slot === 1 ? 2 : 1) as "1" | "2"];
  const side = (s: StoredSide): MpResultSide => ({
    ok: s.ok,
    bad: s.bad,
    ms: s.ms,
    score: s.score,
    best: s.best,
  });
  return {
    outcome: r.winner === 0 ? "draw" : r.winner === slot ? "win" : "loss",
    reason: r.reason,
    ranked: m.ranked,
    me: side(mine),
    opp: side(theirs),
    rpBefore: mine.rpBefore,
    rpAfter: mine.rpAfter,
    dRr: mine.dRr,
    bonus: mine.bonus ?? 0,
    fp: mine.fp ?? 0,
    placement: mine.placement ? { played: mine.placement, total: MP_PLACEMENT } : null,
  };
}

function scoreView(s: ScoreState, reveal: boolean, progress = 0): MpScoreView {
  const done = s.done !== null || s.quit;
  return {
    done,
    score: reveal ? s.score : null,
    sec: reveal ? s.sec : null,
    progress: done ? 1 : Math.max(0, Math.min(0.97, progress)),
  };
}

async function eventsOf(matchId: string): Promise<MpEvent[]> {
  const res = await db
    .from("mp_events")
    .select("id,from_slot,to_slot,power,outcome")
    .eq("match_id", matchId)
    .order("id", { ascending: false })
    .limit(24);
  return ((res.data ?? []) as Row[])
    .map((e) => ({
      id: Number(e["id"]),
      from: Number(e["from_slot"]) as Slot,
      to: Number(e["to_slot"]) as Slot,
      power: String(e["power"]) as MpPowerId,
      outcome: String(e["outcome"]) as MpEvent["outcome"],
    }))
    .reverse();
}

function idleSync(m: MatchRow, slot: Slot, now: number): MpSync {
  return {
    now,
    status: m.status,
    startsAt: m.starts_at ? Date.parse(m.starts_at) : 0,
    joined: m.status !== "lobby",
    duel: null,
    score: null,
    events: [],
    result: resultFor(m, slot),
  };
}

async function saveState(p: PlayerRow, state: unknown, brain?: unknown): Promise<boolean> {
  const patch: Row = { state, rev: p.rev + 1 };
  if (brain !== undefined) patch["brain"] = brain;
  const res = await db
    .from("mp_players")
    .update(patch)
    .eq("match_id", p.match_id)
    .eq("slot", p.slot)
    .eq("rev", p.rev)
    .select("rev");
  return !res.error && ((res.data ?? []) as Row[]).length === 1;
}

function sideOf(kind: "quiz" | "score", s: DuelPlayer | ScoreState): MpResultSide {
  if (kind === "quiz") {
    const d = s as DuelPlayer;
    return { ok: d.ok, bad: d.bad, ms: d.ms, score: null, best: d.best };
  }
  const sc = s as ScoreState;
  return { ok: 0, bad: 0, ms: (sc.sec ?? 0) * 1000, score: sc.score ?? 0, best: 0 };
}

async function finalize(
  ctx: Loaded,
  states: Record<"1" | "2", DuelPlayer | ScoreState>,
  winner: 0 | 1 | 2,
  reason: MpResult["reason"],
  margin: number,
): Promise<void> {
  const players: Record<"1" | "2", PlayerRow> =
    ctx.me.slot === 1 ? { "1": ctx.me, "2": ctx.opp! } : { "1": ctx.opp!, "2": ctx.me };
  const ratings: Row[] = [];
  const sides = {} as Record<"1" | "2", StoredSide>;
  const day = today();
  const season = seasonOf(day).id;
  const daily = new Map<string, { last: string | null; days: number; bonus: string | null }>();
  const humans = [players["1"].user_id, players["2"].user_id].filter((u): u is string => !!u);
  if (ctx.m.ranked && humans.length) {
    const res = await db
      .from("mp_ratings")
      .select("user_id,last_day,day_streak,bonus_day")
      .in("user_id", humans);
    for (const r of (res.data ?? []) as Row[]) {
      daily.set(String(r["user_id"]), {
        last: dayStr(r["last_day"]),
        days: Number(r["day_streak"] ?? 0),
        bonus: dayStr(r["bonus_day"]),
      });
    }
  }
  const paidToday = new Map<string, number>();
  if (ctx.m.ranked) {
    const since = new Date(`${day}T00:00:00-06:00`).toISOString();
    for (const u of humans) {
      const res = await db
        .from("fp_transactions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", u)
        .eq("activity_type", "multijugador")
        .gte("occurred_at", since);
      paidToday.set(u, Number(res.count ?? 0));
    }
  }
  for (const key of ["1", "2"] as const) {
    const p = players[key];
    const other = players[key === "1" ? "2" : "1"];
    const slot = Number(key) as Slot;
    const outcome = winner === 0 ? 0.5 : winner === slot ? 1 : 0;
    const side = sideOf(ctx.m.kind, states[key]);
    let change = ctx.m.ranked
      ? applyResult(
          { mmr: p.ident.mmr, rp: p.ident.rp },
          other.ident.mmr,
          outcome,
          margin,
          mpStake(ctx.m.queue),
        )
      : { mmr: p.ident.mmr, rp: p.ident.rp, dMmr: 0, dRr: 0 };
    let placement = 0;
    if (ctx.m.ranked && p.user_id && p.ident.placed !== true) {
      const prior = (await rankedGames(p.user_id)).filter((g) => g.id !== ctx.m.id);
      if (prior.length < MP_PLACEMENT) {
        placement = prior.length + 1;
        const quit = states[key].quit === true;
        const games: PlacementGame[] = [
          ...prior.slice(0, MP_PLACEMENT - 1),
          {
            skill:
              ctx.m.kind === "quiz"
                ? skillFromQuiz(side.ok, side.bad)
                : skillFromScore(side.score ?? 0),
            outcome,
            quit,
          },
        ];
        const mmr = placementMmr(games);
        const rp = placement >= MP_PLACEMENT ? placementRp(mmr) : p.ident.rp;
        change = { mmr, rp, dMmr: mmr - p.ident.mmr, dRr: rp - p.ident.rp };
      }
    }
    const d = p.user_id ? daily.get(p.user_id) : undefined;
    const bonus =
      ctx.m.ranked && p.user_id && outcome === 1 && d?.bonus !== day && placement === 0
        ? dailyBonus(nextDays(d?.last ?? null, d?.days ?? 0, day))
        : 0;
    const total = Number(ctx.m.config.total ?? 0);
    const share =
      ctx.m.kind === "quiz"
        ? total > 0
          ? (side.ok + side.bad) / total
          : 0
        : (side.score ?? 0) > 0
          ? 1
          : 0;
    const early = reason === "score" && outcome === 1 && share >= 0.5;
    const fp =
      ctx.m.ranked && p.user_id && (paidToday.get(p.user_id) ?? 0) < MP_FP_DAILY
        ? rankedFp(
            ctx.m.queue,
            outcome === 1 ? "win" : outcome === 0 ? "loss" : "draw",
            early ? 1 : share,
            states[key].quit === true,
          )
        : 0;
    sides[key] = {
      ...side,
      fp,
      rpBefore: p.ident.rp,
      rpAfter: change.rp + bonus,
      dRr: change.dRr + bonus,
      bonus,
      placement: placement || undefined,
    };
    if (ctx.m.ranked && p.user_id) {
      ratings.push({
        user: p.user_id,
        day,
        season,
        bonus,
        d_mmr: change.dMmr,
        d_rp: change.dRr,
        outcome: outcome === 1 ? "win" : outcome === 0 ? "loss" : "draw",
      });
    }
  }
  const result: StoredResult = { winner, reason, sides };
  const res = await db.rpc("mp_finish", {
    p_match: ctx.m.id,
    p_result: result,
    p_ratings: ratings,
  });
  if (!res.error && res.data === true) {
    ctx.m.status = "finished";
    ctx.m.result = result;
    for (const key of ["1", "2"] as const) {
      const user = players[key].user_id;
      const fp = sides[key].fp ?? 0;
      if (user && fp > 0) await payFp(user, ctx.m, sides[key], fp, winner === Number(key));
    }
  }
}

async function payFp(
  userId: string,
  m: MatchRow,
  side: StoredSide,
  amount: number,
  won: boolean,
): Promise<void> {
  const def = queueDef(m.queue);
  const program =
    def?.bank === "ciaac" ? "CIAAC" : def?.bank === "linea" ? "LINEA_AEREA" : "GENERAL";
  try {
    const res = await db.from("fp_transactions").insert({
      user_id: userId,
      event_key: `mp:${m.id}`,
      rule_key: "mp_ranked",
      kind: "base",
      amount,
      program,
      activity_type: "multijugador",
      activity_id: m.id,
      activity_label: won ? "Victoria en ranked" : "Partida ranked",
      detail: `${def?.title ?? m.queue} · ${m.kind === "quiz" ? `${side.ok} aciertos` : `${side.score ?? 0} puntos`}`,
      status: "procesada",
      occurred_at: new Date(Date.now()).toISOString(),
    });
    if (!res.error) await db.rpc("fp_reconcile_balance", { p_user: userId });
  } catch (error) {
    console.error("[Multijugador] No se pudieron pagar los FlightPoints", error);
  }
}

async function stepQuiz(
  ctx: Loaded,
  action: MpAction,
  now: number,
): Promise<MpSync | MpAnswerReply | null> {
  const total = Number(ctx.m.config.total ?? 0);
  const opp = ctx.opp!;
  const mySlot = ctx.me.slot;
  const oppSlot = opp.slot;
  const me = ctx.me.state as DuelPlayer;
  const them = opp.state as DuelPlayer;
  const botOpp = opp.user_id === null;
  const before = JSON.stringify({ ...me, seen: 0 });
  const botBefore = botOpp ? JSON.stringify([them, opp.brain]) : "";
  const prevSeen = me.seen;

  const events = await eventsOf(ctx.m.id);
  settle(me, now, total);
  const settled: { id: number; outcome: "hit" | "blocked" }[] = [];
  for (const e of events) {
    if (e.to === mySlot && e.from !== mySlot && e.outcome === "pending") {
      const outcome = receive(me, e.power, now, total);
      e.outcome = outcome;
      settled.push({ id: e.id, outcome });
    }
  }
  const fresh: { from_slot: Slot; to_slot: Slot; power: MpPowerId; outcome: string }[] = [];
  if (botOpp) {
    const turn = botAdvance(them, opp.brain as BotBrain, now, total);
    if (turn.shielded)
      fresh.push({ from_slot: oppSlot, to_slot: oppSlot, power: "escudo", outcome: "hit" });
    for (const id of turn.fired) {
      fresh.push({
        from_slot: oppSlot,
        to_slot: mySlot,
        power: id,
        outcome: receive(me, id, now, total),
      });
    }
  }

  let reply: Omit<MpAnswerReply, "sync"> | null = null;
  if (action.t === "answer") {
    const keysRes = await db
      .from("mp_content")
      .select("keys")
      .eq("match_id", ctx.m.id)
      .maybeSingle();
    const keys = ((keysRes.data as { keys?: number[] } | null)?.keys ?? []) as number[];
    const key = Number(keys[action.idx] ?? -1);
    const correct = action.choice < 0 ? null : action.choice === key;
    const out = answer(me, action.idx, correct, now, total);
    if (botOpp && out.accepted) botPace(opp.brain as BotBrain, me, them, total);
    reply = {
      accepted: out.accepted,
      correct: out.accepted && correct === true,
      correctIndex: out.accepted ? key : -1,
      earned: out.earned,
    };
  } else if (action.t === "power" && MP_POWERS[action.power] && spend(me, action.power)) {
    if (action.power === "escudo") {
      fresh.push({ from_slot: mySlot, to_slot: mySlot, power: "escudo", outcome: "hit" });
    } else if (botOpp) {
      const idxBefore = them.idx;
      const outcome = receive(them, action.power, now, total);
      if (them.idx !== idxBefore) botReplan(them, opp.brain as BotBrain, true);
      fresh.push({ from_slot: mySlot, to_slot: oppSlot, power: action.power, outcome });
    } else {
      fresh.push({ from_slot: mySlot, to_slot: oppSlot, power: action.power, outcome: "pending" });
    }
  } else if (action.t === "forfeit") {
    me.quit = true;
  }

  let theirs = them;
  let abandoned = false;
  if (!botOpp) {
    theirs = cloneDuel(them);
    settle(theirs, now, total);
    const last = Math.max(them.seen, Date.parse(ctx.m.starts_at ?? "") || 0);
    if (theirs.done === null && !theirs.quit && now - last > MP_ABANDON_MS) {
      theirs.quit = true;
      abandoned = true;
    }
  }
  if (theirs.done !== null && !theirs.quit) rush(me, now);
  if (botOpp && me.done !== null && !me.quit) {
    rush(them, now);
    botSprint(them, opp.brain as BotBrain, now, total);
  }
  me.seen = now;

  const changed = JSON.stringify({ ...me, seen: 0 }) !== before;
  if (changed || now - prevSeen > 8000) {
    if (!(await saveState(ctx.me, me))) return null;
  }
  if (botOpp && JSON.stringify([them, opp.brain]) !== botBefore) {
    await saveState(opp, them, opp.brain);
  }
  for (const s of settled) {
    await db.from("mp_events").update({ outcome: s.outcome }).eq("id", s.id);
  }
  let shown = events;
  if (fresh.length) {
    await db.from("mp_events").insert(fresh.map((f) => ({ match_id: ctx.m.id, ...f })));
    shown = await eventsOf(ctx.m.id);
  }

  const meOver = me.done !== null || me.quit;
  const themOver = theirs.done !== null || theirs.quit;
  const a = mySlot === 1 ? me : theirs;
  const b = mySlot === 1 ? theirs : me;
  if (me.quit || theirs.quit || (meOver && themOver) || clinched(a, b, total)) {
    const d = decideDuel(a, b, total);
    await finalize(ctx, { "1": a, "2": b }, d.winner, abandoned ? "abandon" : d.reason, d.margin);
  }

  const sync: MpSync = {
    now,
    status: ctx.m.status,
    startsAt: Date.parse(ctx.m.starts_at ?? "") || 0,
    joined: true,
    duel: { me: duelView(me, now), opp: duelView(theirs, now) },
    score: null,
    events: shown,
    result: resultFor(ctx.m, mySlot),
  };
  return reply ? { ...reply, sync } : sync;
}

async function stepScore(ctx: Loaded, action: MpAction, now: number): Promise<MpSync | null> {
  const opp = ctx.opp!;
  const mySlot = ctx.me.slot;
  const me = ctx.me.state as ScoreState;
  const them = { ...(opp.state as ScoreState) };
  const botOpp = opp.user_id === null;
  const startsAt = Date.parse(ctx.m.starts_at ?? "") || 0;
  const deadline = Date.parse(ctx.m.deadline ?? "") || startsAt + 600000;
  const before = JSON.stringify({ ...me, seen: 0 });
  const prevSeen = me.seen;

  if (action.t === "score" && me.done === null && !me.quit && now >= startsAt + 4000) {
    me.done = now;
    me.score = Math.max(0, Math.min(100, Math.round(action.score)));
    me.sec = Math.max(0, Math.min(7200, Math.round(action.sec)));
  } else if (action.t === "forfeit") {
    me.quit = true;
  }

  let botDirty = false;
  let abandoned = false;
  let planDirty = false;
  const est = Math.max(30, Number(ctx.m.config.aon?.estSec ?? 150)) * 1000;
  let theirProgress = (now - startsAt) / est;
  if (botOpp) {
    const plan = opp.brain as BotScorePlan;
    if (them.done === null && me.done !== null && !me.quit) {
      const cap = me.done + 5000 + (Math.abs(plan.score * 7919 + plan.sec * 104729) % 20000);
      if (plan.finishAt > cap) {
        plan.finishAt = cap;
        plan.sec = Math.max(20, Math.round((cap - startsAt) / 1000) - 6);
        planDirty = true;
      }
    }
    theirProgress = (now - startsAt) / Math.max(1000, plan.finishAt - startsAt);
    if (them.done === null && plan.finishAt <= now) {
      them.done = plan.finishAt;
      them.score = plan.score;
      them.sec = plan.sec;
      botDirty = true;
    }
  } else if (
    them.done === null &&
    !them.quit &&
    now - Math.max(them.seen, startsAt) > SCORE_ABANDON_MS
  ) {
    them.quit = true;
    abandoned = true;
  }
  const late = now > deadline;
  if (late) {
    if (me.done === null && !me.quit) {
      me.done = deadline;
      me.score = 0;
      me.sec = Math.round((deadline - startsAt) / 1000);
    }
    if (them.done === null && !them.quit) {
      them.done = deadline;
      them.score = 0;
      them.sec = Math.round((deadline - startsAt) / 1000);
    }
  }
  me.seen = now;

  if (JSON.stringify({ ...me, seen: 0 }) !== before || now - prevSeen > 8000) {
    if (!(await saveState(ctx.me, me))) return null;
  }
  if (botDirty || planDirty) await saveState(opp, them, opp.brain);

  const meOver = me.done !== null || me.quit;
  const themOver = them.done !== null || them.quit;
  if (me.quit || them.quit || (meOver && themOver)) {
    const a = mySlot === 1 ? me : them;
    const b = mySlot === 1 ? them : me;
    let winner: 0 | 1 | 2 = 0;
    let reason: MpResult["reason"] = "score";
    if (a.quit !== b.quit) {
      winner = a.quit ? 2 : 1;
      reason = abandoned ? "abandon" : "forfeit";
    } else if (!a.quit) {
      const sa = a.score ?? 0;
      const sb = b.score ?? 0;
      if (sa !== sb) winner = sa > sb ? 1 : 2;
      else if ((a.sec ?? 0) !== (b.sec ?? 0)) {
        winner = (a.sec ?? 0) < (b.sec ?? 0) ? 1 : 2;
        reason = "time";
      }
    }
    await finalize(
      ctx,
      { "1": a, "2": b },
      winner,
      reason,
      Math.abs((a.score ?? 0) - (b.score ?? 0)) / 100,
    );
  }

  const reveal = ctx.m.status === "finished";
  return {
    now,
    status: ctx.m.status,
    startsAt,
    joined: true,
    duel: null,
    score: {
      me: scoreView(me, true, (now - startsAt) / est),
      opp: scoreView(them, reveal, theirProgress),
      deadline,
    },
    events: [],
    result: resultFor(ctx.m, mySlot),
  };
}

export async function runMatch(
  userId: string,
  matchId: string,
  action: MpAction,
): Promise<MpSync | MpAnswerReply> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const ctx = await load(matchId, userId);
    const now = Date.now();
    if (isRoyale(ctx.m.queue)) {
      const r = await royaleStep(ctx, action, now);
      if (r) return r;
      continue;
    }
    if (ctx.m.status !== "active" || !ctx.opp) return idleSync(ctx.m, ctx.me.slot, now);
    const startsAt = Date.parse(ctx.m.starts_at ?? "") || 0;
    if (now < startsAt && action.t !== "forfeit") {
      const base = idleSync(ctx.m, ctx.me.slot, now);
      if (ctx.m.kind === "quiz") {
        base.duel = {
          me: duelView(ctx.me.state as DuelPlayer, now),
          opp: duelView(ctx.opp.state as DuelPlayer, now),
        };
      } else {
        base.score = {
          me: scoreView(ctx.me.state as ScoreState, true),
          opp: scoreView(ctx.opp.state as ScoreState, false),
          deadline: Date.parse(ctx.m.deadline ?? "") || startsAt + 600000,
        };
      }
      return base;
    }
    const out =
      ctx.m.kind === "quiz" ? await stepQuiz(ctx, action, now) : await stepScore(ctx, action, now);
    if (out) return out;
  }
  return fail("La partida está ocupada, intenta de nuevo");
}

function ms(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  return v ? Date.parse(String(v)) || 0 : 0;
}

interface RoomMember {
  m: MatchRow;
  p: PlayerRow;
}

async function roomOf(m: MatchRow): Promise<RoomMember[]> {
  const res = await db
    .from("mp_matches")
    .select("id,queue,kind,ranked,status,code,config,starts_at,deadline,result,created_at")
    .eq("queue", m.queue)
    .in("status", m.status === "lobby" ? ["lobby"] : ["active", "finished"])
    .order("created_at", { ascending: true })
    .limit(24);
  let rows = (res.data ?? []) as MatchRow[];
  if (m.status !== "lobby") rows = rows.filter((r) => ms(r.starts_at) === ms(m.starts_at));
  const code = royaleCode(m.queue);
  const lead = (r: MatchRow) => (r.code === code || r.config?.royale?.host === r.id ? 0 : 1);
  rows = rows
    .sort(
      (a, b) =>
        lead(a) - lead(b) || ms(a.created_at) - ms(b.created_at) || a.id.localeCompare(b.id),
    )
    .slice(0, ROYALE_MAX);
  if (rows.length === 0) return [];
  const ps = await db
    .from("mp_players")
    .select("match_id,slot,user_id,ident,state,brain,rev")
    .in(
      "match_id",
      rows.map((r) => r.id),
    );
  const byMatch = new Map(((ps.data ?? []) as PlayerRow[]).map((p) => [p.match_id, p]));
  return rows.flatMap((r) => {
    const p = byMatch.get(r.id);
    return p ? [{ m: r, p }] : [];
  });
}

const NO_PHOTOS = new Map<string, string>();

function royaleSeats(
  members: RoomMember[],
  mine: number,
  tl: RoyaleTimeline | null,
): MpRoyaleView["seats"] {
  return members.map((x, i) => {
    const t = tl?.seats[i];
    return {
      seat: i,
      who: publicIdent(x.p.ident, NO_PHOTOS),
      me: i === mine,
      host: i === 0,
      lives: t?.lives ?? 0,
      ok: t?.ok ?? 0,
      alive: t?.alive ?? true,
      answered: t?.answered ?? false,
      lost: t?.lost ?? false,
      out: t?.out ?? null,
      quit: t?.quit ?? false,
      place: t?.place ?? i + 1,
    };
  });
}

async function royaleKeys(hostId: string): Promise<number[]> {
  const res = await db.from("mp_content").select("keys").eq("match_id", hostId).maybeSingle();
  return ((res.data as { keys?: number[] } | null)?.keys ?? []) as number[];
}

async function royaleStep(ctx: Loaded, action: MpAction, now: number): Promise<MpSync | null> {
  const m = ctx.m;
  if (m.status === "cancelled" || m.status === "finished") return idleSync(m, ctx.me.slot, now);
  const members = await roomOf(m);
  const mine = members.findIndex((x) => x.m.id === m.id);
  const code = royaleCode(m.queue);
  const base: MpSync = {
    now,
    status: m.status,
    startsAt: ms(m.starts_at),
    joined: true,
    duel: null,
    score: null,
    events: [],
    result: null,
  };
  if (m.status === "lobby") {
    const hostHere = members.some((x) => x.m.code === code);
    if (action.t === "forfeit" || !hostHere || mine < 0) {
      const gone = await db
        .from("mp_matches")
        .update({ status: "cancelled", finished_at: new Date(now).toISOString() })
        .eq("id", m.id)
        .eq("status", "lobby")
        .select("id");
      if (((gone.data ?? []) as Row[]).length === 0) return null;
      m.status = "cancelled";
      return idleSync(m, ctx.me.slot, now);
    }
    return {
      ...base,
      royale: {
        phase: "lobby",
        host: m.code === code,
        code,
        seats: royaleSeats(members, mine, null),
        round: 0,
        total: 0,
        roundStart: 0,
        limit: 0,
        nextAt: 0,
        myChoice: null,
        reveal: null,
      },
    };
  }
  if (mine < 0) {
    await db
      .from("mp_matches")
      .update({ status: "cancelled", finished_at: new Date(now).toISOString() })
      .eq("id", m.id)
      .eq("status", "active");
    m.status = "cancelled";
    return idleSync(m, ctx.me.slot, now);
  }
  const total = Number(m.config.total ?? 0);
  const hostId = m.config.royale?.host ?? members[0]!.m.id;
  const states = members.map((x) => (x.p.state ?? {}) as unknown as RoyaleState);
  const me = states[mine]!;
  let tl = royaleTimeline(states, base.startsAt, now, total);
  let keys: number[] | null = null;
  if (
    action.t === "answer" &&
    action.choice >= 0 &&
    tl.phase === "question" &&
    action.idx === tl.round &&
    tl.seats[mine]!.alive &&
    !tl.seats[mine]!.answered &&
    now <= tl.roundStart + tl.limit + ROYALE_GRACE_MS - 600
  ) {
    keys = await royaleKeys(hostId);
    const key = Number(keys[action.idx] ?? -1);
    me.ans = {
      ...(me.ans ?? {}),
      [String(action.idx)]: { c: action.choice === key ? 1 : 0, at: now, ch: action.choice },
    };
    if (!(await saveState(ctx.me, me))) return null;
    tl = royaleTimeline(states, base.startsAt, now, total);
  } else if (action.t === "forfeit" && tl.phase !== "over" && typeof me.quit !== "number") {
    me.quit = now;
    if (!(await saveState(ctx.me, me))) return null;
    tl = royaleTimeline(states, base.startsAt, now, total);
  }

  const standings = members.map((x, i) => {
    const t = tl.seats[i]!;
    return {
      seat: i,
      display: x.p.ident.display,
      callsign: x.p.ident.callsign,
      anonimo: x.p.ident.anonimo,
      place: t.place,
      lives: t.lives,
      ok: t.ok,
      ms: t.ms,
      out: t.out,
      quit: t.quit,
    };
  });
  const close = async (i: number) => {
    const x = members[i]!;
    if (x.m.status !== "active") return;
    const result: StoredResult = {
      winner: 0,
      reason: "score",
      sides: {} as StoredResult["sides"],
      royale: { seat: i, standings },
    };
    const res = await db
      .from("mp_matches")
      .update({ status: "finished", finished_at: new Date(now).toISOString(), result })
      .eq("id", x.m.id)
      .eq("status", "active")
      .select("id");
    if (!res.error && ((res.data ?? []) as Row[]).length === 1) {
      x.m.status = "finished";
      x.m.result = result;
    }
  };
  if (tl.phase === "over") {
    for (let i = 0; i < members.length; i++) await close(i);
    await db.from("mp_content").delete().eq("match_id", hostId);
  } else if (typeof me.quit === "number") {
    await close(mine);
  }
  if (m.id === members[mine]!.m.id) {
    m.status = members[mine]!.m.status;
    m.result = members[mine]!.m.result;
  }

  let reveal: MpRoyaleView["reveal"] = null;
  if (tl.revealRound !== null && m.status === "active") {
    keys = keys ?? (await royaleKeys(hostId));
    reveal = {
      round: tl.revealRound,
      correctIndex: Number(keys[tl.revealRound] ?? -1),
      myChoice: me.ans?.[String(tl.revealRound)]?.ch ?? null,
    };
  }
  return {
    ...base,
    status: m.status,
    result: resultFor(m, ctx.me.slot),
    royale: {
      phase: tl.phase,
      host: mine === 0,
      code,
      seats: royaleSeats(members, mine, tl),
      round: tl.round,
      total,
      roundStart: tl.roundStart,
      limit: tl.limit,
      nextAt: tl.nextAt,
      myChoice: tl.phase === "question" ? (me.ans?.[String(tl.round)]?.ch ?? null) : null,
      reveal,
    },
  };
}

export async function createRoyale(
  userId: string,
  key: string,
  paid: boolean,
): Promise<{ matchId: string; code: string } | { locked: true }> {
  if (!isRoyale(key) || key.includes("#") || !queueDef(key)) fail("Modo no disponible");
  if (!paid && (await duelsToday(userId)) >= MP_BASICA_DUELS_PER_DAY) return { locked: true };
  const [rating, ids] = await Promise.all([ratingOf(userId), identitiesOf([userId])]);
  const ident = toIdent(
    ids.get(userId)!,
    rating.mmr,
    rating.rp,
    (await placedGames(userId, rating)) >= MP_PLACEMENT,
  );
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const code = [...bytes].map((b) => CODE_ABC[b % CODE_ABC.length]).join("");
    const res = await db.rpc("mp_open_lobby", {
      p_user: userId,
      p_queue: `${key}#${code}`,
      p_kind: "quiz",
      p_code: code,
      p_ident: ident,
    });
    if (res.error?.code === "23505") continue;
    const id = ok(res, "No se pudo crear la sala") as string | null;
    if (!id) fail("Ya tienes una partida en curso");
    return { matchId: id, code };
  }
  return fail("No se pudo crear la sala");
}

async function joinRoyale(
  userId: string,
  host: { id: string; queue: string },
  code: string,
): Promise<{ matchId: string }> {
  const probe: MatchRow = {
    id: host.id,
    queue: host.queue,
    kind: "quiz",
    ranked: false,
    status: "lobby",
    code,
    config: {},
    starts_at: null,
    deadline: null,
    result: null,
  };
  const members = await roomOf(probe);
  const already = members.find((x) => x.p.user_id === userId);
  if (already) return { matchId: already.m.id };
  if (members.length >= ROYALE_MAX) fail(`La sala está llena: máximo ${ROYALE_MAX} jugadores.`);
  const [rating, ids] = await Promise.all([ratingOf(userId), identitiesOf([userId])]);
  const ident = toIdent(
    ids.get(userId)!,
    rating.mmr,
    rating.rp,
    (await placedGames(userId, rating)) >= MP_PLACEMENT,
  );
  let id: string | null = null;
  for (let attempt = 0; attempt < 4 && !id; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    const tail = [...bytes].map((b) => CODE_ABC[b % CODE_ABC.length]).join("");
    const res = await db.rpc("mp_open_lobby", {
      p_user: userId,
      p_queue: host.queue,
      p_kind: "quiz",
      p_code: `${code}-${tail}`,
      p_ident: ident,
    });
    if (res.error?.code === "23505") continue;
    id = ok(res, "No se pudo entrar a la sala") as string | null;
    if (!id) fail("Ya tienes una partida en curso");
  }
  if (!id) fail("No se pudo entrar a la sala");
  const after = await roomOf(probe);
  if (!after.some((x) => x.m.id === id)) {
    await db
      .from("mp_matches")
      .update({ status: "cancelled", finished_at: new Date().toISOString() })
      .eq("id", id)
      .in("status", ["lobby", "active"]);
    fail(`La sala está llena: máximo ${ROYALE_MAX} jugadores.`);
  }
  return { matchId: id };
}

export async function startRoyale(userId: string, matchId: string): Promise<{ ok: true }> {
  const ctx = await load(matchId, userId);
  const m = ctx.m;
  const code = royaleCode(m.queue);
  if (!isRoyale(m.queue) || m.status !== "lobby") fail("La sala ya no está disponible");
  if (m.code !== code) fail("Solo quien creó la sala puede iniciar la partida");
  const members = await roomOf(m);
  if (members.length < ROYALE_MIN) fail(`Faltan jugadores: mínimo ${ROYALE_MIN}.`);
  const def = queueDef(royaleBase(m.queue)) ?? fail("Modo no disponible");
  const rp = Math.round(members.reduce((a, x) => a + (x.p.ident.rp ?? 0), 0) / members.length);
  const content = await buildContent(def, rp, rnd32());
  const total = content.questions.length;
  const start = Date.now() + MP_PRESTART_MS;
  const put = await db
    .from("mp_content")
    .insert({ match_id: m.id, questions: content.questions, keys: content.keys });
  if (put.error) fail("No se pudo preparar la partida");
  const res = await db
    .from("mp_matches")
    .update({
      status: "active",
      starts_at: new Date(start).toISOString(),
      deadline: new Date(start + royaleCapMs(total)).toISOString(),
      config: { total, royale: { host: m.id } },
      code: null,
    })
    .eq("queue", m.queue)
    .eq("status", "lobby")
    .select("id");
  const ids = ((res.data ?? []) as Row[]).map((r) => String(r["id"]));
  if (res.error || !ids.includes(m.id)) fail("No se pudo iniciar la partida");
  await db.from("mp_players").update({ state: newRoyaleState() }).in("match_id", ids);
  return { ok: true };
}

export async function matchInfo(userId: string, matchId: string): Promise<MpMatchInfo> {
  const ctx = await load(matchId, userId);
  if (isRoyale(ctx.m.queue)) {
    const members = ctx.m.status === "cancelled" ? [] : await roomOf(ctx.m);
    const fotos = await signAvatars([ctx.me.ident.avatar, ...members.map((x) => x.p.ident.avatar)]);
    let questions: MpQuestion[] | null = null;
    if (ctx.m.status === "active") {
      const res = await db
        .from("mp_content")
        .select("questions")
        .eq("match_id", ctx.m.config.royale?.host ?? ctx.m.id)
        .maybeSingle();
      questions = ((res.data as { questions?: MpQuestion[] } | null)?.questions ??
        []) as MpQuestion[];
    }
    return {
      id: ctx.m.id,
      queue: ctx.m.queue,
      kind: "quiz",
      ranked: false,
      status: ctx.m.status,
      code: royaleCode(ctx.m.queue),
      startsAt: ms(ctx.m.starts_at),
      now: Date.now(),
      slot: ctx.me.slot,
      me: publicIdent(ctx.me.ident, fotos),
      opp: null,
      total: Number(ctx.m.config.total ?? 0),
      questions,
      aon: null,
      mode: "royale",
      players: members.map((x) => publicIdent(x.p.ident, fotos)),
    };
  }
  const fotos = await signAvatars([ctx.me.ident.avatar, ctx.opp?.ident.avatar ?? null]);
  let questions: MpQuestion[] | null = null;
  if (ctx.m.kind === "quiz" && ctx.m.status === "active") {
    const res = await db
      .from("mp_content")
      .select("questions")
      .eq("match_id", matchId)
      .maybeSingle();
    questions = ((res.data as { questions?: MpQuestion[] } | null)?.questions ??
      []) as MpQuestion[];
  }
  return {
    id: ctx.m.id,
    queue: ctx.m.queue,
    kind: ctx.m.kind,
    ranked: ctx.m.ranked,
    status: ctx.m.status,
    code: ctx.m.code,
    startsAt: Date.parse(ctx.m.starts_at ?? "") || 0,
    now: Date.now(),
    slot: ctx.me.slot,
    me: publicIdent(ctx.me.ident, fotos),
    opp: ctx.opp ? publicIdent(ctx.opp.ident, fotos) : null,
    total: Number(ctx.m.config.total ?? 0),
    questions,
    aon: ctx.m.config.aon ?? null,
  };
}

interface Ranked {
  user_id: string;
  rp: number;
  games: number;
  wins: number;
  streak: number;
  pilot: RosterPilot | null;
}

async function ladder(): Promise<Ranked[]> {
  const day = today();
  const res = await db
    .from("mp_ratings")
    .select("user_id,rp,mmr,games,wins,streak")
    .eq("season", seasonOf(day).id)
    .gt("games", 0)
    .gt("peak_rp", 0)
    .order("rp", { ascending: false })
    .order("mmr", { ascending: false })
    .order("updated_at", { ascending: true })
    .limit(1000);
  const real: Ranked[] = ((res.data ?? []) as Row[]).map((r) => ({
    user_id: String(r["user_id"]),
    rp: Number(r["rp"] ?? 0),
    games: Number(r["games"] ?? 0),
    wins: Number(r["wins"] ?? 0),
    streak: Number(r["streak"] ?? 0),
    pilot: null,
  }));
  const room = Math.max(0, Math.min(ROSTER_SIZE, LADDER_FILL - real.length));
  const fill: Ranked[] = roster(day, Date.now())
    .slice(ROSTER_SIZE - room)
    .map((p) => ({
      user_id: p.user_id,
      rp: p.rp,
      games: p.games,
      wins: p.wins,
      streak: p.streak,
      pilot: p,
    }));
  return [...real, ...fill].sort((a, b) => b.rp - a.rp || (a.pilot ? 1 : 0) - (b.pilot ? 1 : 0));
}

function rosterIdent(p: RosterPilot): Ident {
  return {
    mmr: 0,
    rp: p.rp,
    placed: true,
    display: p.callsign,
    callsign: p.callsign,
    anonimo: true,
    avatar: null,
    card: p.card,
    ref: p.user_id,
  };
}

export async function leaderboard(
  userId: string,
  isAdmin: boolean,
  limit = 50,
): Promise<MpLeaderboard> {
  const rows = await ladder();
  const idx = rows.findIndex((r) => r.user_id === userId);
  const top = rows.slice(0, limit);
  const zone = idx >= limit ? rows.slice(Math.max(0, idx - 2), idx + 3) : [];
  const visible = [...new Set([...top, ...zone].filter((r) => !r.pilot).map((r) => r.user_id))];
  const ids = await identitiesOf(visible);
  const fotos = await signAvatars(
    [...ids.values()].filter((i) => i.privacidad === "nombre").map((i) => i.avatar),
  );
  const pos = new Map(rows.map((r, i) => [r.user_id, i + 1]));
  const map = (r: Ranked): MpLeaderRow => {
    const ident = r.pilot
      ? rosterIdent(r.pilot)
      : toIdent(
          ids.get(r.user_id) ?? { ...identidadPorDefecto(r.user_id), card: defaultCard(r.user_id) },
          0,
          r.rp,
        );
    const pub = publicIdent(ident, fotos);
    return {
      position: pos.get(r.user_id) ?? 0,
      userId: r.user_id,
      display: pub.display,
      callsign: pub.callsign,
      anonimo: pub.anonimo,
      avatarUrl: pub.avatarUrl,
      card: pub.card,
      esYo: r.user_id === userId,
      rp: r.rp,
      games: r.games,
      wins: r.wins,
      streak: r.streak,
    };
  };
  return {
    top: top.map(map),
    yo: zone.map(map),
    total: rows.length,
    miPosicion: idx >= 0 ? idx + 1 : null,
    esAdmin: isAdmin,
    season: seasonOf(today()),
  };
}

async function activeMatchOf(userId: string): Promise<string | null> {
  const res = await db
    .from("mp_players")
    .select("match_id,mp_matches!inner(status)")
    .eq("user_id", userId)
    .eq("mp_matches.status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  const row = ((res.data ?? []) as Row[])[0];
  return row ? String(row["match_id"]) : null;
}

interface CareerRow extends MpCareerMatch {
  rivalId: string | null;
  rivalIdent: Ident | null;
  simulated: boolean;
}

async function careerRows(userId: string, limit: number): Promise<CareerRow[]> {
  const mine = await db
    .from("mp_players")
    .select("match_id,slot,mp_matches!inner(id,queue,kind,ranked,status,config,result,finished_at)")
    .eq("user_id", userId)
    .eq("mp_matches.status", "finished")
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows = (mine.data ?? []) as Row[];
  if (rows.length === 0) return [];
  const others = await db
    .from("mp_players")
    .select("match_id,slot,ident,user_id")
    .in(
      "match_id",
      rows.map((r) => String(r["match_id"])),
    );
  const slots = new Map(rows.map((r) => [String(r["match_id"]), r["slot"]]));
  const rivals = new Map<string, { ident: Ident; user: string | null }>();
  ((others.data ?? []) as Row[]).forEach((o) => {
    if (o["slot"] !== slots.get(String(o["match_id"])))
      rivals.set(String(o["match_id"]), {
        ident: o["ident"] as Ident,
        user: (o["user_id"] as string | null) ?? null,
      });
  });
  const out: CareerRow[] = [];
  for (const r of rows) {
    const m = r["mp_matches"] as unknown as MatchRow & { finished_at: string | null };
    const slot = Number(r["slot"]) as Slot;
    m.ranked = m.ranked && rankedQueue(m.queue);
    const res = resultFor(m, slot);
    if (!res) continue;
    const ex = MP_AON_EXERCISES.find((e) => e.id === m.config?.aon?.exercise);
    const title = ex ? `AON · ${ex.label}` : (queueDef(m.queue)?.title ?? m.queue);
    const base = {
      id: m.id,
      queue: m.queue,
      outcome: res.outcome,
      at: m.finished_at ?? "",
      reason: res.reason,
      title,
      kind: m.kind,
      me: res.me,
      them: res.opp,
      total: Number(m.config?.total ?? 0),
    };
    if (res.royale) {
      out.push({
        ...base,
        ranked: false,
        dRr: 0,
        fp: 0,
        rpAfter: 0,
        opp: `${res.royale.standings.length} pilotos`,
        mine: `${res.royale.place}.º`,
        theirs: `${res.royale.standings.length}`,
        place: res.royale.place,
        rival: null,
        rivalId: null,
        rivalIdent: null,
        simulated: false,
      });
      continue;
    }
    const fmt = (x: MpResultSide) => (m.kind === "quiz" ? `${x.ok}` : `${x.score ?? 0}`);
    const rival = rivals.get(m.id);
    out.push({
      ...base,
      ranked: m.ranked,
      dRr: res.dRr,
      fp: res.fp,
      rpAfter: res.rpAfter,
      opp: rival?.ident.display ?? "",
      mine: fmt(res.me),
      theirs: fmt(res.opp),
      place: null,
      rival: rival ? publicIdent(rival.ident, NO_PHOTOS) : null,
      rivalId: rival ? (rival.user ?? rival.ident.ref ?? null) : null,
      rivalIdent: rival?.ident ?? null,
      simulated: !!rival && rival.user === null,
    });
  }
  return out;
}

async function historyRows(userId: string, limit: number): Promise<MpAdminMatch[]> {
  return (await careerRows(userId, limit)).map((r) => ({
    id: r.id,
    queue: r.queue,
    ranked: r.ranked,
    outcome: r.outcome,
    dRr: r.dRr,
    opp: r.opp,
    at: r.at,
    mine: r.mine,
    theirs: r.theirs,
    simulated: r.simulated,
    reason: r.reason,
    title: r.title,
  }));
}

export async function career(userId: string): Promise<MpCareer> {
  const [rows, rating, past] = await Promise.all([
    careerRows(userId, 200),
    ratingOf(userId),
    db
      .from("mp_seasons")
      .select("season,peak_rp,games,wins")
      .eq("user_id", userId)
      .order("season", { ascending: false })
      .limit(12),
  ]);
  const fotos = await signAvatars([...new Set(rows.map((r) => r.rivalIdent?.avatar ?? null))]);
  return {
    matches: rows.map(({ rivalId: _id, rivalIdent, simulated: _s, ...r }) => ({
      ...r,
      rival: rivalIdent ? publicIdent(rivalIdent, fotos) : null,
    })),
    peakRp: rating.peak_rp,
    seasons: ((past.data ?? []) as Row[]).map((x) => ({
      label: seasonLabel(String(x["season"])),
      rp: Number(x["peak_rp"] ?? 0),
      games: Number(x["games"] ?? 0),
      wins: Number(x["wins"] ?? 0),
    })),
  };
}

function pilotMatches(rows: CareerRow[]): MpPilot["matches"] {
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    outcome: r.outcome,
    mine: r.mine,
    theirs: r.theirs,
    dRr: r.dRr,
    at: r.at,
  }));
}

const FLIP = { win: "loss", loss: "win", draw: "draw" } as const;

export async function pilot(
  viewerId: string,
  target: { matchId?: string; pilotId?: string },
  known?: { rows?: Ranked[]; pin?: string | null },
): Promise<MpPilot> {
  const own = await careerRows(viewerId, 200);
  let id = target.pilotId ?? null;
  let loose: Ident | null = null;
  if (target.matchId) {
    const row = own.find((r) => r.id === target.matchId);
    if (!row?.rivalIdent) fail("Piloto no encontrado");
    id = row.rivalId;
    if (!id) loose = row.rivalIdent;
  }
  const day = today();
  const now = Date.now();
  const rows = known?.rows ?? (await ladder());
  const pin = known?.pin !== undefined ? known.pin : (await prefsOf(viewerId)).pin;
  const faced = own.filter((r) =>
    loose ? r.rivalIdent?.callsign === loose.callsign : !!id && r.rivalId === id,
  );
  const vs = {
    wins: faced.filter((r) => r.outcome === "win").length,
    losses: faced.filter((r) => r.outcome === "loss").length,
    draws: faced.filter((r) => r.outcome === "draw").length,
  };
  const at = id ? rows.findIndex((r) => r.user_id === id) : -1;
  const common = {
    id,
    me: id === viewerId,
    pinned: !!id && pin === id,
    position: at >= 0 ? at + 1 : null,
    vs,
  };
  const slot = loose
    ? Math.abs(loose.callsign.length * 7 + loose.rp) % ROSTER_SIZE
    : rosterIndex(id ?? "");
  if (slot >= 0) {
    const p = rosterPilot(slot, day, now);
    const who = publicIdent(loose ?? rosterIdent(p), NO_PHOTOS);
    const mirrored = pilotMatches(faced).map((x) => ({
      ...x,
      outcome: FLIP[x.outcome],
      mine: x.theirs,
      theirs: x.mine,
      dRr: x.dRr === 0 ? 0 : x.outcome === "win" ? -Math.abs(x.dRr) : Math.abs(x.dRr),
    }));
    return {
      ...common,
      who,
      peakRp: Math.max(who.rp, loose ? 0 : p.peak),
      games: p.games,
      wins: p.wins,
      losses: p.losses,
      streak: p.streak,
      fp: p.fp,
      days: p.days,
      logros: p.logros,
      today: p.today,
      matches: [...mirrored, ...(loose ? [] : p.matches)]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 12),
    };
  }
  if (!id) return fail("Piloto no encontrado");
  const [raw, ids, saldo, com, theirs] = await Promise.all([
    db.from("mp_ratings").select(RATING_COLS).eq("user_id", id).maybeSingle(),
    identitiesOf([id]),
    db.from("fp_balances").select("total").eq("user_id", id).maybeSingle(),
    db.from("fp_community_profiles").select("racha_actual,logros").eq("user_id", id).maybeSingle(),
    id === viewerId ? Promise.resolve(own.slice(0, 12)) : careerRows(id, 12),
  ]);
  if (!raw.data && id !== viewerId) fail("Piloto no encontrado");
  const rating = await ratingOf(id);
  const ident = toIdent(
    ids.get(id)!,
    0,
    rating.rp,
    (await placedGames(id, rating)) >= MP_PLACEMENT,
  );
  const fotos = await signAvatars([ident.avatar]);
  const c = com.data as Row | null;
  return {
    ...common,
    who: publicIdent(ident, fotos),
    peakRp: rating.peak_rp,
    games: rating.games,
    wins: rating.wins,
    losses: rating.losses,
    streak: rating.streak,
    fp: Number((saldo.data as Row | null)?.["total"] ?? 0),
    days: Number(c?.["racha_actual"] ?? 0),
    logros: Number(c?.["logros"] ?? 0),
    today: theirs
      .filter((r) => r.ranked && now - Date.parse(r.at) < 86400000)
      .reduce((a, r) => a + r.dRr, 0),
    matches: pilotMatches(theirs),
  };
}

export async function pinPilot(userId: string, pilotId: string | null): Promise<{ ok: true }> {
  if (pilotId) {
    if (pilotId === userId) fail("No puedes fijarte a ti mismo");
    if (rosterIndex(pilotId) < 0) {
      const res = await db
        .from("mp_ratings")
        .select("user_id")
        .eq("user_id", pilotId)
        .maybeSingle();
      if (!res.data) fail("Piloto no encontrado");
    }
  }
  await savePrefs(userId, { pin: pilotId });
  return { ok: true };
}

interface Wallet {
  earned: number;
  balance: number;
  bought: Map<string, string>;
}

async function walletOf(userId: string): Promise<Wallet> {
  const [saldo, compras] = await Promise.all([
    db.from("fp_balances").select("total").eq("user_id", userId).maybeSingle(),
    db
      .from("fp_transactions")
      .select("activity_id,amount,occurred_at")
      .eq("user_id", userId)
      .eq("activity_type", "tienda")
      .eq("status", "canjeada"),
  ]);
  if (compras.error) fail("La tienda no está disponible por ahora");
  const earned = Number((saldo.data as Row | null)?.["total"] ?? 0);
  const rows = (compras.data ?? []) as Row[];
  return {
    earned,
    balance: earned + rows.reduce((a, r) => a + Number(r["amount"] ?? 0), 0),
    bought: new Map(
      rows.map((r) => [String(r["activity_id"]), diaMx(new Date(ms(r["occurred_at"])))]),
    ),
  };
}

export async function store(userId: string): Promise<MpStore> {
  const day = today();
  const [wallet, cartas] = await Promise.all([walletOf(userId), cardsOf([userId])]);
  const before = new Set([...wallet.bought].filter(([, d]) => d < day).map(([id]) => id));
  const f = featuredCard(day);
  const midnight = Date.parse(`${day}T00:00:00-06:00`) + 86400000;
  return {
    earned: wallet.earned,
    balance: wallet.balance,
    equipped: cartas.get(userId)!,
    owned: MP_CARDS.filter((c) =>
      c.price > 0 ? wallet.bought.has(c.id) : wallet.earned >= c.level,
    ).map((c) => c.id),
    featured: {
      id: f.card.id,
      price: f.price,
      full: f.card.price,
      owned: wallet.bought.has(f.card.id),
      endsAt: Date.parse(`${weekOf(day)}T00:00:00-06:00`) + 7 * 86400000,
    },
    daily: dailyCards(userId, day, before).map((c) => ({
      id: c.id,
      price: c.price,
      owned: wallet.bought.has(c.id),
    })),
    dailyEndsAt: midnight,
  };
}

export async function buyCard(userId: string, cardId: string): Promise<MpStore> {
  const now = await store(userId);
  const offer = [now.featured, ...now.daily].find((o) => o.id === cardId);
  if (!offer) fail("Esa card ya no está en tu tienda de hoy");
  if (offer.owned) fail("Ya tienes esa card");
  if (now.balance < offer.price) fail("No te alcanzan los FlightPoints");
  const card = cardOf(cardId);
  const eventKey = `tienda:card:${cardId}`;
  const res = await db.from("fp_transactions").insert({
    user_id: userId,
    event_key: eventKey,
    rule_key: "tienda",
    kind: "canje",
    amount: -offer.price,
    program: null,
    activity_type: "tienda",
    activity_id: cardId,
    activity_label: `Calling card: ${card.name}`,
    detail: card.style,
    status: "canjeada",
    occurred_at: new Date(Date.now()).toISOString(),
  });
  if (res.error?.code === "23505") fail("Ya tienes esa card");
  if (res.error) fail("No se pudo completar la compra");
  if ((await walletOf(userId)).balance < 0) {
    await db.from("fp_transactions").delete().eq("user_id", userId).eq("event_key", eventKey);
    fail("No te alcanzan los FlightPoints");
  }
  await savePrefs(userId, { card: cardId });
  return store(userId);
}

export async function equipCard(userId: string, cardId: string): Promise<MpStore> {
  const now = await store(userId);
  if (!now.owned.includes(cardId)) fail("Todavía no tienes esa card");
  await savePrefs(userId, { card: cardId });
  return { ...now, equipped: cardId };
}

async function historyOf(userId: string): Promise<MpHistoryRow[]> {
  const rows = await historyRows(userId, 8);
  return rows.map((r) => ({
    id: r.id,
    queue: r.queue,
    ranked: r.ranked,
    outcome: r.outcome,
    dRr: r.dRr,
    opp: r.opp,
    at: r.at,
    mine: r.mine,
    theirs: r.theirs,
  }));
}

export async function adminHistory(userId: string): Promise<MpAdminHistory> {
  const [rating, matches, ranked] = await Promise.all([
    db
      .from("mp_ratings")
      .select("rp,peak_rp,games,wins,losses,draws,streak,season")
      .eq("user_id", userId)
      .maybeSingle(),
    historyRows(userId, 80),
    rankedGames(userId),
  ]);
  const r = rating.data as Row | null;
  return {
    rating: r
      ? {
          rp: Number(r["rp"] ?? 0),
          peakRp: Number(r["peak_rp"] ?? 0),
          games: Number(r["games"] ?? 0),
          wins: Number(r["wins"] ?? 0),
          losses: Number(r["losses"] ?? 0),
          draws: Number(r["draws"] ?? 0),
          streak: Number(r["streak"] ?? 0),
          placed: ranked.length >= MP_PLACEMENT,
          season: (r["season"] as string | null) ?? null,
        }
      : null,
    matches,
  };
}

export async function abandon(userId: string): Promise<{ ok: boolean }> {
  const res = await db
    .from("mp_players")
    .select("match_id,mp_matches!inner(status)")
    .eq("user_id", userId)
    .in("mp_matches.status", ["active", "lobby"])
    .order("created_at", { ascending: false })
    .limit(5);
  for (const row of (res.data ?? []) as Row[]) {
    const id = String(row["match_id"]);
    const status = String((row["mp_matches"] as Row)["status"]);
    let done = false;
    if (status === "active") {
      try {
        const s = await runMatch(userId, id, { t: "forfeit" });
        done = ("sync" in s ? s.sync.status : s.status) !== "active";
      } catch {
        done = false;
      }
    }
    if (!done) {
      await db
        .from("mp_matches")
        .update({ status: "cancelled", finished_at: new Date().toISOString() })
        .eq("id", id)
        .in("status", ["active", "lobby"]);
    }
  }
  await db.from("mp_queue").delete().eq("user_id", userId);
  return { ok: true };
}

export async function home(userId: string, paid: boolean): Promise<MpHome> {
  let active = await activeMatchOf(userId);
  if (active) {
    try {
      const s = await runMatch(userId, active, { t: "sync" });
      const status = "sync" in s ? s.sync.status : s.status;
      if (status !== "active") active = null;
    } catch {
      active = null;
    }
  }
  const rating = await ratingOf(userId);
  const [ids, rows, played, history, past] = await Promise.all([
    identitiesOf([userId]),
    ladder(),
    paid ? Promise.resolve(0) : duelsToday(userId),
    historyOf(userId),
    db
      .from("mp_seasons")
      .select("season,peak_rp")
      .eq("user_id", userId)
      .order("season", { ascending: false })
      .limit(1),
  ]);
  const day = today();
  const alive = rating.last_day === day || rating.last_day === dayBefore(day);
  const lastRow = ((past.data ?? []) as Row[])[0];
  const placedN = await placedGames(userId, rating);
  const own = ids.get(userId)!;
  const ident = toIdent(own, rating.mmr, rating.rp, placedN >= MP_PLACEMENT);
  const [fotos, pref] = await Promise.all([
    signAvatars([own.avatar]),
    db
      .from("fp_community_profiles")
      .select("privacidad_elegida")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const idx = rows.findIndex((r) => r.user_id === userId);
  const pin = (await prefsOf(userId)).pin;
  const target = pin
    ? await pilot(userId, { pilotId: pin }, { rows, pin }).catch(() => null)
    : null;
  return {
    target,
    identity: {
      chosen: (pref.data as Row | null)?.["privacidad_elegida"] === true,
      nombre: own.nombre,
      callsign: own.callsign ?? own.folio,
      avatarUrl: own.avatar ? (fotos.get(own.avatar) ?? null) : null,
    },
    rp: rating.rp,
    games: rating.games,
    wins: rating.wins,
    losses: rating.losses,
    draws: rating.draws,
    streak: rating.streak,
    peakRp: rating.peak_rp,
    position: idx >= 0 ? idx + 1 : null,
    players: rows.length,
    activeMatch: active,
    paid,
    duelsToday: played,
    dailyLimit: paid ? null : MP_BASICA_DUELS_PER_DAY,
    me: publicIdent(ident, fotos),
    history,
    season: seasonOf(day),
    daily: {
      available: rating.bonus_day !== day,
      bonus: dailyBonus(nextDays(rating.last_day, rating.day_streak, day)),
      days: alive ? rating.day_streak : 0,
      resetAt: Date.parse(`${day}T00:00:00-06:00`) + 86400000,
    },
    placement: { played: placedN, total: MP_PLACEMENT },
    last: lastRow
      ? { label: seasonLabel(String(lastRow["season"])), rp: Number(lastRow["peak_rp"] ?? 0) }
      : null,
  };
}
