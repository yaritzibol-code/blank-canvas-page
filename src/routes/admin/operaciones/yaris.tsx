import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/yaris/prompt (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/operaciones/yaris")({
  beforeLoad: redirectOldAdminRoute("/admin/operaciones/yaris"),
});
