import { createFileRoute } from "@tanstack/react-router";
import { AdminModuleLayout } from "@/components/admin/AdminShell";

/** Layout del módulo: pestañas (una vez) + página. Ver admin-modules.ts. */
export const Route = createFileRoute("/admin/comunicacion")({
  component: () => <AdminModuleLayout />,
});
