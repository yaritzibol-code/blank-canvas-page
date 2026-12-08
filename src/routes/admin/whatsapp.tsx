import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/comunicacion/whatsapp (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/whatsapp")({
  beforeLoad: redirectOldAdminRoute("/admin/whatsapp"),
});
