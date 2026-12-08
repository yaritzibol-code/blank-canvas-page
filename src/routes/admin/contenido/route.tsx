import { createFileRoute } from "@tanstack/react-router";
import { AdminModuleLayout } from "@/components/admin/AdminShell";
import { getClases, getMateriales, getQuestions, useStore } from "@/lib/store";

/** Layout del módulo Contenido: pestañas con su conteo + página. */
export const Route = createFileRoute("/admin/contenido")({
  component: ContenidoLayout,
});

function ContenidoLayout() {
  const clases = useStore(getClases);
  const materiales = useStore(getMateriales);
  const preguntas = useStore(getQuestions);
  return (
    <AdminModuleLayout
      counts={{
        "/admin/contenido/banco": preguntas.length,
        "/admin/contenido/clases": clases.length,
        "/admin/contenido/materiales": materiales.length,
      }}
    />
  );
}
