import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/ingresos (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/operaciones/")({
  beforeLoad: redirectOldAdminRoute("/admin/operaciones"),
});
