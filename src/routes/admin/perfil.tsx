import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/estudiantes/perfil (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/perfil")({
  beforeLoad: redirectOldAdminRoute("/admin/perfil"),
});
