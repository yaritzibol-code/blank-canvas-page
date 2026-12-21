import { useEffect, useState } from "react";
import { partesCallsign } from "@/lib/fp/callsign";
import type { MpIdentity } from "@/lib/mp/shared";

export function useNarrow(max = 640): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${max}px)`);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [max]);
  return narrow;
}

export function plainName(who: Pick<MpIdentity, "display" | "anonimo">): string {
  return who.anonimo ? partesCallsign(who.display).nombre : who.display;
}
