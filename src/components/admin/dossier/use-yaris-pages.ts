/**
 * Conversaciones con Yaris de un estudiante, paginadas con `adminYarisLogs`
 * (cursor `before` = `created_at` del último mensaje cargado). Con `query`
 * busca en pregunta y respuesta del lado del servidor.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { adminYarisLogs, type YarisLogRow } from "@/lib/audit.functions";
import type { DossierYaris } from "@/lib/admin/dossier";
import { cloudEnabled } from "@/lib/store/cloud";

const PAGE = 60;

export interface YarisPages {
  rows: YarisLogRow[];
  status: "demo" | "loading" | "ok" | "error";
  error: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
}

export function useYarisPages(userId: string, enabled: boolean, query = ""): YarisPages {
  const [rows, setRows] = useState<YarisLogRow[]>([]);
  const [status, setStatus] = useState<YarisPages["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const req = useRef(0);
  const started = useRef<string | null>(null);

  const fetchPage = useCallback(
    async (before: string | null, reset: boolean) => {
      const id = ++req.current;
      try {
        const res = await adminYarisLogs({
          data: {
            userId,
            days: 3650,
            limit: PAGE,
            query: query.trim() || undefined,
            before: before ?? undefined,
          },
        });
        if (id !== req.current) return;
        if ("error" in res) {
          setError(res.error);
          setStatus("error");
          return;
        }
        setRows((prev) => (reset ? res.rows : [...prev, ...res.rows]));
        setHasMore(res.rows.length >= PAGE);
        setStatus("ok");
      } catch (e) {
        if (id !== req.current) return;
        setError(e instanceof Error ? e.message : "No se pudieron leer las conversaciones.");
        setStatus("error");
      } finally {
        if (id === req.current) setLoadingMore(false);
      }
    },
    [userId, query],
  );

  useEffect(() => {
    if (!enabled) return;
    const key = `${userId}#${query.trim()}`;
    if (started.current === key) return;
    if (!cloudEnabled()) {
      setStatus("demo");
      return;
    }
    // Espera a que termine de escribir antes de buscar.
    const t = setTimeout(
      () => {
        started.current = key;
        setStatus("loading");
        setRows([]);
        void fetchPage(null, true);
      },
      query.trim() ? 350 : 0,
    );
    return () => clearTimeout(t);
  }, [enabled, userId, query, fetchPage]);

  const loadMore = useCallback(() => {
    const last = rows[rows.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    void fetchPage(last.created_at, false);
  }, [rows, loadingMore, fetchPage]);

  return { rows, status, error, hasMore, loadingMore, loadMore };
}

export function toDossierYaris(r: YarisLogRow): DossierYaris {
  return {
    id: r.id,
    at: r.created_at,
    pregunta: r.pregunta ?? "",
    respuesta: r.respuesta ?? "",
    materia: r.materia,
    fuente: r.fuente,
    seccion: r.seccion,
    success: r.success,
  };
}
