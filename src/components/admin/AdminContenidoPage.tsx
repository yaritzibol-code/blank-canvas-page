/**
 * Panel Admin — Clases y materiales (PRD 9.7).
 * Desde la fase 3 son dos pestañas del módulo Contenido
 * (`/admin/contenido/clases` y `/admin/contenido/materiales`); esta pantalla
 * recibe cuál mostrar.
 */
import { useState, type ReactNode } from "react";
import { uploadLibraryPdf } from "@/lib/library-materials.functions";
import { Icon } from "@/components/ui/fp-icon";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  FormField,
  HelpTip,
  IconButton,
  KpiGrid,
  KpiTile,
  Notice,
  Pager,
  Pill,
  SearchInput,
  Segmented,
  SelectInput,
  TextArea,
  TextInput,
  Toggle,
  type Column,
} from "@/components/admin/ui";
import { StatusPill } from "@/components/admin/ui-extra-content";
import {
  deleteClase,
  deleteMaterial,
  getClases,
  getMateriales,
  MATERIAS_DEF,
  materiaBySlug,
  nowISO,
  saveClase,
  saveMaterial,
  uid,
  useStore,
  type Clase,
  type ContentStatus,
  type Material,
} from "@/lib/store";

interface ClaseForm {
  titulo: string;
  descripcion: string;
  materia: string;
  duracionMin: string;
  orden: string;
  videoUrl: string;
  status: ContentStatus;
}

interface MaterialForm {
  titulo: string;
  autor: string;
  materia: string;
  badge: string;
  pages: string;
  fileUrl: string;
  coverUrl: string;
  descargable: boolean;
  imprimible: boolean;
  muestraGratis: boolean;
  status: ContentStatus;
}

type EstadoFiltro = "todos" | ContentStatus;
const STATUS_OPTIONS: { value: ContentStatus; label: string }[] = [
  { value: "borrador", label: "Borrador" },
  { value: "publicada", label: "Publicada" },
  { value: "oculta", label: "Oculta" },
];
const materiaLabel = (slug: string, fallback = "General") =>
  slug ? (materiaBySlug(slug)?.name ?? slug) : fallback;

function RowActions({
  name,
  status,
  onEdit,
  onToggle,
  onDelete,
}: {
  name: string;
  status: ContentStatus;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <span className="adm-qb-actions">
      <IconButton icon="pencil" size="sm" label={`Editar ${name}`} onClick={onEdit} />
      <IconButton
        icon={status === "publicada" ? "eyeOff" : "eye"}
        size="sm"
        label={status === "publicada" ? `Ocultar ${name}` : `Publicar ${name}`}
        onClick={onToggle}
      />
      <IconButton
        icon="trash"
        size="sm"
        className="is-danger"
        label={`Eliminar ${name}`}
        onClick={onDelete}
      />
    </span>
  );
}

const CONTENT_PAGE = 25;

function StatusFilter({
  value,
  onChange,
  counts,
}: {
  value: EstadoFiltro;
  onChange: (v: EstadoFiltro) => void;
  counts: Record<EstadoFiltro, number>;
}) {
  return (
    <Segmented
      label="Estado"
      value={value}
      onChange={onChange}
      options={[
        { value: "todos", label: "Todos", count: counts.todos },
        { value: "publicada", label: "Publicadas", count: counts.publicada },
        { value: "borrador", label: "Borrador", count: counts.borrador },
        { value: "oculta", label: "Ocultas", count: counts.oculta },
      ]}
    />
  );
}

function countStatus(items: { status: ContentStatus }[]): Record<EstadoFiltro, number> {
  return {
    todos: items.length,
    publicada: items.filter((x) => x.status === "publicada").length,
    borrador: items.filter((x) => x.status === "borrador").length,
    oculta: items.filter((x) => x.status === "oculta").length,
  };
}

export function AdminContenidoPage({ tab }: { tab: "clases" | "materiales" }) {
  const { flash, showFlash } = useFlash();

  const clases = useStore(getClases);
  const materiales = useStore(getMateriales);

  const [fMateriaClases, setFMateriaClases] = useState("todas");
  const [qClases, setQClases] = useState("");
  const [fEstadoClases, setFEstadoClases] = useState<EstadoFiltro>("todos");
  const [qMat, setQMat] = useState("");
  const [fEstadoMat, setFEstadoMat] = useState<EstadoFiltro>("todos");
  // Páginas de 25 (las listas largas hacían la pantalla interminable).
  const [pageClases, setPageClases] = useState(0);
  const [pageMat, setPageMat] = useState(0);

  const [claseId, setClaseId] = useState<string | null>(null);
  const [claseForm, setClaseForm] = useState<ClaseForm | null>(null);
  const [claseErr, setClaseErr] = useState<string | null>(null);

  const [matId, setMatId] = useState<string | null>(null);
  const [matDraftId, setMatDraftId] = useState("");
  const [matForm, setMatForm] = useState<MaterialForm | null>(null);
  const [matErr, setMatErr] = useState<string | null>(null);
  const [matPdf, setMatPdf] = useState<File | null>(null);
  const [savingMat, setSavingMat] = useState(false);

  const [toDelete, setToDelete] = useState<
    { kind: "clase"; item: Clase } | { kind: "material"; item: Material } | null
  >(null);

  /* ───────── Clases ───────── */

  const orderedClases = clases
    .filter((c) => fMateriaClases === "todas" || c.materia === fMateriaClases)
    .sort((a, b) => {
      const ia = MATERIAS_DEF.findIndex((m) => m.slug === a.materia);
      const ib = MATERIAS_DEF.findIndex((m) => m.slug === b.materia);
      if (ia !== ib) return ia - ib;
      return a.orden - b.orden;
    });
  const qc = qClases.trim().toLowerCase();
  const visibleClases = orderedClases.filter(
    (c) =>
      (fEstadoClases === "todos" || c.status === fEstadoClases) &&
      (!qc || c.titulo.toLowerCase().includes(qc) || c.descripcion.toLowerCase().includes(qc)),
  );
  const clasesPages = Math.max(1, Math.ceil(visibleClases.length / CONTENT_PAGE));
  const clasesPage = Math.min(pageClases, clasesPages - 1);
  const pagedClases = visibleClases.slice(
    clasesPage * CONTENT_PAGE,
    (clasesPage + 1) * CONTENT_PAGE,
  );

  const openNewClase = () => {
    setClaseId(null);
    setClaseForm({
      titulo: "",
      descripcion: "",
      materia: MATERIAS_DEF[0].slug,
      duracionMin: "30",
      orden: "1",
      videoUrl: "",
      status: "borrador",
    });
    setClaseErr(null);
  };

  const openEditClase = (c: Clase) => {
    setClaseId(c.id);
    setClaseForm({
      titulo: c.titulo,
      descripcion: c.descripcion,
      materia: c.materia,
      duracionMin: String(c.duracionMin),
      orden: String(c.orden),
      videoUrl: c.videoUrl,
      status: c.status,
    });
    setClaseErr(null);
  };

  const saveClaseForm = () => {
    if (!claseForm) return;
    if (!claseForm.titulo.trim()) return setClaseErr("La clase necesita un título.");
    if (!claseForm.materia) return setClaseErr("Selecciona la materia.");
    const orig = claseId ? clases.find((c) => c.id === claseId) : null;
    saveClase({
      id: orig?.id ?? uid("clase"),
      materia: claseForm.materia,
      titulo: claseForm.titulo.trim(),
      descripcion: claseForm.descripcion.trim(),
      duracionMin: Math.max(0, parseInt(claseForm.duracionMin, 10) || 0),
      orden: Math.max(1, parseInt(claseForm.orden, 10) || 1),
      videoUrl: claseForm.videoUrl.trim(),
      status: claseForm.status,
      createdAt: orig?.createdAt ?? nowISO(),
      updatedAt: nowISO(),
    });
    setClaseForm(null);
    setClaseId(null);
    showFlash(orig ? "Clase actualizada" : "Clase agregada");
  };

  const toggleClase = (c: Clase) => {
    const next: ContentStatus = c.status === "publicada" ? "oculta" : "publicada";
    saveClase({ ...c, status: next });
    showFlash(next === "publicada" ? "Clase publicada" : "Clase oculta");
  };

  /** Se llama desde el diálogo de confirmación: no se puede deshacer. */
  const removeClase = (c: Clase) => {
    deleteClase(c.id);
    showFlash("Clase eliminada", true);
  };

  /* ───────── Materiales ───────── */

  const qm = qMat.trim().toLowerCase();
  const visibleMat = materiales.filter(
    (m) =>
      (fEstadoMat === "todos" || m.status === fEstadoMat) &&
      (!qm || m.titulo.toLowerCase().includes(qm) || m.autor.toLowerCase().includes(qm)),
  );
  const matPages = Math.max(1, Math.ceil(visibleMat.length / CONTENT_PAGE));
  const matPage = Math.min(pageMat, matPages - 1);
  const pagedMat = visibleMat.slice(matPage * CONTENT_PAGE, (matPage + 1) * CONTENT_PAGE);

  const openNewMat = () => {
    setMatId(null);
    setMatDraftId(uid("mat"));
    setMatForm({
      titulo: "",
      autor: "",
      materia: "",
      badge: "",
      pages: "0",
      fileUrl: "",
      coverUrl: "",
      descargable: true,
      imprimible: false,
      muestraGratis: false,
      status: "borrador",
    });
    setMatErr(null);
    setMatPdf(null);
  };

  const openEditMat = (m: Material) => {
    setMatId(m.id);
    setMatDraftId("");
    setMatForm({
      titulo: m.titulo,
      autor: m.autor,
      materia: m.materia,
      badge: m.badge,
      pages: String(m.pages),
      fileUrl: m.fileUrl,
      coverUrl: m.coverUrl ?? "",
      descargable: m.descargable,
      imprimible: m.imprimible,
      muestraGratis: m.muestraGratis,
      status: m.status,
    });
    setMatErr(null);
    setMatPdf(null);
  };

  const saveMatForm = async () => {
    if (!matForm || savingMat) return;
    if (!matForm.titulo.trim()) return setMatErr("El material necesita un título.");
    if (!matPdf && !matForm.fileUrl.trim()) return setMatErr("Selecciona un PDF o escribe su URL.");
    setSavingMat(true);
    setMatErr(null);
    try {
      const orig = matId ? materiales.find((m) => m.id === matId) : null;
      const material: Material = {
        id: orig?.id ?? matDraftId,
        titulo: matForm.titulo.trim(),
        autor: matForm.autor.trim(),
        materia: matForm.materia,
        tags: orig?.tags ?? [],
        badge: matForm.badge.trim(),
        badgeColor: orig?.badgeColor ?? "#C7A052",
        emoji: orig?.emoji ?? "doc",
        gradient: orig?.gradient ?? "linear-gradient(135deg,#667eea,#764ba2)",
        pages: Math.max(0, parseInt(matForm.pages, 10) || 0),
        fileUrl: matForm.fileUrl.trim(),
        coverUrl: matForm.coverUrl.trim(),
        descargable: matForm.descargable,
        imprimible: matForm.imprimible,
        muestraGratis: matForm.muestraGratis,
        status: matForm.status,
        createdAt: orig?.createdAt ?? nowISO(),
        updatedAt: nowISO(),
      };
      if (matPdf) {
        const data = new FormData();
        data.set("pdf", matPdf);
        data.set("material", JSON.stringify(material));
        const uploaded = await uploadLibraryPdf({ data });
        if ("error" in uploaded) throw new Error(uploaded.error);
        material.fileUrl = uploaded.fileUrl;
      }
      saveMaterial(material);
      setMatForm(null);
      setMatId(null);
      setMatDraftId("");
      setMatPdf(null);
      showFlash(orig ? "Material actualizado" : "Material agregado");
    } catch (error) {
      setMatErr(error instanceof Error ? error.message : "No se pudo guardar el material.");
    } finally {
      setSavingMat(false);
    }
  };

  const toggleMat = (m: Material) => {
    const next: ContentStatus = m.status === "publicada" ? "oculta" : "publicada";
    saveMaterial({ ...m, status: next });
    showFlash(next === "publicada" ? "Material publicado" : "Material oculto");
  };

  /** Se llama desde el diálogo de confirmación: no se puede deshacer. */
  const removeMat = (m: Material) => {
    deleteMaterial(m.id);
    showFlash("Material eliminado", true);
  };

  /* ───────── Tablas ───────── */

  const claseCols: Column<Clase>[] = [
    {
      key: "orden",
      header: "#",
      width: 72,
      cell: (c) => (
        <span className="adm-ct-order" title={`Orden ${c.orden} dentro de la materia`}>
          {c.orden}
        </span>
      ),
    },
    {
      key: "clase",
      header: "Clase",
      cell: (c) => (
        <span className="adm-cell-main" style={{ maxWidth: 340 }}>
          <span
            className={`adm-ct-thumb${c.videoUrl ? " is-on" : ""}`}
            title={c.videoUrl ? "Con video" : "Sin video"}
            aria-hidden="true"
          >
            <Icon n="play" size={16} />
          </span>
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title" title={c.titulo}>
              {c.titulo}
            </span>
            <span className="adm-cell-sub" title={c.descripcion}>
              {c.descripcion || "Sin descripción"}
            </span>
          </span>
        </span>
      ),
    },
    { key: "materia", header: "Materia", cell: (c) => materiaLabel(c.materia, c.materia) },
    {
      key: "duracion",
      header: "Duración",
      detail: true,
      numeric: true,
      align: "right",
      cell: (c) => `${c.duracionMin} min`,
    },
    {
      key: "video",
      header: "Video",
      width: 120,
      cell: (c) =>
        c.videoUrl ? (
          <Pill size="sm" tone="success" icon="check">
            Con video
          </Pill>
        ) : (
          <Pill size="sm" tone="warning" icon="alert">
            Sin video
          </Pill>
        ),
    },
    {
      key: "estado",
      header: "Estado",
      width: 120,
      cell: (c) => <StatusPill status={c.status} />,
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      width: 124,
      cell: (c) => (
        <RowActions
          name={`la clase ${c.titulo}`}
          status={c.status}
          onEdit={() => openEditClase(c)}
          onToggle={() => toggleClase(c)}
          onDelete={() => setToDelete({ kind: "clase", item: c })}
        />
      ),
    },
  ];

  const permiso = (on: boolean, label: string) => (
    <Pill size="sm" tone={on ? "success" : "neutral"} icon={on ? "check" : "close"}>
      {label}
    </Pill>
  );

  const matCols: Column<Material>[] = [
    {
      key: "material",
      header: "Material",
      cell: (m) => (
        <span className="adm-cell-main" style={{ maxWidth: 320 }}>
          <span className="adm-ct-thumb is-on" aria-hidden="true">
            <Icon n="doc" size={16} />
          </span>
          <span style={{ minWidth: 0 }}>
            <span className="adm-cell-title" title={m.titulo}>
              {m.titulo}
            </span>
            <span className="adm-cell-sub">
              {m.autor || "Sin autor"}
              {m.pages > 0 ? ` · ${m.pages} págs.` : ""}
            </span>
          </span>
        </span>
      ),
    },
    { key: "materia", header: "Materia", cell: (m) => materiaLabel(m.materia) },
    {
      key: "permisos",
      header: "Permisos",
      cell: (m) => (
        <span className="adm-qb-tags">
          {permiso(m.descargable, "Descarga")}
          {permiso(m.imprimible, "Impresión")}
        </span>
      ),
    },
    {
      key: "etiquetas",
      header: "Etiquetas",
      cell: (m) =>
        m.badge || m.muestraGratis ? (
          <span className="adm-qb-tags">
            {m.badge && (
              <Pill size="sm" color={m.badgeColor || "#C7A052"}>
                {m.badge}
              </Pill>
            )}
            {m.muestraGratis && (
              <Pill size="sm" tone="violet" icon="star">
                Muestra gratis
              </Pill>
            )}
          </span>
        ) : (
          <span className="adm-muted">—</span>
        ),
    },
    { key: "estado", header: "Estado", cell: (m) => <StatusPill status={m.status} /> },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      width: 124,
      cell: (m) => (
        <RowActions
          name={`el material ${m.titulo}`}
          status={m.status}
          onEdit={() => openEditMat(m)}
          onToggle={() => toggleMat(m)}
          onDelete={() => setToDelete({ kind: "material", item: m })}
        />
      ),
    },
  ];

  const cardActions = (actions: ReactNode) => (
    <div
      className="adm-card-row-meta"
      style={{ justifyContent: "flex-end", paddingTop: 10, borderTop: "1px solid var(--adm-line)" }}
      onClick={(e) => e.stopPropagation()}
    >
      {actions}
    </div>
  );

  const clasesCount = countStatus(orderedClases);
  const matCount = countStatus(materiales);
  const sinVideo = clases.filter((c) => !c.videoUrl).length;
  const clasesPub = clases.filter((c) => c.status === "publicada").length;
  const matPub = materiales.filter((m) => m.status === "publicada").length;
  const muestras = materiales.filter((m) => m.muestraGratis).length;

  return (
    <AdminShell
      title={tab === "clases" ? "Clases" : "Materiales"}
      active={tab === "clases" ? "contenido" : "contenido_materiales"}
      maxWidth={1320}
      description="Clases grabadas por materia y materiales de la Biblioteca. Lo publicado es lo que ven las alumnas."
    >
      <Flash flash={flash} />
      <div className="adm-stack">
        <KpiGrid compact>
          <KpiTile
            compact
            icon="play"
            tone="gold"
            label="Clases publicadas"
            value={clasesPub}
            unit={`de ${clases.length}`}
          />
          <KpiTile
            compact
            icon="alert"
            tone={sinVideo > 0 ? "warning" : "success"}
            label="Clases sin video"
            value={sinVideo}
            hint={sinVideo > 0 ? "Revisa el enlace del video" : "Todas tienen video"}
          />
          <KpiTile
            compact
            icon="library"
            tone="info"
            label="Materiales publicados"
            value={matPub}
            unit={`de ${materiales.length}`}
          />
          <KpiTile
            compact
            icon="star"
            tone="violet"
            label="Muestras gratis"
            value={muestras}
            hint="Visibles con plan básico"
          />
        </KpiGrid>

        {/* ───────── CLASES ───────── */}
        {tab === "clases" && (
          <div className="adm-stack">
            <div className="adm-filter-panel adm-x-fit">
              <div className="adm-toolbar">
                <SearchInput
                  className="adm-grow"
                  value={qClases}
                  onChange={setQClases}
                  placeholder="Buscar clase por título o descripción"
                  label="Buscar clases"
                />
                <SelectInput
                  value={fMateriaClases}
                  aria-label="Materia"
                  onChange={(e) => setFMateriaClases(e.target.value)}
                  style={{ width: "auto", flex: "1 1 200px", maxWidth: 280 }}
                >
                  <option value="todas">Materia: todas</option>
                  {MATERIAS_DEF.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.name}
                    </option>
                  ))}
                </SelectInput>
                <Button variant="primary" icon="plus" onClick={openNewClase}>
                  Agregar clase
                </Button>
              </div>
              <div className="adm-filter-extra">
                <StatusFilter
                  value={fEstadoClases}
                  onChange={setFEstadoClases}
                  counts={clasesCount}
                />
                <HelpTip label="Quién ve las clases publicadas">
                  Las clases publicadas aparecen a los estudiantes con desbloqueo progresivo; el
                  estudiante básico solo ve la primera de cada materia.
                </HelpTip>
              </div>
            </div>
            <DataTable
              caption="Clases grabadas, por materia y orden"
              columns={claseCols}
              rows={pagedClases}
              rowKey={(c) => c.id}
              onRowClick={openEditClase}
              rowLabel={(c) => `Editar la clase ${c.titulo}`}
              selectedKey={claseForm ? claseId : null}
              minWidth={820}
              cardDetails={false}
              empty={{
                icon: "play",
                title: clases.length === 0 ? "Aún no hay clases" : "Ninguna clase coincide",
                text:
                  clases.length === 0
                    ? "Agrega la primera clase grabada."
                    : fMateriaClases !== "todas"
                      ? "No hay clases en esta materia con ese filtro."
                      : "Prueba con otra búsqueda o estado.",
                action:
                  clases.length === 0 ? (
                    <Button variant="primary" icon="plus" onClick={openNewClase}>
                      Agregar clase
                    </Button>
                  ) : undefined,
              }}
              renderCard={(c) => (
                <>
                  <div className="adm-card-row-head">
                    <span className="adm-cell-main">
                      <span
                        className={`adm-ct-thumb${c.videoUrl ? " is-on" : ""}`}
                        aria-hidden="true"
                      >
                        <Icon n="play" size={16} />
                      </span>
                      <span style={{ minWidth: 0 }}>
                        <span className="adm-cell-title" style={{ whiteSpace: "normal" }}>
                          {c.titulo}
                        </span>
                        <span className="adm-cell-sub">
                          {materiaLabel(c.materia, c.materia)} · Orden {c.orden} · {c.duracionMin}{" "}
                          min
                        </span>
                      </span>
                    </span>
                  </div>
                  <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                    <StatusPill status={c.status} />
                    {!c.videoUrl && (
                      <Pill size="sm" tone="warning" icon="alert">
                        Sin video
                      </Pill>
                    )}
                  </div>
                  {cardActions(
                    <RowActions
                      name={`la clase ${c.titulo}`}
                      status={c.status}
                      onEdit={() => openEditClase(c)}
                      onToggle={() => toggleClase(c)}
                      onDelete={() => setToDelete({ kind: "clase", item: c })}
                    />,
                  )}
                </>
              )}
            />
            <Pager
              page={clasesPage}
              totalPages={clasesPages}
              onPage={setPageClases}
              total={visibleClases.length}
              pageSize={CONTENT_PAGE}
              noun="clases"
            />
          </div>
        )}

        {/* ───────── MATERIALES ───────── */}
        {tab === "materiales" && (
          <div className="adm-stack">
            <div className="adm-filter-panel adm-x-fit">
              <div className="adm-toolbar">
                <SearchInput
                  className="adm-grow"
                  value={qMat}
                  onChange={setQMat}
                  placeholder="Buscar por título o autor"
                  label="Buscar materiales"
                />
                <Button variant="primary" icon="plus" onClick={openNewMat}>
                  Agregar material
                </Button>
              </div>
              <div className="adm-filter-extra">
                <StatusFilter value={fEstadoMat} onChange={setFEstadoMat} counts={matCount} />
                <HelpTip label="Quién ve los materiales publicados">
                  Los materiales publicados aparecen en la Biblioteca; los marcados como muestra son
                  visibles con la suscripción básica.
                </HelpTip>
              </div>
            </div>
            <DataTable
              caption="Materiales de biblioteca"
              columns={matCols}
              rows={pagedMat}
              rowKey={(m) => m.id}
              onRowClick={openEditMat}
              rowLabel={(m) => `Editar el material ${m.titulo}`}
              selectedKey={matForm ? matId : null}
              minWidth={900}
              empty={{
                icon: "library",
                title:
                  materiales.length === 0 ? "Aún no hay materiales" : "Ningún material coincide",
                text:
                  materiales.length === 0
                    ? "Sube el primer PDF de la Biblioteca."
                    : "Prueba con otra búsqueda o estado.",
                action:
                  materiales.length === 0 ? (
                    <Button variant="primary" icon="plus" onClick={openNewMat}>
                      Agregar material
                    </Button>
                  ) : undefined,
              }}
              renderCard={(m) => (
                <>
                  <div className="adm-card-row-head">
                    <span className="adm-cell-main">
                      <span className="adm-ct-thumb is-on" aria-hidden="true">
                        <Icon n="doc" size={16} />
                      </span>
                      <span style={{ minWidth: 0 }}>
                        <span className="adm-cell-title" style={{ whiteSpace: "normal" }}>
                          {m.titulo}
                        </span>
                        <span className="adm-cell-sub">
                          {m.autor || "Sin autor"} · {materiaLabel(m.materia)}
                        </span>
                      </span>
                    </span>
                  </div>
                  <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                    <StatusPill status={m.status} />
                    {permiso(m.descargable, "Descarga")}
                    {permiso(m.imprimible, "Impresión")}
                    {m.muestraGratis && (
                      <Pill size="sm" tone="violet" icon="star">
                        Muestra
                      </Pill>
                    )}
                  </div>
                  {cardActions(
                    <RowActions
                      name={`el material ${m.titulo}`}
                      status={m.status}
                      onEdit={() => openEditMat(m)}
                      onToggle={() => toggleMat(m)}
                      onDelete={() => setToDelete({ kind: "material", item: m })}
                    />,
                  )}
                </>
              )}
            />
            <Pager
              page={matPage}
              totalPages={matPages}
              onPage={setPageMat}
              total={visibleMat.length}
              pageSize={CONTENT_PAGE}
              noun="materiales"
            />
          </div>
        )}
      </div>

      {/* ───────── Diálogo clase ───────── */}
      <Dialog
        open={!!claseForm}
        onClose={() => setClaseForm(null)}
        size="lg"
        icon={claseId ? "pencil" : "plus"}
        title={claseId ? "Editar clase" : "Agregar clase"}
        description="Las clases se muestran a los estudiantes en el orden indicado dentro de cada materia."
        footer={
          <>
            <Button onClick={() => setClaseForm(null)}>Cancelar</Button>
            <Button variant="primary" icon="check" onClick={saveClaseForm}>
              Guardar clase
            </Button>
          </>
        }
      >
        {claseForm && (
          <form
            className="adm-stack"
            style={{ gap: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              saveClaseForm();
            }}
          >
            {claseErr && <Notice tone="error">{claseErr}</Notice>}
            <FormField label="Título" htmlFor="clase-titulo" required>
              <TextInput
                id="clase-titulo"
                data-autofocus=""
                value={claseForm.titulo}
                invalid={!!claseErr && !claseForm.titulo.trim()}
                onChange={(e) => setClaseForm({ ...claseForm, titulo: e.target.value })}
                placeholder="Ej. Fuerzas aerodinámicas básicas"
              />
            </FormField>
            <FormField label="Descripción" htmlFor="clase-desc">
              <TextArea
                id="clase-desc"
                value={claseForm.descripcion}
                onChange={(e) => setClaseForm({ ...claseForm, descripcion: e.target.value })}
                rows={2}
              />
            </FormField>
            <div className="adm-qe-row-2">
              <FormField label="Materia" htmlFor="clase-materia" required>
                <SelectInput
                  id="clase-materia"
                  value={claseForm.materia}
                  onChange={(e) => setClaseForm({ ...claseForm, materia: e.target.value })}
                >
                  {MATERIAS_DEF.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.name}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
              <div className="adm-qe-row-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <FormField label="Duración (min)" htmlFor="clase-dur">
                  <TextInput
                    id="clase-dur"
                    type="number"
                    min="0"
                    value={claseForm.duracionMin}
                    onChange={(e) => setClaseForm({ ...claseForm, duracionMin: e.target.value })}
                  />
                </FormField>
                <FormField label="Orden" htmlFor="clase-orden">
                  <TextInput
                    id="clase-orden"
                    type="number"
                    min="1"
                    value={claseForm.orden}
                    onChange={(e) => setClaseForm({ ...claseForm, orden: e.target.value })}
                  />
                </FormField>
              </div>
            </div>
            <FormField
              label="Video"
              htmlFor="clase-video"
              hint="URL de YouTube, Vimeo o un archivo .mp4. Sin video la clase se marca para revisión."
            >
              <TextInput
                id="clase-video"
                icon="play"
                value={claseForm.videoUrl}
                onChange={(e) => setClaseForm({ ...claseForm, videoUrl: e.target.value })}
                placeholder="https://…"
              />
            </FormField>
            <div className="adm-field">
              <span className="adm-label">Estado</span>
              <Segmented
                label="Estado de la clase"
                value={claseForm.status}
                onChange={(v) => setClaseForm({ ...claseForm, status: v })}
                options={STATUS_OPTIONS}
              />
            </div>
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </Dialog>

      {/* ───────── Diálogo material ───────── */}
      <Dialog
        open={!!matForm}
        onClose={() => {
          if (!savingMat) setMatForm(null);
        }}
        size="lg"
        icon={matId ? "pencil" : "plus"}
        title={matId ? "Editar material" : "Agregar material"}
        description="Los materiales publicados aparecen en la Biblioteca; los marcados como muestra son visibles con la suscripción básica."
        footer={
          <>
            <Button onClick={() => setMatForm(null)} disabled={savingMat}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon="check"
              loading={savingMat}
              onClick={() => void saveMatForm()}
            >
              {savingMat ? (matPdf ? "Subiendo PDF…" : "Guardando…") : "Guardar material"}
            </Button>
          </>
        }
      >
        {matForm && (
          <fieldset
            disabled={savingMat}
            className="adm-stack"
            style={{ gap: 14, border: 0, margin: 0, padding: 0, minWidth: 0 }}
          >
            {matErr && <Notice tone="error">{matErr}</Notice>}
            <FormField label="Título" htmlFor="mat-titulo" required>
              <TextInput
                id="mat-titulo"
                data-autofocus=""
                value={matForm.titulo}
                invalid={!!matErr && !matForm.titulo.trim()}
                onChange={(e) => setMatForm({ ...matForm, titulo: e.target.value })}
                placeholder="Ej. Manual de Meteorología Aeronáutica"
              />
            </FormField>
            <div className="adm-qe-row-2">
              <FormField label="Autor" htmlFor="mat-autor">
                <TextInput
                  id="mat-autor"
                  value={matForm.autor}
                  onChange={(e) => setMatForm({ ...matForm, autor: e.target.value })}
                />
              </FormField>
              <FormField label="Materia" htmlFor="mat-materia">
                <SelectInput
                  id="mat-materia"
                  value={matForm.materia}
                  onChange={(e) => setMatForm({ ...matForm, materia: e.target.value })}
                >
                  <option value="">General</option>
                  {MATERIAS_DEF.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.name}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
              <FormField label="Etiqueta" htmlFor="mat-badge" hint="Badge visible en la portada.">
                <TextInput
                  id="mat-badge"
                  value={matForm.badge}
                  onChange={(e) => setMatForm({ ...matForm, badge: e.target.value })}
                  placeholder="Ej. Esencial"
                />
              </FormField>
              <FormField label="Páginas" htmlFor="mat-pages">
                <TextInput
                  id="mat-pages"
                  type="number"
                  min="0"
                  value={matForm.pages}
                  onChange={(e) => setMatForm({ ...matForm, pages: e.target.value })}
                />
              </FormField>
            </div>
            <FormField
              label="Archivo PDF"
              required
              hint={
                matPdf
                  ? `Se subirá ${matPdf.name} al guardar.`
                  : "Sube un PDF nuevo o pega la URL de uno existente."
              }
            >
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="adm-ct-file"
                onChange={(e) => setMatPdf(e.target.files?.[0] ?? null)}
                aria-label="Subir PDF"
              />
            </FormField>
            <TextInput
              icon="doc"
              value={matForm.fileUrl}
              invalid={!!matErr && !matPdf && !matForm.fileUrl.trim()}
              onChange={(e) => setMatForm({ ...matForm, fileUrl: e.target.value })}
              placeholder="O URL del PDF existente"
              aria-label="URL del PDF"
            />
            <FormField label="URL de portada" htmlFor="mat-cover" hint="Opcional.">
              <TextInput
                id="mat-cover"
                value={matForm.coverUrl}
                onChange={(e) => setMatForm({ ...matForm, coverUrl: e.target.value })}
                placeholder="/library/portada.png"
              />
            </FormField>
            <div className="adm-ct-toggles">
              <Toggle
                checked={matForm.descargable}
                onChange={(v) => setMatForm({ ...matForm, descargable: v })}
                label="Descargable"
                description="La alumna puede descargar el PDF."
              />
              <Toggle
                checked={matForm.imprimible}
                onChange={(v) => setMatForm({ ...matForm, imprimible: v })}
                label="Imprimible"
                description="Permite imprimir desde el visor."
              />
              <Toggle
                checked={matForm.muestraGratis}
                onChange={(v) => setMatForm({ ...matForm, muestraGratis: v })}
                label="Muestra gratis"
                description="Visible también con la suscripción básica."
              />
            </div>
            <div className="adm-field">
              <span className="adm-label">Estado</span>
              <Segmented
                label="Estado del material"
                value={matForm.status}
                onChange={(v) => setMatForm({ ...matForm, status: v })}
                options={STATUS_OPTIONS}
              />
            </div>
          </fieldset>
        )}
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        danger
        title={toDelete?.kind === "clase" ? "Eliminar clase" : "Eliminar material"}
        body={
          toDelete ? (
            <>
              ¿Eliminar {toDelete.kind === "clase" ? "la clase" : "el material"}{" "}
              <strong>«{toDelete.item.titulo}»</strong>? Esta acción no se puede deshacer. Si solo
              quieres retirarlo, mejor ocúltalo.
            </>
          ) : null
        }
        confirmLabel="Sí, eliminar"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete?.kind === "clase") removeClase(toDelete.item);
          else if (toDelete) removeMat(toDelete.item);
          setToDelete(null);
        }}
      />
    </AdminShell>
  );
}
