import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RTARI_EVAL_MODEL } from "@/modules/rtari/config";
import { armarExamen, EXAMEN_TOTAL } from "@/modules/rtari/examen";
import { EXTENSIONES_AUDIO, rutaItem } from "@/modules/rtari/rutas";

const schema = z.object({
  sessionId: z.string().uuid(),
  itemIds: z.array(z.string().max(60)).length(EXAMEN_TOTAL),
  clips: z
    .array(
      z.object({
        n: z.number().int().min(1).max(EXAMEN_TOTAL),
        ext: z.enum(EXTENSIONES_AUDIO),
        seg: z.number().min(0).max(120),
        voz: z.boolean(),
      }),
    )
    .max(EXAMEN_TOTAL),
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/rtari/examen/evaluar")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateRequest, loadRouteProfile } = await import("@/lib/route-auth.server");
        const auth = await authenticateRequest(request);
        if (!auth) return json({ error: "unauthorized" }, 401);

        let parsed: z.infer<typeof schema>;
        try {
          parsed = schema.parse(await request.json());
        } catch {
          return json({ error: "bad_request" }, 400);
        }

        const profile = await loadRouteProfile(auth);
        if (!profile.isPro) return json({ error: "requiere_pro" }, 402);

        const { sesionReservada } = await import("@/lib/rtari-saldo.server");
        if (!profile.isAdmin && !(await sesionReservada(auth.userId, parsed.sessionId)))
          return json({ error: "sesion_desconocida" }, 403);

        const { descargarAudio, evaluarExamen, limiteEvaluaciones } =
          await import("@/lib/rtari-eval.server");
        const { checkUserRateLimit, logAiUsage } = await import("@/lib/yaris-openai.server");
        const verdict = await checkUserRateLimit(auth.userId);
        if (!verdict.allowed) return json({ error: "rate_limit", message: verdict.message }, 429);
        if (!profile.isAdmin && (await limiteEvaluaciones(auth.userId)))
          return json({ error: "rate_limit" }, 429);

        const apiKey = process.env["OPENAI_API_KEY"];
        if (!apiKey) return json({ error: "sin_configurar" }, 503);

        const { cargarBancoExamen } = await import("@/lib/rtari-examen.server");
        const banco = await cargarBancoExamen();
        if (!banco) return json({ error: "sin_banco" }, 503);
        const items = armarExamen(parsed.itemIds, banco);
        if (!items) return json({ error: "bad_request", detail: "examen inválido" }, 400);

        const clips = new Map(parsed.clips.map((c) => [c.n, c]));
        const respuestas = await Promise.all(
          items.map(async ({ clave }) => {
            const clip = clips.get(clave.n);
            const bajado = clip
              ? await descargarAudio(
                  [rutaItem(auth.userId, parsed.sessionId, clave.n, clip.ext)],
                  clip.seg,
                )
              : null;
            return { clave, audio: bajado?.audio ?? null, voz: clip?.voz ?? false };
          }),
        );

        const started = Date.now();
        const result = await evaluarExamen(apiKey, respuestas);
        if (result.uso.llamadas > 0)
          await logAiUsage({
            userId: auth.userId,
            materia: "rtari",
            model: result.uso.modelo ?? RTARI_EVAL_MODEL,
            tokensIn: result.uso.tokensIn,
            tokensOut: result.uso.tokensOut,
            costUsd: result.uso.usd,
            latencyMs: Date.now() - started,
            success: result.ok,
            errorMessage: result.ok ? null : `examen ${result.status}: ${result.error}`,
          });
        if (!result.ok) return json({ error: "openai", status: result.status }, 502);
        return json({ debrief: result.debrief });
      },
    },
  },
});
