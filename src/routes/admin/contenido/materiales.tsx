import { createFileRoute } from "@tanstack/react-router";
import { AdminContenidoPage } from "@/components/admin/AdminContenidoPage";

export const Route = createFileRoute("/admin/contenido/materiales")({
  component: () => <AdminContenidoPage tab="materiales" />,
});
