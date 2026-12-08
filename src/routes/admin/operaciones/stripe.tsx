import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/ingresos/stripe (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/operaciones/stripe")({
  beforeLoad: redirectOldAdminRoute("/admin/operaciones/stripe"),
});
