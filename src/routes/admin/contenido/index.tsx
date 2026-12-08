import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja "Clases y materiales": redirige a /admin/contenido/clases (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/contenido/")({
  beforeLoad: redirectOldAdminRoute("/admin/contenido"),
});
