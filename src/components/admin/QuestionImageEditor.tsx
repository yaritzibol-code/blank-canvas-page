/**
 * Imágenes de una pregunta del Banco: vista previa, cambiar, quitar y añadir.
 * Los cambios se suben al guardar la pregunta (`prepareQuestionImages`).
 *
 * Estilos: clases `adm-qi-*` de `ui-extra-content.css` (las carga el Banco a
 * través de `ui-extra-content.tsx`; este archivo no importa CSS para que su
 * test pueda empaquetarlo).
 */
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Icon } from "@/components/ui/fp-icon";
import "./ui-extra-content.css";
import { supa } from "@/lib/store/cloud";
import { questionImageBucket, questionImageFileError } from "@/lib/question-image-policy";
import { uploadQuestionImage } from "@/lib/admin-question-images.functions";

export interface QuestionImageDraft {
  id: string;
  name?: string;
  file?: File;
}
export function questionImageDrafts(names?: string[]): QuestionImageDraft[] {
  return (names ?? []).map((name, index) => ({ id: `${index}:${name}`, name }));
}

// A retry of the question save reuses its uploaded replacement, never overwrites a shared figure.
const uploaded = new WeakMap<File, Map<string, string>>();
export async function prepareQuestionImages(
  drafts: QuestionImageDraft[],
  fuente?: string,
): Promise<string[]> {
  const names: string[] = [];
  for (const draft of drafts) {
    if (!draft.file) {
      if (draft.name) names.push(draft.name);
      continue;
    }
    const bucket = questionImageBucket(fuente);
    let name = uploaded.get(draft.file)?.get(bucket);
    if (!name) {
      const data = new FormData();
      data.set("image", draft.file);
      if (fuente) data.set("fuente", fuente);
      const result = await uploadQuestionImage({ data });
      if ("error" in result) throw new Error(result.error);
      name = result.name;
      const cache = uploaded.get(draft.file) ?? new Map<string, string>();
      cache.set(bucket, name);
      uploaded.set(draft.file, cache);
    }
    names.push(name);
  }
  return names;
}

function ImagePreview({ draft, fuente }: { draft: QuestionImageDraft; fuente?: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setUrl("");
    setError(false);
    if (draft.file) {
      const local = URL.createObjectURL(draft.file);
      setUrl(local);
      return () => {
        URL.revokeObjectURL(local);
      };
    }
    void (async () => {
      try {
        const s = supa();
        if (!s || !draft.name) throw new Error("No image");
        const { data, error } = await s.storage
          .from(questionImageBucket(fuente))
          .createSignedUrl(draft.name, 3600);
        if (alive) {
          if (error || !data?.signedUrl) setError(true);
          else setUrl(data.signedUrl);
        }
      } catch {
        if (alive) setError(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [draft.name, draft.file, fuente, retry]);
  if (error)
    return (
      <div className="adm-qi-frame is-dim" role="status">
        <Icon n="alert" size={18} />
        No se pudo cargar la imagen. Puedes cambiarla o quitarla.
        <button
          type="button"
          className="adm-btn adm-btn-ghost is-sm"
          onClick={() => setRetry((n) => n + 1)}
        >
          <Icon n="refresh" size={14} /> Reintentar imagen
        </button>
      </div>
    );
  if (!url)
    return (
      <div className="adm-qi-frame is-dim" role="status">
        <span className="adm-spinner" aria-hidden="true" />
        Cargando imagen…
      </div>
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="adm-qi-frame"
      title="Ver imagen en tamaño completo"
    >
      <img
        src={url}
        alt={`Imagen de la pregunta: ${draft.file?.name ?? draft.name}`}
        onError={() => setError(true)}
      />
    </a>
  );
}

export function QuestionImageEditor({
  drafts,
  fuente,
  disabled,
  onChange,
}: {
  drafts: QuestionImageDraft[];
  fuente?: string;
  disabled?: boolean;
  onChange: (next: QuestionImageDraft[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const replace = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = (id: string | null) => {
    replace.current = id;
    setError(null);
    input.current?.click();
  };
  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || disabled) return;
    const invalid = questionImageFileError(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    const next = { id: replace.current ?? crypto.randomUUID(), file };
    onChange(
      replace.current
        ? drafts.map((d) => (d.id === replace.current ? next : d))
        : [...drafts, next],
    );
  };
  return (
    <section aria-label="Imágenes de la pregunta" style={{ display: "grid", gap: 10, minWidth: 0 }}>
      <input
        ref={input}
        type="file"
        aria-label="Seleccionar imagen de la pregunta"
        accept="image/png,image/jpeg,image/webp"
        onChange={picked}
        disabled={disabled}
        hidden
      />
      {drafts.length > 0 && (
        <div className="adm-qi-grid">
          {drafts.map((draft, index) => (
            <div key={draft.id} className={`adm-qi-card${draft.file ? " is-pending" : ""}`}>
              <ImagePreview draft={draft} fuente={fuente} />
              <div className="adm-qi-name" title={draft.file?.name ?? draft.name}>
                <span>
                  Imagen {index + 1} · {draft.file?.name ?? draft.name}
                </span>
                {draft.file && (
                  <span className="adm-pill is-sm adm-tone-gold">
                    <span>Cambio pendiente</span>
                  </span>
                )}
              </div>
              <div className="adm-btn-row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary is-sm"
                  disabled={disabled}
                  onClick={() => choose(draft.id)}
                >
                  <Icon n="refresh" size={14} /> Cambiar imagen
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost is-sm"
                  disabled={disabled}
                  onClick={() => onChange(drafts.filter((d) => d.id !== draft.id))}
                >
                  <Icon n="trash" size={14} /> Quitar imagen
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <button type="button" className="adm-qi-add" disabled={disabled} onClick={() => choose(null)}>
        <Icon n="upload" size={16} />
        {drafts.length === 0 ? "Esta pregunta no tiene imagen · Añadir imagen" : "Añadir imagen"}
      </button>
      <p className="adm-hint" style={{ margin: 0 }}>
        PNG, JPG o WebP · Máximo 8 MB. Los cambios (añadir, cambiar o quitar) se aplican al guardar
        la pregunta.
      </p>
      {error && (
        <p role="alert" className="adm-error-text" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </section>
  );
}
