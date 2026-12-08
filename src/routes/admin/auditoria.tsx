import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/analitica/respuestas (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/auditoria")({
  beforeLoad: redirectOldAdminRoute("/admin/auditoria"),
});
