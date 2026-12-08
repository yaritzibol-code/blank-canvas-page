import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/estudiantes/en-vivo (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/usuarios-activos")({
  beforeLoad: redirectOldAdminRoute("/admin/usuarios-activos"),
});
