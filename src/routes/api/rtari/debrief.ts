import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RTARI_EVAL_MODEL, RTARI_MAX_PREGUNTAS, RTARI_MAX_TURNOS } from "@/modules/rtari/config";
import { sanitizeQuestionIds } from "@/modules/rtari/questions";
import { EXTENSIONES_AUDIO, rutaAlumno, rutaMezcla } from "@/modules/rtari/rutas";

const schema = z.object({
  sessionId: z.string().uuid().optional(),
  questionIds: z.array(z.string().max(40)).min(1).max(RTARI_MAX_PREGUNTAS),
  turns: z
    .array(
      z.object({
        role: z.enum(["examiner", "candidate"]),
        text: z.string().min(1).max(3000),
      }),
    )
    .min(1)
    .max(RTARI_MAX_TURNOS),
  durationSec: z.number().int().min(0).max(7200),
  ecos: z.number().int().min(0).max(500).default(0),
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/rtari/debrief")({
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

        const { sessionId } = parsed;
        let linkedRun = false;
        if (sessionId) {
          try {
            const { practiceRun } = await import("@/lib/fp/practice.server");
            const run = await practiceRun(auth.userId, sessionId);
            linkedRun =
              run.kind === "rtari" &&
              ["closed", "completed"].includes(run.state) &&
              JSON.stringify(run.config.questionIds) === JSON.stringify(parsed.questionIds);
          } catch {
            linkedRun = false;
          }
        }

        const { descargarAudio, evaluarEntrevista, limiteEvaluaciones } =
          await import("@/lib/rtari-eval.server");
        const { checkUserRateLimit, logAiUsage } = await import("@/lib/yaris-openai.server");

        const verdict = await checkUserRateLimit(auth.userId);
        if (!verdict.allowed) return json({ error: "rate_limit", message: verdict.message }, 429);
        if (!profile.isAdmin && (await limiteEvaluaciones(auth.userId)))
          return json({ error: "rate_limit" }, 429);

        const apiKey = process.env["OPENAI_API_KEY"];
        if (!apiKey) return json({ error: "sin_configurar" }, 503);

        const audio = sessionId
          ? await descargarAudio(
              [
                ...EXTENSIONES_AUDIO.map((e) => rutaAlumno(auth.userId, sessionId, e)),
                ...EXTENSIONES_AUDIO.map((e) => rutaMezcla(auth.userId, sessionId, e)),
              ],
              parsed.durationSec,
            )
          : null;

        const started = Date.now();
        const result = await evaluarEntrevista(apiKey, {
          turns: parsed.turns,
          questions: sanitizeQuestionIds(parsed.questionIds, RTARI_MAX_PREGUNTAS),
          ecos: parsed.ecos,
          audio: audio?.audio ?? null,
          mezcla: audio !== null && !audio.ruta.includes("-alumno."),
        });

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
            errorMessage: result.ok ? null : `debrief ${result.status}: ${result.error}`,
          });
        if (!result.ok) return json({ error: "openai", status: result.status }, 502);

        const { debrief } = result;
        if (sessionId && linkedRun) {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const db = supabaseAdmin as unknown as {
              from: (t: string) => {
                update: (v: unknown) => {
                  eq: (
                    c: string,
                    v: string,
                  ) => {
                    eq: (
                      c: string,
                      v: string,
                    ) => { eq: (c: string, v: string) => Promise<unknown> };
                  };
                };
              };
            };
            await db
              .from("fp_practice_runs")
              .update({ debrief })
              .eq("id", sessionId)
              .eq("user_id", auth.userId)
              .eq("kind", "rtari");
          } catch (error) {
            console.warn("[FlightPoints] Linked evaluation persistence unavailable", error);
          }
        }
        return json({ debrief });
      },
    },
  },
});
