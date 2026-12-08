import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/comunicacion/avisos (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/notificaciones")({
  beforeLoad: redirectOldAdminRoute("/admin/notificaciones"),
});
