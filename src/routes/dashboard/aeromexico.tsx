import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Icon } from "@/components/ui/fp-icon";
import { useBankCounts } from "@/hooks/use-bank-counts";
import { isPaid, useRequireAuth, useSessionUser } from "@/lib/store";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { AeromexicoMixPicker } from "@/components/banco/AeromexicoMixPicker";
import { LINEA_AEREA_OFICIAL_TOTAL, LA_OFICIAL_FUENTE } from "@/lib/store/linea-aerea-meta";
import {
  ASPA_E190_ENERO_2027,
  E190_ENERO_2027,
  E190_ENERO_2027_TOTAL,
} from "@/lib/store/aeromexico-meta";
import { ChapterPicker, QuizCard, quizCardsCss } from "./linea-aerea";
import { b737Available, B737_DIC_2026, B737_TITLE, B737_TOTAL } from "@/lib/store/b737-meta";

export const Route = createFileRoute("/dashboard/aeromexico")({
  component: AeromexicoPage,
  head: () => ({ meta: [
    { title: "Aeroméxico · Guías E190 y Boeing 737 | FlightPath" },
    { name: "description", content: "Práctica independiente de E190 Enero 2027, Noviembre 2026 y Boeing 737 NG/MAX Diciembre 2026." },
    { property: "og:title", content: "Aeroméxico · Guías E190 y Boeing 737 | FlightPath" },
    { property: "og:description", content: "Elige tu guía y practica con explicaciones y referencias, con avance separado por edición." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

function AeromexicoPage() {
  const { ready } = useRequireAuth();
  const user = useSessionUser();
  const counts = useBankCounts();
  /** Selector abierto: cada guía elige su cantidad igual que en Línea aérea. */
  const [picker, setPicker] = useState<"enero" | "noviembre" | "b737" | "mix" | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  if (!ready) return <div style={{ minHeight: "60vh" }} />;

  const publicados = (counts ?? [])
    .filter((row) => row.fuente === E190_ENERO_2027)
    .reduce((total, row) => total + Number(row.total), 0);
  // No anunciar un banco completo ni abrir una sesión mientras falte la carga.
  const eneroDisponible = publicados === E190_ENERO_2027_TOTAL;
  const noviembre =
    counts
      ?.filter((row) => row.fuente === LA_OFICIAL_FUENTE)
      .reduce((total, row) => total + Number(row.total), 0) || LINEA_AEREA_OFICIAL_TOTAL;

  return (
    <main className="mx-auto w-full max-w-[1060px] px-4 pb-10 sm:px-6">
      <style>{quizCardsCss}</style>
      <header
        className="mb-7 rounded-[20px] px-6 py-8 text-white sm:px-9"
        style={{ background: "linear-gradient(145deg, #081A35, #2a2a4e)" }}
      >
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#c7a052]/20 px-3 py-1.5 text-xs font-bold tracking-wide text-[#e4c585]">
          <Icon n="plane" size={15} /> E190 / BOEING 737 · PRÁCTICA INDEPENDIENTE
        </p>
        <h1 className="font-display text-4xl sm:text-5xl">Aeroméxico</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
          Elige la guía de tu edición y practica con explicaciones. Tu avance de noviembre se
          conserva por separado.
        </p>
        <a
          className="mt-4 inline-block text-sm font-semibold text-[#e4c585] underline underline-offset-4"
          href={ASPA_E190_ENERO_2027}
          target="_blank"
          rel="noopener noreferrer"
        >
          Consultar el proceso en ASPA ↗
        </a>
      </header>

      <section aria-label="Guías por edición" className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <QuizCard
          dark
          cover="/flightdeck/foto-piloto-cabina.webp"
          badge="Nueva guía"
          icon="target"
          titulo="Enero 2027"
          descripcion="Práctica independiente para el temario E190 del primer trimestre de 2027."
          features={[
            `${E190_ENERO_2027_TOTAL} reactivos de opción múltiple`,
            "Elige cuántas preguntas quieres contestar",
            "Explicaciones y referencias a los materiales FAA",
            "Figuras de apoyo después de contestar",
          ]}
          onStart={() => {
            if (eneroDisponible) setPicker("enero");
          }}
          disabled={!eneroDisponible}
          ctaLabel={eneroDisponible ? "Elegir preguntas →" : "Práctica aún no disponible"}
        />
        <QuizCard
          badge="Edición anterior"
          icon="book"
          titulo="Noviembre 2026"
          descripcion="Repasa el banco histórico del Embraer 190 sin reiniciar tu avance."
          features={[
            `${noviembre} reactivos en el banco histórico`,
            "Elige cuántas preguntas quieres contestar",
            "Misma práctica y progreso de la edición anterior",
          ]}
          onStart={() => setPicker("noviembre")}
          ctaLabel="Elegir preguntas →"
        />
        <QuizCard
          dark
          cover="/flightdeck/foto-piloto-cabina.webp"
          badge="Práctica independiente"
          icon="target"
          titulo={B737_TITLE}
          descripcion="Prepárate para el temario del B737 NG/MAX. No es una clave oficial de ASPA."
          features={[
            `${B737_TOTAL} reactivos revisados con explicaciones y referencias`,
            "Elige cuántas preguntas quieres contestar",
            "El avance se guarda aparte de las demás guías",
          ]}
          onStart={() => {
            if (b737Available(counts)) setPicker("b737");
          }}
          disabled={!b737Available(counts)}
          ctaLabel={b737Available(counts) ? "Elegir preguntas →" : "Práctica aún no disponible"}
        />
        <QuizCard
          badge="Sesión combinada"
          icon="target"
          titulo="Mezclar guías E190"
          descripcion="Arma una sesión con preguntas de la guía nueva y de la anterior."
          features={[
            "Elige cuántas preguntas quieres contestar",
            "Reparte cuántas salen de Enero 2027 y cuántas de Noviembre 2026",
          ]}
          onStart={() => {
            if (!eneroDisponible) return;
            if (user && isPaid(user)) setPicker("mix");
            else setUpgradeOpen(true);
          }}
          disabled={!eneroDisponible}
          ctaLabel={eneroDisponible ? "Repartir preguntas →" : "Práctica aún no disponible"}
        />
      </section>
      {picker === "enero" && (
        <ChapterPicker
          code="OFICIAL"
          nombre="Aeroméxico · Enero 2027"
          chapters={[]}
          totalBanco={E190_ENERO_2027_TOTAL}
          searchBase={{ fuente: E190_ENERO_2027, origen: "aeromexico" }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === "noviembre" && (
        <ChapterPicker
          code="OFICIAL"
          nombre="Aeroméxico · Noviembre 2026"
          chapters={[]}
          totalBanco={noviembre}
          searchBase={{ banco: "la", modo: "oficial", origen: "aeromexico" }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === "b737" && (
        <ChapterPicker
          code="OFICIAL"
          nombre={B737_TITLE}
          chapters={[]}
          totalBanco={B737_TOTAL}
          searchBase={{ fuente: B737_DIC_2026, origen: "aeromexico" }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === "mix" && (
        <AeromexicoMixPicker
          eneroDisponibles={E190_ENERO_2027_TOTAL}
          noviembreDisponibles={noviembre}
          onClose={() => setPicker(null)}
        />
      )}
      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        feature="Sesión combinada de Aeroméxico"
        benefit="Con Pro eliges cuántas preguntas contestar y cómo repartirlas entre la guía nueva y la anterior."
        {...(user ? { userId: user.id } : {})}
      />
      <p className="mt-5 text-sm leading-relaxed" style={{ color: "var(--fd-muted, #4A5872)" }}>
        FlightPath es una plataforma independiente. Estas guías son para estudiar; no son un
        solucionario oficial ni indican que el registro esté abierto.
      </p>
    </main>
  );
}
