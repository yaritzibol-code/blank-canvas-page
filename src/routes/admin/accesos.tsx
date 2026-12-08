import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/estudiantes/vencimientos (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/accesos")({
  beforeLoad: redirectOldAdminRoute("/admin/accesos"),
});
