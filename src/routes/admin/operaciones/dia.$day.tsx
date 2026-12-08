import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/ingresos/dia/$day (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/operaciones/dia/$day")({
  beforeLoad: redirectOldAdminRoute("/admin/operaciones/dia/$day"),
});
