import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  armarExamen,
  componerExamen,
  EXAMEN_RESERVA_SEG,
  segundosMaximos,
} from "@/modules/rtari/examen";

const schema = z.object({ evitar: z.array(z.string().max(60)).max(120).default([]) });

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/rtari/examen/iniciar")({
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
        if (!process.env["OPENAI_API_KEY"]) return json({ error: "sin_configurar" }, 503);

        const { cargarBancoExamen } = await import("@/lib/rtari-examen.server");
        const banco = await cargarBancoExamen();
        if (!banco) return json({ error: "sin_banco" }, 503);
        const items = armarExamen(componerExamen(banco, parsed.evitar), banco);
        if (!items) return json({ error: "sin_banco" }, 503);
        const publicos = items.map((i) => i.publico);

        const { reservarMinutos } = await import("@/lib/rtari-saldo.server");
        const sessionId = crypto.randomUUID();
        const reserva = await reservarMinutos(
          auth.userId,
          profile.isPro,
          sessionId,
          profile.isAdmin,
          {
            maximo: Math.max(EXAMEN_RESERVA_SEG, segundosMaximos(publicos)),
            minimo: EXAMEN_RESERVA_SEG,
          },
        );
        if (reserva.segundos <= 0)
          return json(
            { error: "sin_minutos", minimoMinutos: Math.ceil(EXAMEN_RESERVA_SEG / 60) },
            429,
          );

        return json({
          sessionId,
          examen: { version: banco.config.version, intro: banco.config.intro, items: publicos },
        });
      },
    },
  },
});
