import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const ENROLLMENT_OFFER_EVENT = "enrollment_offer_opened";
export const PROFILE_OFFERS_UNTIL_MS = Date.parse("2026-12-23T18:00:00Z");

export type TrackedOffer = "flash" | "popup";

export async function recordEnrollmentOffer(userId: string, offer: TrackedOffer): Promise<boolean> {
  const { error } = await supabaseAdmin.from("billing_audit").insert({
    event: ENROLLMENT_OFFER_EVENT,
    environment: "live",
    user_id: userId,
    source: "app",
    ok: true,
    detail: { offer } as never,
  });
  return !error;
}

export async function lastEnrollmentOffer(
  userId: string,
  offer: TrackedOffer,
): Promise<number | null> {
  const { data, error } = await supabaseAdmin
    .from("billing_audit")
    .select("created_at")
    .eq("user_id", userId)
    .eq("event", ENROLLMENT_OFFER_EVENT)
    .eq("detail->>offer", offer)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error("No pudimos revisar tus ofertas");
  return data?.[0] ? Date.parse(data[0].created_at) : null;
}

export function trustedOfferStart(
  recorded: number | null,
  fromProfile: number | undefined,
): number | null {
  if (recorded !== null) return recorded;
  return fromProfile && fromProfile < PROFILE_OFFERS_UNTIL_MS ? fromProfile : null;
}
