import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/contenido/banco (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/banco")({
  beforeLoad: redirectOldAdminRoute("/admin/banco"),
});
