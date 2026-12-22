import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { EXAMEN_COLECCION, leerBanco, type BancoExamen } from "@/modules/rtari/examen";

let cache: { banco: BancoExamen; at: number } | null = null;
const VIGENCIA_MS = 5 * 60_000;

export async function cargarBancoExamen(): Promise<BancoExamen | null> {
  if (cache && Date.now() - cache.at < VIGENCIA_MS) return cache.banco;
  const { data, error } = await supabaseAdmin
    .from("content")
    .select("data")
    .eq("collection", EXAMEN_COLECCION);
  if (error || !data) return null;
  const banco = leerBanco(data.map((r) => r.data));
  if (banco) cache = { banco, at: Date.now() };
  return banco;
}
