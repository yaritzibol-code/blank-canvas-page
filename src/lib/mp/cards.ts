import { hashTexto } from "@/lib/fp/callsign";

export type MpCardTier = "base" | "nivel" | "select" | "deluxe" | "premium" | "ultra";

export interface MpCard {
  id: string;
  name: string;
  style: string;
  tier: MpCardTier;
  price: number;
  level: number;
}

export const MP_CARD_TIERS: Record<MpCardTier, { label: string; color: string }> = {
  base: { label: "Inicial", color: "#9fb0c9" },
  nivel: { label: "Recompensa", color: "#5fd4e6" },
  select: { label: "Select", color: "#6fa8e8" },
  deluxe: { label: "Deluxe", color: "#58c9a4" },
  premium: { label: "Premium", color: "#d987c4" },
  ultra: { label: "Ultra", color: "#e3c98a" },
};

const PRICE: Record<MpCardTier, number> = {
  base: 0,
  nivel: 0,
  select: 120,
  deluxe: 250,
  premium: 450,
  ultra: 800,
};

const def = (id: string, name: string, style: string, tier: MpCardTier, level = 0): MpCard => ({
  id,
  name,
  style,
  tier,
  level,
  price: PRICE[tier],
});

export const MP_CARDS: MpCard[] = [
  def("horizonte", "Primer Horizonte", "Gouache", "base"),
  def("papel", "Avión de Papel", "Papel recortado", "base"),
  def("rampa", "Rampa Nocturna", "Tinta noir", "base"),
  def("plastilina", "Nube de Plastilina", "Plastilina 3D", "nivel", 150),
  def("laguna", "Amerizaje", "Acuarela", "nivel", 350),
  def("turbina", "Corte de Turbina", "Plano técnico", "nivel", 700),
  def("silueta", "Final Corta", "Doble exposición", "nivel", 1200),
  def("constelacion", "Constelación", "Grabado astronómico", "nivel", 2000),
  def("aurora", "Crucero Polar", "Fotografía", "nivel", 3500),
  def("icaro", "Ícaro de Acero", "Óleo barroco", "nivel", 6000),
  def("biplano", "Ocho Bits", "Pixel art", "select"),
  def("ala", "Ala Roja", "Minimalismo suizo", "select"),
  def("isla", "Isla Pista Uno", "Low poly", "select"),
  def("mural", "Águila de Barrio", "Graffiti", "select"),
  def("colibri", "Colibrí Bordado", "Bordado", "select"),
  def("expreso", "Expreso Dorado", "Art déco", "deluxe"),
  def("oleaje", "Oleaje de Nubes", "Grabado japonés", "deluxe"),
  def("picada", "Picada", "Cómic clásico", "deluxe"),
  def("velero", "Velero del Alba", "Steampunk", "deluxe"),
  def("neon", "Sol de Neón", "Synthwave", "deluxe"),
  def("atardecer", "Turno de Tarde", "Anime", "deluxe"),
  def("vitral", "Vitral del Cóndor", "Vitral", "premium"),
  def("supercelda", "Supercelda", "Óleo", "premium"),
  def("neon-vtol", "Despegue Vertical", "Cyberpunk", "premium"),
  def("alebrije", "Alebrije", "Arte popular", "premium"),
  def("catrin", "El Catrín Aviador", "Linograbado", "premium"),
  def("kintsugi", "Halcón Kintsugi", "Cerámica y oro", "ultra"),
  def("tormenta", "Dragón de Tormenta", "Fantasía oscura", "ultra"),
  def("cromo", "Cromo Líquido", "Escultura 3D", "ultra"),
  def("orbita", "Última Órbita", "Arte cósmico", "ultra"),
];

const BY_ID = new Map(MP_CARDS.map((c) => [c.id, c]));

export function cardOf(id: string | null | undefined): MpCard {
  return BY_ID.get(id ?? "") ?? MP_CARDS[0]!;
}

export function isCard(id: string): boolean {
  return BY_ID.has(id);
}

export function cardUrl(id: string | null | undefined): string {
  return `/cards/${cardOf(id).id}.webp`;
}

export function defaultCard(seed: string): string {
  const base = MP_CARDS.filter((c) => c.tier === "base");
  return base[hashTexto(`card:${seed}`) % base.length]!.id;
}

function pick(pool: MpCard[], seed: string): MpCard[] {
  return pool
    .map((c) => ({ c, h: hashTexto(`${seed}:${c.id}:${c.name}`) }))
    .sort((a, b) => a.h - b.h || a.c.id.localeCompare(b.c.id))
    .map((x) => x.c);
}

export function weekOf(day: string): string {
  const t = Date.parse(`${day}T12:00:00Z`);
  const back = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - back * 86400000).toISOString().slice(0, 10);
}

export const MP_FEATURED_OFF = 0.2;

export function featuredCard(day: string): { card: MpCard; price: number } {
  const ultras = MP_CARDS.filter((c) => c.tier === "ultra");
  const n = Math.floor(Date.parse(`${weekOf(day)}T12:00:00Z`) / (7 * 86400000));
  const card = ultras[n % ultras.length]!;
  return { card, price: Math.round(card.price * (1 - MP_FEATURED_OFF)) };
}

export function dailyCards(userId: string, day: string, owned: ReadonlySet<string>): MpCard[] {
  const skip = featuredCard(day).card.id;
  const pool = MP_CARDS.filter((c) => c.price > 0 && c.id !== skip && !owned.has(c.id));
  return pick(pool, `${userId}:${day}`).slice(0, 4);
}
