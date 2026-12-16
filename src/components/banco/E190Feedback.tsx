import type { BankQuestion } from "@/lib/store";
import figures from "./e190-figures.json";

const BASE = "/flightdeck/e190-enero-2027/";

export function E190Feedback({
  evidence,
}: {
  evidence: NonNullable<BankQuestion["eneroEvidence"]>;
}) {
  return (
    <div className="mt-3 space-y-3 text-sm" style={{ color: "var(--fd-text, #163D70)" }}>
      {evidence.excerpt && (
        <figure className="rounded-lg border border-current/15 p-3">
          <figcaption className="mb-1 text-xs font-semibold">
            {evidence.manual} · p. {evidence.pdfPage} del PDF
          </figcaption>
          <blockquote lang="en">{evidence.excerpt}</blockquote>
        </figure>
      )}
      {evidence.figures.map((key) => {
        if (!Object.prototype.hasOwnProperty.call(figures, key)) return null;
        const figure = figures[key as keyof typeof figures];
        return (
          <figure key={key} className="overflow-hidden rounded-lg border border-current/15 p-3">
            <a href={`${BASE}${key}.webp`} target="_blank" rel="noopener noreferrer">
              <img
                src={`${BASE}${key}.webp`}
                width={figure.width}
                height={figure.height}
                alt={figure.alt}
                decoding="async"
                loading="lazy"
                className="h-auto w-full rounded-md bg-white"
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            </a>
            <figcaption className="mt-2">
              <p className="text-xs font-semibold">
                FAA · {figure.file} · figura {figure.figure} · p. {figure.pdfPage} del PDF
              </p>
              <p className="mt-1 leading-relaxed">{figure.explanation}</p>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
