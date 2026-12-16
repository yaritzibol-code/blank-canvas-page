/**
 * Láminas de una pregunta (manual Jeppesen).
 *
 * Las imágenes viven en el bucket privado `jeppesen-images` con el mismo
 * nombre que trae el reactivo (ej. `jeppesen_gam_page_0174.png`), así que se
 * piden URLs firmadas al vuelo para el estudiante con sesión iniciada.
 */
import { useEffect, useState } from "react";
import { supa } from "@/lib/store/cloud";
import { questionImageBucket } from "@/lib/question-image-policy";

const TTL = 60 * 60; // 1 hora

const signed = new Map<string, { url: string; expires: number }>();

/**
 * Marco con altura reservada: la lámina entra encima del esqueleto sin mover
 * el resto de la pregunta (evita CLS mientras se firma y descarga la imagen).
 */
function Frame({ children, adminReview = false }: { children: React.ReactNode; adminReview?: boolean }) {
  return (
    <div
      style={{
        position: "relative", width: "100%", minHeight: adminReview ? 120 : 320, borderRadius: "var(--fd-radius, 12px)",
        overflow: "hidden", background: "var(--fd-panel, white)", border: "1px solid var(--fd-border, #EEE1C5)",
      }}
    >
      {children}
    </div>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute", inset: 0, display: "grid", placeItems: "center",
        background: "linear-gradient(100deg, rgba(8,26,53,.06) 30%, rgba(199,160,82,.16) 50%, rgba(8,26,53,.06) 70%)",
        backgroundSize: "220% 100%", animation: "fp-figure-shimmer 1.35s ease-in-out infinite",
        font: "8px 'JetBrains Mono', monospace", letterSpacing: ".2em", color: "var(--fd-muted, #7E90AD)",
      }}
    >
      {label}
    </div>
  );
}

type Props = {
  files?: string[];
  fuente?: string;
  fallbackSrc?: string;
  adminReview?: boolean;
};

export function QuestionImages({ files, fuente, ...props }: Props) {
  if (!files?.length) return null;
  const bucket = questionImageBucket(fuente);
  const label = fuente === "ATP" ? "Figura del suplemento FAA (AKTS)"
    : fuente === "LAOF" ? "Figura de la guía Embraer 190" : "Lámina de estudio";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 22 }}>
      {files.map((name, i) => (
        <QuestionImage
          key={JSON.stringify([bucket, name, i])}
          bucket={bucket}
          name={name}
          alt={`${label} ${i + 1} de ${files.length}`}
          first={i === 0}
          {...props}
        />
      ))}
    </div>
  );
}

// Cada archivo conserva su lugar incluso si otro falla o termina antes.
function QuestionImage({ bucket, name, alt, first, fallbackSrc, adminReview = false }:
  Pick<Props, "fallbackSrc" | "adminReview"> & {
    bucket: string; name: string; alt: string; first: boolean;
  }) {
  const key = `${bucket}/${name}`;
  const [url, setUrl] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  function retry() {
    signed.delete(key);
    setLoaded(false);
    setFailed(false);
    setUrl(undefined);
    setAttempt(n => n + 1);
  }

  useEffect(() => {
    let active = true;
    const cached = signed.get(key);
    if (attempt === 0 && cached && cached.expires > Date.now()) {
      setUrl(cached.url);
      return;
    }
    signed.delete(key);

    async function sign() {
      for (let i = 0; i < 3 && active; i++) {
        const expires = Date.now() + (TTL - 60) * 1000;
        try {
          const result = await supa()?.storage.from(bucket).createSignedUrl(name, TTL);
          if (!active) return;
          if (!result?.error && result?.data?.signedUrl) {
            const url = result.data.signedUrl;
            signed.set(key, { url, expires });
            setUrl(url);
            return;
          }
        } catch {
          // La red puede fallar también antes de recibir respuesta de Storage.
        }
        if (active && i < 2) await new Promise(resolve => setTimeout(resolve, 400 * (i + 1)));
      }
      if (active) setFailed(true);
    }
    void sign();
    return () => { active = false; };
  }, [key, bucket, name, attempt]);

  if (!url || failed) {
    return (
      <Frame adminReview={adminReview}>
        {fallbackSrc && (
          <img src={fallbackSrc} alt="" aria-hidden
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.22 }} />
        )}
        {failed ? (
          <div style={{ position: "relative", minHeight: adminReview ? 120 : 320, display: "grid", placeContent: "center", gap: 10, padding: 12, textAlign: "center" }}>
            <p role="status" style={{ margin: 0, overflowWrap: "anywhere" }}>
              No se pudo cargar la imagen. {adminReview ? name : alt}
            </p>
            <button type="button" onClick={retry} style={{ minHeight: 44, cursor: "pointer", fontWeight: 700 }}>
              Reintentar
            </button>
          </div>
        ) : <Skeleton label="CARGANDO LÁMINA" />}
      </Frame>
    );
  }

  return (
    <a href={url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
      <Frame adminReview={adminReview}>
        {!loaded && <Skeleton label="CARGANDO LÁMINA" />}
        <img
          src={url}
          alt={alt}
          loading={first ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => {
            // Una URL vencida o un fallo de descarga no implica que falte el archivo.
            if (attempt === 0) retry();
            else {
              signed.delete(key);
              setFailed(true);
            }
          }}
          style={{
            display: "block",
            width: "100%",
            height: adminReview ? "auto" : undefined,
            maxHeight: adminReview ? "none" : 460,
            minHeight: adminReview ? undefined : 320,
            objectFit: "contain",
            background: "var(--fd-panel, white)",
            opacity: loaded ? 1 : 0,
            transform: loaded ? "scale(1)" : "scale(1.012)",
            transition: "opacity .38s ease, transform .38s ease",
          }}
        />
      </Frame>
    </a>
  );
}
