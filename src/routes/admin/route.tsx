import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router";
import { AdminFrame } from "@/components/admin/AdminShell";

/**
 * Layout del panel admin: el marco (menú, barra superior, guard de rol) se
 * monta una vez. La revisión de Learning Paths es pantalla completa y queda
 * fuera del marco (ver `__root.tsx`).
 */
export const Route = createFileRoute("/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  const { pathname } = useLocation();
  if (pathname.replace(/\/$/, "") === "/admin/revision-learning-paths") return <Outlet />;
  return <AdminFrame />;
}
