import { useRef, useState } from "react";
import { Button, Notice } from "@/components/admin/ui";
import { classifyE190Import, parseE190Pack, type EneroQuestion } from "@/lib/e190-import";
import { supa } from "@/lib/store/cloud";
import { applyRemoteContent } from "@/lib/store/sync";
import type { BankQuestion } from "@/lib/store";

type ImportRow = { id: string; data: BankQuestion };

export function Enero2027Import() {
  const [preview, setPreview] = useState<EneroQuestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ message: string; error: boolean } | null>(null);
  const submitting = useRef(false);
  const selection = useRef(0);

  async function readPack(file: File | undefined) {
    const id = ++selection.current;
    setPreview(null);
    setNote(null);
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error("Selecciona el JSON del banco, no el ZIP.");
      const rows = parseE190Pack(await file.text());
      if (id === selection.current) setPreview(rows);
    } catch (error) {
      if (id !== selection.current) return;
      setNote({
        error: true,
        message:
          error instanceof Error && error.name !== "ZodError"
            ? error.message
            : "El JSON no coincide con el paquete de Enero 2027.",
      });
    }
  }

  async function publish() {
    if (!preview || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setNote(null);
    try {
      const cloud = supa();
      if (!cloud)
        throw new Error("Necesitas la sesión de administración de FlightPath en la nube.");
      const check = async (): Promise<ImportRow[]> => {
        const { data, error } = await cloud
          .from("content")
          .select("id,data")
          .eq("collection", "questions")
          .like("id", "fp-e190-2027-%")
          .limit(800);
        if (error) throw new Error("No se pudo comprobar el banco en la nube. Revisa tu sesión.");
        return (data ?? []) as ImportRow[];
      };
      const before = await check();
      if (classifyE190Import(preview, before) === "already-loaded") {
        setNote({
          error: false,
          message: "Los 504 IDs ya existen. No se reemplazó ni se duplicó ningún reactivo.",
        });
        setPreview(null);
        return;
      }
      const timestamp = new Date().toISOString();
      // Una inserción, sin upsert ni borrado; la clave del banco y RLS siguen aplicándose.
      const { error } = await cloud.from("content").insert(
        preview.map((q) => ({
          id: q.id,
          collection: "questions",
          data: { ...q, createdAt: timestamp, updatedAt: timestamp },
        })),
      );
      if (error)
        throw new Error(
          "No se confirmó la carga. Comprueba tu sesión; al reintentar, se verificará si los IDs ya existen.",
        );
      const after = await check();
      if (
        classifyE190Import(preview, after) !== "already-loaded" ||
        after.some(({ data }) => data.status !== "publicada" || !data.cite || !data.eneroEvidence)
      ) {
        throw new Error(
          "La carga no se pudo verificar completa. Recarga y comprueba el banco antes de reenviar.",
        );
      }
      applyRemoteContent(
        "questions",
        after.map(({ data }) => ({ ...data })),
        "merge",
      );
      setPreview(null);
      setNote({
        error: false,
        message:
          "504 reactivos publicados y verificados en la nube. Noviembre 2026 no se modificó.",
      });
    } catch (error) {
      setNote({
        error: true,
        message: error instanceof Error ? error.message : "No se pudo confirmar la publicación.",
      });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-current/15 p-4">
      <summary className="cursor-pointer font-semibold">Cargar Aeroméxico · Enero 2027</summary>
      <p className="mb-3 mt-3 text-sm">
        Selecciona el JSON canónico. La validación no escribe en la nube y la publicación solo toca
        esta edición.
      </p>
      <input
        type="file"
        accept=".json,application/json"
        aria-label="JSON de Aeroméxico Enero 2027"
        disabled={busy}
        onChange={(event) => {
          void readPack(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      {note && <Notice tone={note.error ? "error" : "ok"} title={note.message} />}
      {preview && (
        <div className="mt-4 grid gap-2">
          <p role="status">
            504 reactivos válidos · 42 referencias a figuras · listo para publicar.
          </p>
          <Button variant="primary" disabled={busy} onClick={() => void publish()}>
            {busy ? "Verificando publicación…" : "Publicar 504 reactivos de Enero 2027"}
          </Button>
        </div>
      )}
    </details>
  );
}
