import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/ajustes/flightpoints (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/gamificacion")({
  beforeLoad: redirectOldAdminRoute("/admin/gamificacion"),
});
