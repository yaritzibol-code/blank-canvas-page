/** Panel Admin — Banco de preguntas (PRD 9.6): carga CSV, CRUD y estados. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Icon } from "@/components/ui/fp-icon";
import { Enero2027Import } from "@/components/admin/Enero2027Import";
import { E190_ENERO_2027, E190_ENERO_2027_TITULO } from "@/lib/store/aeromexico-meta";
import { AdminShell, Flash, useFlash } from "@/components/admin/AdminShell";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Eyebrow,
  FilterChip,
  FormField,
  IconButton,
  KpiTile,
  nextSort,
  Notice,
  Pager,
  Pill,
  SearchInput,
  Segmented,
  SelectInput,
  TextArea,
  TextInput,
  type Column,
  type SortState,
} from "@/components/admin/ui";
import {
  CheckList,
  QuestionPreview,
  StatusPill,
  WideDialog,
} from "@/components/admin/ui-extra-content";
import { shortDate } from "@/lib/admin/admin-presentation";
import {
  createQuestion,
  deleteQuestion,
  flushCloudWrites,
  getQuestions,
  importQuestionsCsv,
  MATERIAS_DEF,
  materiaBySlug,
  saveQuestion,
  useStore,
  type BankQuestion,
  type CsvImportResult,
  type QuestionStatus,
  useQuestionBank,
} from "@/lib/store";
import {
  LINEA_AEREA_QUIZZES,
  capLabel,
  capituloNombre,
  chaptersFor,
} from "@/lib/store/linea-aerea-meta";
import { seccionesDe } from "@/lib/store/linea-aerea-temario";
import {
  QuestionImageEditor,
  prepareQuestionImages,
  questionImageDrafts,
  type QuestionImageDraft,
} from "@/components/admin/QuestionImageEditor";

/** Nombre legible del manual ("ATP", "Jeppesen", "Handbook"...). */
function fuenteLabel(code?: string): string {
  if (!code) return "";
  if (code === E190_ENERO_2027) return E190_ENERO_2027_TITULO;
  if (code === "LAOF") return "Guía oficial Línea Aérea";
  return LINEA_AEREA_QUIZZES.find((q) => q.code === code)?.titulo ?? code;
}

/** Etiqueta de catálogo: "Jeppesen · Bloque 2 Simbología y Lectura de Cartas" o la materia CIAAC. */
function catalogoLabel(x: BankQuestion): string {
  if (x.fuente) {
    const cap =
      x.capitulo !== undefined && x.capitulo !== null
        ? ` · ${capLabel(x.fuente)} ${x.capitulo}${x.capituloTitulo ? ` ${x.capituloTitulo}` : ""}`
        : "";
    return `${fuenteLabel(x.fuente)}${cap}`;
  }
  if (x.materia) return materiaBySlug(x.materia)?.name ?? x.materia;
  return "Sin clasificar";
}

export const Route = createFileRoute("/admin/contenido/banco")({
  component: AdminBancoPage,
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === "string" ? search.q : undefined,
  }),
});

interface QForm {
  text: string;
  materia: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  cite: string;
  status: QuestionStatus;
  /** Manual de Línea Aérea / Aeronave del reactivo (solo lectura en el formulario). */
  fuente?: string;
  /** Capítulo y sección del temario; solo aplican a reactivos con `fuente`. */
  capitulo?: number;
  seccion?: string;
}

const CSV_TEMPLATE =
  "Pregunta,Opción A,Opción B,Opción C,Respuesta correcta,Explicación\n" +
  '"¿Qué fuerza se opone al avance del avión en vuelo?",Resistencia,Sustentación,Empuje,Resistencia,"La resistencia (drag) actúa en dirección opuesta al movimiento del avión en el aire."\n' +
  '"¿Qué instrumento indica la altitud de presión?",Altímetro,Variómetro,Anemómetro,Altímetro,"El altímetro compara la presión estática exterior con una presión de referencia para indicar altitud."\n';

type EstadoFiltro = "todos" | QuestionStatus | "sin_clasificar";
const PAGE_SIZE = 50;
const SOURCE_LABEL: Record<BankQuestion["source"], string> = {
  import: "Importada",
  seed: "Semilla",
  manual: "Manual",
};
const TIPO_LABEL: Record<string, string> = {
  abiertas: "Preguntas abiertas",
  opcion: "Opción múltiple",
  con_imagen: "Con imagen",
  sin_imagen: "Sin imagen",
};
const STATUS_OPTIONS: { value: QuestionStatus; label: string }[] = [
  { value: "borrador", label: "Borrador" },
  { value: "publicada", label: "Publicada" },
  { value: "oculta", label: "Oculta" },
];

const conLamina = (x: BankQuestion) => Array.isArray(x.imagenes) && x.imagenes.length > 0;
const esAbierta = (x: BankQuestion) => x.tipo === "abierta";
const excerpt = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const snapshotOf = (f: QForm | null, imgs: QuestionImageDraft[]) =>
  JSON.stringify([f, imgs.map((d) => d.file ?? d.name)]);

function AdminBancoPage() {
  const { q: searchQ } = Route.useSearch();
  const { flash, showFlash } = useFlash();
  const fileRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState(searchQ ?? "");
  const [fFuente, setFFuente] = useState("todos");
  const [fCap, setFCap] = useState("todos");
  /** Tipo de reactivo: todas · abiertas · opción múltiple · con lámina · sin lámina. */
  const [fTipo, setFTipo] = useState("todas");
  const [fMateria, setFMateria] = useState("todas");
  const [fEstado, setFEstado] = useState<EstadoFiltro>("todos");
  const [sort, setSort] = useState<SortState>({ key: "actualizada", dir: "desc" });
  const [page, setPage] = useState(0);

  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);

  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<QForm | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [images, setImages] = useState<QuestionImageDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** Instantánea al abrir el editor, para avisar antes de descartar cambios. */
  const [openedAs, setOpenedAs] = useState("");
  const [tried, setTried] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [toDelete, setToDelete] = useState<BankQuestion | null>(null);

  // Si llega ?q= (p. ej. desde Soporte), prefiltra la búsqueda.
  useEffect(() => {
    if (searchQ) setQuery(searchQ);
  }, [searchQ]);

  // Se relee al volver al banco pasados 2 min (cambios desde otra pestaña o
  // desde Soporte); lo que se esté guardando aquí no se pisa.
  const ready = useQuestionBank({ all: true }, 120_000);
  const questions = useStore(getQuestions);

  const total = questions.length;
  const publicadas = questions.filter((x) => x.status === "publicada").length;
  const borrador = questions.filter((x) => x.status === "borrador").length;
  const ocultas = questions.filter((x) => x.status === "oculta").length;
  const sinClasificar = questions.filter((x) => x.materia === "" && !x.fuente).length;

  /*
   * Filtros: cuestionario (manual), bloque del temario, materia, tipo de
   * reactivo y estado. Se arman con lo que REALMENTE hay en el banco unido al
   * catálogo, así un manual nuevo aparece solo.
   */
  const fuentesEnBanco = [
    ...new Set(questions.map((x) => x.fuente).filter(Boolean) as string[]),
  ].sort();
  const fuenteOpts = [
    ...fuentesEnBanco.map((code) => ({ value: code, label: `${fuenteLabel(code)} (${code})` })),
    ...LINEA_AEREA_QUIZZES.filter((q) => !fuentesEnBanco.includes(q.code)).map((q) => ({
      value: q.code,
      label: `${q.titulo} (${q.code})`,
    })),
    ...(fuentesEnBanco.includes("LAOF")
      ? []
      : [{ value: "LAOF", label: "Guía oficial Línea Aérea (LAOF)" }]),
  ];

  // Capítulos: los del catálogo del manual (temario) + cualquiera que exista en
  // datos, para que un capítulo aún vacío o un número fuera de catálogo se vean.
  const capsEnFuente = [
    ...new Set([
      ...chaptersFor(fFuente).map((c) => c.num),
      ...questions
        .filter((x) => (fFuente === "todos" ? true : x.fuente === fFuente))
        .map((x) => x.capitulo)
        .filter((c): c is number => c !== undefined && c !== null),
    ]),
  ].sort((a, b) => a - b);
  const capOpts = capsEnFuente.map((num) => ({
    num,
    titulo: chaptersFor(fFuente).find((c) => c.num === num)?.titulo ?? "",
  }));

  const t = query.trim().toLowerCase();
  const filtered = questions
    .filter((x) => {
      if (fFuente === "CIAAC" && x.fuente) return false;
      if (fFuente !== "todos" && fFuente !== "CIAAC" && x.fuente !== fFuente) return false;
      if (fCap !== "todos" && String(x.capitulo ?? "") !== fCap) return false;
      if (fTipo === "abiertas" && !esAbierta(x)) return false;
      if (fTipo === "opcion" && esAbierta(x)) return false;
      if (fTipo === "con_imagen" && !conLamina(x)) return false;
      if (fTipo === "sin_imagen" && conLamina(x)) return false;
      if (fMateria !== "todas" && x.materia !== fMateria) return false;
      if (fEstado === "sin_clasificar" && !(x.materia === "" && !x.fuente)) return false;
      if (fEstado !== "todos" && fEstado !== "sin_clasificar" && x.status !== fEstado) return false;
      if (t && !(x.text.toLowerCase().includes(t) || x.id.toLowerCase().includes(t))) return false;
      return true;
    })
    .sort((a, b) =>
      sort.key === "pregunta"
        ? a.text.localeCompare(b.text, "es") * (sort.dir === "asc" ? 1 : -1)
        : sort.dir === "asc"
          ? a.updatedAt.localeCompare(b.updatedAt)
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages - 1);
  const visibles = filtered.slice(pageSafe * PAGE_SIZE, (pageSafe + 1) * PAGE_SIZE);

  /**
   * Avisa sólo cuando la nube confirmó el cambio. Antes el aviso salía de
   * inmediato aunque la subida fallara, y la corrección se perdía al recargar
   * sin que nadie se enterara.
   */
  const confirmarGuardado = (msg: string, destructivo = false) => {
    void flushCloudWrites(["questions"]).then((ok) =>
      showFlash(
        ok
          ? msg
          : "No se pudo guardar en la nube. Se reintentará en unos segundos; no cierres esta pestaña.",
        destructivo || !ok,
      ),
    );
  };

  /* ───────── CSV ───────── */

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importQuestionsCsv(String(reader.result ?? ""));
      setImportResult(res);
      const msg = `${res.imported} ${res.imported === 1 ? "pregunta importada" : "preguntas importadas"}`;
      if (res.imported > 0) confirmarGuardado(msg);
      else showFlash(msg, true);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const downloadTemplate = () => {
    const blob = new Blob(["﻿" + CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plantilla-preguntas-flightpath.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ───────── CRUD ───────── */

  const openNew = () => {
    const f: QForm = {
      text: "",
      materia: "",
      options: ["", "", ""],
      correctIndex: 0,
      explanation: "",
      cite: "",
      status: "borrador",
    };
    setEditId(null);
    setForm(f);
    setFormErr(null);
    setImages([]);
    setOpenedAs(snapshotOf(f, []));
    setTried(false);
  };

  const openEdit = (x: BankQuestion) => {
    const f: QForm = {
      text: x.text,
      materia: x.materia,
      options: [...x.options],
      correctIndex: x.correctIndex,
      explanation: x.explanation,
      cite: x.cite,
      status: x.status,
      ...(x.fuente ? { fuente: x.fuente, capitulo: x.capitulo, seccion: x.seccion } : {}),
    };
    const imgs = questionImageDrafts(x.imagenes);
    setEditId(x.id);
    setForm(f);
    setFormErr(null);
    setImages(imgs);
    setOpenedAs(snapshotOf(f, imgs));
    setTried(false);
  };

  const closeEditor = () => {
    setForm(null);
    setEditId(null);
    setConfirmDiscard(false);
  };
  const dirty = !!form && snapshotOf(form, images) !== openedAs;
  const requestClose = () => {
    if (savingRef.current) return;
    if (dirty) setConfirmDiscard(true);
    else closeEditor();
  };

  const saveForm = async () => {
    if (!form || savingRef.current) return;
    setTried(true);
    const opts = form.options.map((o) => o.trim());
    const kept = opts.filter((o) => o !== "");
    if (!form.text.trim()) return setFormErr("La pregunta necesita texto.");
    if (kept.length < 2) return setFormErr("Se requieren al menos 2 opciones con texto.");
    const correctText = opts[form.correctIndex];
    if (!correctText) return setFormErr("Marca como correcta una opción que tenga texto.");
    if (!form.explanation.trim()) return setFormErr("La explicación es obligatoria.");
    const correctIndex = kept.indexOf(correctText);
    savingRef.current = true;
    setSaving(true);
    setFormErr(null);
    try {
      const imagenes = await prepareQuestionImages(images, form.fuente);
      if (editId) {
        const orig = questions.find((x) => x.id === editId);
        if (!orig) throw new Error("La pregunta ya no está disponible. Vuelve a abrir el banco.");
        if (orig) {
          // Capítulo y sección del temario: sólo para reactivos de un manual. La
          // sección vacía se borra (no se guarda ""), y el título del capítulo se
          // toma del catálogo para que no quede el del capítulo anterior.
          const catalogo = orig.fuente
            ? {
                capitulo: form.capitulo,
                capituloTitulo:
                  form.capitulo === undefined
                    ? undefined
                    : capituloNombre(orig.fuente, form.capitulo) || orig.capituloTitulo,
                seccion: form.seccion?.trim() || undefined,
              }
            : {};
          saveQuestion({
            ...orig,
            text: form.text.trim(),
            materia: form.materia,
            options: kept,
            correctIndex,
            explanation: form.explanation.trim(),
            cite: form.cite.trim(),
            status: form.status,
            imagenes,
            ...catalogo,
          });
        }
      } else {
        const created = createQuestion({
          materia: form.materia,
          text: form.text.trim(),
          options: kept,
          correctIndex,
          explanation: form.explanation.trim(),
          cite: form.cite.trim(),
          status: form.status,
          source: "manual",
        });
        saveQuestion({ ...created, imagenes });
        setEditId(created.id); // A retry updates this question instead of creating a duplicate.
      }
      const ok = await flushCloudWrites(["questions"]);
      if (!ok) {
        setFormErr(
          "No se pudo confirmar el guardado en la nube. Reintenta guardar; no cierres esta pestaña.",
        );
        return;
      }
      showFlash(editId ? "Pregunta actualizada" : "Pregunta creada");
      setForm(null);
      setEditId(null);
    } catch (error) {
      setFormErr(
        error instanceof Error ? error.message : "No se pudo guardar la imagen de la pregunta.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const toggleStatus = (x: BankQuestion) => {
    const next: QuestionStatus = x.status === "publicada" ? "oculta" : "publicada";
    saveQuestion({ ...x, status: next });
    confirmarGuardado(next === "publicada" ? "Pregunta publicada" : "Pregunta oculta");
  };

  /** Se llama desde el diálogo de confirmación: la acción no se puede deshacer. */
  const remove = (x: BankQuestion) => {
    deleteQuestion(x.id);
    confirmarGuardado("Pregunta eliminada", true);
  };

  /* ───────── Filtros activos ───────── */

  const resetPage = () => setPage(0);
  const chips: { key: string; label: string; clear: () => void }[] = [
    ...(fFuente !== "todos"
      ? [
          {
            key: "fuente",
            label:
              fFuente === "CIAAC"
                ? "CIAAC (sin manual)"
                : (fuenteOpts.find((f) => f.value === fFuente)?.label ?? fFuente),
            clear: () => {
              setFFuente("todos");
              setFCap("todos");
            },
          },
        ]
      : []),
    ...(fCap !== "todos"
      ? [{ key: "cap", label: `${capLabel(fFuente)} ${fCap}`, clear: () => setFCap("todos") }]
      : []),
    ...(fMateria !== "todas"
      ? [
          {
            key: "materia",
            label: materiaBySlug(fMateria)?.name ?? fMateria,
            clear: () => setFMateria("todas"),
          },
        ]
      : []),
    ...(fTipo !== "todas"
      ? [{ key: "tipo", label: TIPO_LABEL[fTipo] ?? fTipo, clear: () => setFTipo("todas") }]
      : []),
  ];
  const filtersActive = chips.length > 0 || t !== "" || fEstado !== "todos";
  const clearAll = () => {
    setQuery("");
    setFFuente("todos");
    setFCap("todos");
    setFMateria("todas");
    setFTipo("todas");
    setFEstado("todos");
    resetPage();
  };

  const estados: {
    value: EstadoFiltro;
    label: string;
    count: number;
    tone: "gold" | "success" | "warning" | "neutral" | "danger";
    icon: "list" | "eye" | "pencil" | "eyeOff" | "alert";
    hint: string;
  }[] = [
    {
      value: "todos",
      label: "Total",
      count: total,
      tone: "gold",
      icon: "list",
      hint: "Todo el banco",
    },
    {
      value: "publicada",
      label: "Publicadas",
      count: publicadas,
      tone: "success",
      icon: "eye",
      hint: "Visibles para alumnas",
    },
    {
      value: "borrador",
      label: "Borrador",
      count: borrador,
      tone: "warning",
      icon: "pencil",
      hint: "En preparación",
    },
    {
      value: "oculta",
      label: "Ocultas",
      count: ocultas,
      tone: "neutral",
      icon: "eyeOff",
      hint: "Retiradas",
    },
    {
      value: "sin_clasificar",
      label: "Sin clasificar",
      count: sinClasificar,
      tone: sinClasificar > 0 ? "danger" : "neutral",
      icon: "alert",
      hint: "Sin materia ni manual",
    },
  ];

  /* ───────── Tabla ───────── */

  const rowActions = (x: BankQuestion) => (
    <span className="adm-qb-actions">
      <IconButton
        icon="pencil"
        size="sm"
        label={`Editar pregunta ${x.id}`}
        data-qa="edit-question"
        onClick={() => openEdit(x)}
      />
      <IconButton
        icon={x.status === "publicada" ? "eyeOff" : "eye"}
        size="sm"
        label={x.status === "publicada" ? `Ocultar pregunta ${x.id}` : `Publicar pregunta ${x.id}`}
        onClick={() => toggleStatus(x)}
      />
      <IconButton
        icon="trash"
        size="sm"
        className="is-danger"
        label={`Eliminar pregunta ${x.id}`}
        onClick={() => setToDelete(x)}
      />
    </span>
  );

  const tags = (x: BankQuestion) => (
    <>
      {esAbierta(x) && (
        <Pill size="sm" tone="success" icon="pencil">
          Abierta
        </Pill>
      )}
      {conLamina(x) && (
        <Pill size="sm" tone="info" icon="eye">
          Con imagen
        </Pill>
      )}
    </>
  );

  const columns: Column<BankQuestion>[] = [
    {
      key: "pregunta",
      header: "Pregunta",
      sortable: true,
      wrap: true,
      cell: (x) => (
        <span style={{ display: "block", minWidth: 280, maxWidth: 560 }}>
          <span className="adm-qb-qtext" title={x.text}>
            {x.text}
          </span>
          <span className="adm-cell-sub">
            <span className="adm-qb-id">{x.id}</span> · {x.options.length} opciones ·{" "}
            {SOURCE_LABEL[x.source] ?? x.source}
          </span>
        </span>
      ),
    },
    {
      key: "catalogo",
      header: "Catálogo",
      wrap: true,
      cell: (x) => (
        <span style={{ display: "block", maxWidth: 240 }}>
          <span
            className="adm-cell-title"
            style={{
              fontWeight: 600,
              color: x.fuente || x.materia ? undefined : "var(--adm-danger)",
            }}
          >
            {x.fuente ? fuenteLabel(x.fuente) : catalogoLabel(x)}
          </span>
          <span className="adm-cell-sub" style={{ whiteSpace: "normal" }}>
            {x.fuente
              ? [
                  x.capitulo !== undefined && x.capitulo !== null
                    ? `${capLabel(x.fuente)} ${x.capitulo}${x.capituloTitulo ? ` ${x.capituloTitulo}` : ""}`
                    : null,
                  x.seccion,
                ]
                  .filter(Boolean)
                  .join(" · ") || x.fuente
              : x.materia
                ? "CIAAC"
                : "Asigna materia o manual"}
          </span>
        </span>
      ),
    },
    {
      key: "tipo",
      header: "Tipo",
      cell: (x) =>
        esAbierta(x) || conLamina(x) ? (
          <span className="adm-qb-tags">{tags(x)}</span>
        ) : (
          <span className="adm-muted" title="Opción múltiple sin imagen">
            —
          </span>
        ),
    },
    { key: "estado", header: "Estado", cell: (x) => <StatusPill status={x.status} /> },
    {
      key: "actualizada",
      header: "Actualizada",
      sortable: true,
      cell: (x) => (
        <span className="adm-num" style={{ fontSize: 12 }} title={x.updatedAt}>
          {shortDate(x.updatedAt)}
        </span>
      ),
    },
    {
      key: "acciones",
      header: "Acciones",
      srHeader: true,
      align: "right",
      stopRowClick: true,
      cell: rowActions,
    },
  ];

  /* ───────── Editor ───────── */

  const optsTrim = form ? form.options.map((o) => o.trim()) : [];
  const checks = form
    ? [
        { id: "texto", label: "El enunciado tiene texto", ok: !!form.text.trim() },
        {
          id: "opciones",
          label: "Al menos 2 opciones con texto",
          ok: optsTrim.filter(Boolean).length >= 2,
        },
        {
          id: "correcta",
          label: "La respuesta correcta tiene texto",
          ok: !!optsTrim[form.correctIndex],
        },
        { id: "explicacion", label: "Explicación escrita", ok: !!form.explanation.trim() },
      ]
    : [];
  const pending = checks.filter((c) => !c.ok).length;
  const editing = editId ? questions.find((x) => x.id === editId) : undefined;
  const secciones = form?.fuente ? seccionesDe(form.fuente, form.capitulo) : [];

  return (
    <AdminShell
      title="Banco de preguntas"
      active="banco"
      maxWidth={1360}
      description="Busca, filtra y corrige los reactivos de CIAAC y de los manuales de Línea Aérea. Lo publicado es lo que ven las alumnas; las preguntas importadas por CSV quedan en borrador."
      actions={
        <>
          <Button variant="ghost" icon="download" onClick={downloadTemplate}>
            Plantilla CSV
          </Button>
          <Button
            icon="upload"
            onClick={() => fileRef.current?.click()}
            title="¿Tu archivo está en Excel? Guárdalo como CSV (UTF-8) antes de subirlo."
          >
            Importar CSV
          </Button>
          <Button variant="primary" icon="plus" onClick={openNew}>
            Nueva pregunta
          </Button>
        </>
      }
    >
      <Flash flash={flash} />
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.txt"
        onChange={onFile}
        style={{ display: "none" }}
        aria-label="Archivo CSV de preguntas"
      />

      <div className="adm-stack">
        <Enero2027Import />
        {/* Resultado de importación */}
        {importResult && (
          <Notice
            tone={importResult.errors.length > 0 ? "warn" : "ok"}
            title={`${importResult.imported} ${importResult.imported === 1 ? "pregunta importada" : "preguntas importadas"}${
              importResult.errors.length > 0
                ? ` · ${importResult.errors.length} ${importResult.errors.length === 1 ? "fila con error" : "filas con error"}`
                : ""
            }`}
            action={
              <IconButton
                icon="close"
                size="sm"
                ghost
                label="Cerrar resultado de la importación"
                onClick={() => setImportResult(null)}
              />
            }
          >
            {importResult.imported > 0 && (
              <p style={{ marginTop: 2 }}>
                Las preguntas importadas quedan en borrador y sin clasificar: asígnales materia y
                publícalas.
              </p>
            )}
            {importResult.errors.length > 0 && (
              <ul
                style={{
                  margin: "8px 0 0",
                  paddingLeft: 18,
                  maxHeight: 160,
                  overflowY: "auto",
                  fontSize: 12.5,
                }}
              >
                {importResult.errors.map((er, i) => (
                  <li key={i}>
                    <span className="adm-num">Fila {er.row}</span>: {er.error}
                  </li>
                ))}
              </ul>
            )}
          </Notice>
        )}

        {/* Estados: también son filtros */}
        <div className="adm-rail" role="group" aria-label="Filtrar por estado">
          {estados.map((s) => (
            <KpiTile
              key={s.value}
              compact
              icon={s.icon}
              tone={s.tone}
              label={s.label}
              value={!ready && total === 0 ? "…" : s.count.toLocaleString("es-MX")}
              hint={s.hint}
              active={fEstado === s.value}
              onClick={() => {
                setFEstado(s.value);
                resetPage();
              }}
            />
          ))}
        </div>

        <div className="adm-filter-panel adm-x-fit">
          <div className="adm-toolbar">
            <SearchInput
              className="adm-grow"
              value={query}
              onChange={(v) => {
                setQuery(v);
                resetPage();
              }}
              placeholder="Buscar por texto o ID de la pregunta"
              label="Buscar preguntas"
            />
            <SelectInput
              value={fFuente}
              aria-label="Cuestionario o banco"
              onChange={(e) => {
                setFFuente(e.target.value);
                setFCap("todos");
                resetPage();
              }}
              style={{ width: "auto", flex: "1 1 220px", maxWidth: 320 }}
            >
              <option value="todos">Banco: todos</option>
              <option value="CIAAC">CIAAC (sin manual)</option>
              {fuenteOpts.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </SelectInput>
          </div>
          <div className="adm-filter-extra">
            {capOpts.length > 0 && (
              <SelectInput
                value={fCap}
                aria-label="Bloque o capítulo del temario"
                onChange={(e) => {
                  setFCap(e.target.value);
                  resetPage();
                }}
              >
                <option value="todos">Bloque: todos</option>
                {capOpts.map((c) => (
                  <option key={c.num} value={String(c.num)}>
                    {capLabel(fFuente)} {c.num}
                    {c.titulo ? ` · ${c.titulo}` : ""}
                  </option>
                ))}
              </SelectInput>
            )}
            <SelectInput
              value={fMateria}
              aria-label="Materia"
              onChange={(e) => {
                setFMateria(e.target.value);
                resetPage();
              }}
            >
              <option value="todas">Materia: todas</option>
              {MATERIAS_DEF.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.name}
                </option>
              ))}
            </SelectInput>
            <SelectInput
              value={fTipo}
              aria-label="Tipo de reactivo"
              onChange={(e) => {
                setFTipo(e.target.value);
                resetPage();
              }}
            >
              <option value="todas">Tipo: todas</option>
              <option value="abiertas">Preguntas abiertas</option>
              <option value="opcion">Opción múltiple</option>
              <option value="con_imagen">Con imagen</option>
              <option value="sin_imagen">Sin imagen</option>
            </SelectInput>
          </div>
        </div>

        <div className="adm-result-line">
          <span aria-live="polite">
            <strong>{filtered.length.toLocaleString("es-MX")}</strong> de{" "}
            <strong>{total.toLocaleString("es-MX")}</strong> preguntas
          </span>
          {chips.map((c) => (
            <FilterChip
              key={c.key}
              onRemove={() => {
                c.clear();
                resetPage();
              }}
            >
              {c.label}
            </FilterChip>
          ))}
          {filtersActive && (
            <Button size="sm" variant="ghost" onClick={clearAll}>
              Limpiar filtros
            </Button>
          )}
        </div>

        <div>
          <DataTable
            caption="Preguntas del banco"
            dense
            columns={columns}
            rows={visibles}
            rowKey={(x) => x.id}
            sort={sort}
            onSort={(key) => {
              setSort(nextSort(sort, key, key === "pregunta" ? "asc" : "desc"));
              resetPage();
            }}
            onRowClick={openEdit}
            rowLabel={(x) => `Editar pregunta: ${excerpt(x.text, 80)}`}
            selectedKey={form ? editId : null}
            loading={!ready && total === 0}
            minWidth={1000}
            empty={{
              icon: "help",
              title: total === 0 ? "El banco está vacío" : "Ninguna pregunta coincide",
              text:
                total === 0
                  ? "Crea una pregunta o importa un CSV con la plantilla."
                  : "Prueba con otra búsqueda o quita algún filtro.",
              action:
                total === 0 ? (
                  <Button variant="primary" icon="plus" onClick={openNew}>
                    Nueva pregunta
                  </Button>
                ) : filtersActive ? (
                  <Button size="sm" onClick={clearAll}>
                    Limpiar filtros
                  </Button>
                ) : undefined,
            }}
            renderCard={(x) => (
              <>
                <span className="adm-qb-qtext" style={{ WebkitLineClamp: 3 }}>
                  {x.text}
                </span>
                <div className="adm-card-row-meta" style={{ alignItems: "center" }}>
                  <StatusPill status={x.status} />
                  {tags(x)}
                  <span>{catalogoLabel(x)}</span>
                </div>
                <div
                  className="adm-card-row-meta"
                  style={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingTop: 10,
                    borderTop: "1px solid var(--adm-line)",
                  }}
                >
                  <span className="adm-qb-id">{x.id}</span>
                  <span onClick={(e) => e.stopPropagation()}>{rowActions(x)}</span>
                </div>
              </>
            )}
          />
          <Pager
            page={pageSafe}
            totalPages={totalPages}
            onPage={setPage}
            total={filtered.length}
            pageSize={PAGE_SIZE}
            noun="preguntas"
          />
        </div>
      </div>

      {/* Editor crear/editar */}
      <WideDialog
        open={!!form}
        onClose={requestClose}
        icon={editId ? "pencil" : "plus"}
        title={editId ? "Editar pregunta" : "Nueva pregunta"}
        description="Lo que escribas se refleja en la vista previa. Nada se guarda hasta pulsar Guardar."
        meta={
          form && (
            <>
              {editId && (
                <Pill size="sm" tone="neutral" mono>
                  {editId}
                </Pill>
              )}
              {form.fuente && (
                <Pill size="sm" tone="violet" icon="plane">
                  {fuenteLabel(form.fuente)}
                </Pill>
              )}
              {editing && (
                <Pill size="sm" tone="neutral">
                  {SOURCE_LABEL[editing.source] ?? editing.source} · actualizada{" "}
                  {shortDate(editing.updatedAt)}
                </Pill>
              )}
              {dirty && (
                <Pill size="sm" tone="gold" dot>
                  Cambios sin guardar
                </Pill>
              )}
            </>
          )
        }
        footer={
          form && (
            <div className="adm-qe-foot">
              <span className="adm-qe-foot-hint">
                {pending > 0 ? (
                  <>
                    <Icon n="info" size={14} />
                    {pending === 1 ? "Falta 1 requisito" : `Faltan ${pending} requisitos`} para
                    guardar
                  </>
                ) : (
                  <>
                    <Icon n="checkCircle" size={14} color="var(--adm-success)" /> Lista para guardar
                    <span className="adm-qe-foot-kbd">
                      · <kbd className="adm-kbd">Ctrl</kbd>+<kbd className="adm-kbd">Enter</kbd>
                    </span>
                  </>
                )}
              </span>
              {editing && (
                <Button
                  variant="danger"
                  icon="trash"
                  disabled={saving}
                  onClick={() => setToDelete(editing)}
                >
                  Eliminar
                </Button>
              )}
              <Button disabled={saving} onClick={requestClose}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                icon="check"
                loading={saving}
                onClick={() => void saveForm()}
              >
                {saving ? "Guardando…" : "Guardar pregunta"}
              </Button>
            </div>
          )
        }
      >
        {form && (
          <div
            className="adm-qe-grid"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void saveForm();
              }
            }}
          >
            <fieldset
              disabled={saving}
              className="adm-qe-form"
              style={{ border: 0, margin: 0, minWidth: 0 }}
            >
              <legend className="adm-sr-only">Contenido de la pregunta</legend>

              {formErr && (
                <Notice tone="error" title="No se guardó" style={{ marginBottom: 14 }}>
                  {formErr}
                </Notice>
              )}
              {editing && esAbierta(editing) && (
                <Notice tone="info" style={{ marginBottom: 14 }}>
                  Pregunta abierta: la alumna escribe la respuesta. La opción A es la respuesta
                  modelo.
                </Notice>
              )}

              <div className="adm-qe-group is-first">
                <FormField
                  label="Enunciado"
                  htmlFor="qe-text"
                  required
                  error={tried && !form.text.trim() ? "Escribe la pregunta." : undefined}
                >
                  <TextArea
                    id="qe-text"
                    data-autofocus=""
                    value={form.text}
                    onChange={(e) => setForm({ ...form, text: e.target.value })}
                    rows={3}
                    invalid={tried && !form.text.trim()}
                    placeholder="Escribe la pregunta tal como la leerá la alumna…"
                  />
                </FormField>
              </div>

              <div className="adm-qe-group">
                <div className="adm-qe-group-title">
                  <Eyebrow as="h3">Opciones · marca la correcta</Eyebrow>
                  <span className="adm-qe-count">{optsTrim.filter(Boolean).length}/4</span>
                </div>
                <fieldset className="adm-qe-options">
                  <legend className="adm-sr-only">Opciones de respuesta</legend>
                  {form.options.map((op, i) => {
                    const letter = String.fromCharCode(65 + i);
                    const correct = form.correctIndex === i;
                    return (
                      <div key={i} className={`adm-qe-option${correct ? " is-correct" : ""}`}>
                        <label className="adm-qe-pick" title={`Marcar ${letter} como correcta`}>
                          <input
                            type="radio"
                            name="correcta"
                            checked={correct}
                            onChange={() => setForm({ ...form, correctIndex: i })}
                            aria-label={`Marcar opción ${letter} como correcta`}
                          />
                          <span className="adm-qe-letter" aria-hidden="true">
                            {correct ? <Icon n="check" size={14} sw={2.4} /> : letter}
                          </span>
                        </label>
                        <TextInput
                          value={op}
                          aria-label={`Opción ${letter}`}
                          invalid={tried && correct && !op.trim()}
                          onChange={(e) => {
                            const options = [...form.options];
                            options[i] = e.target.value;
                            setForm({ ...form, options });
                          }}
                          placeholder={`Opción ${letter}`}
                        />
                        <span className={`adm-qe-tag${correct ? "" : " is-muted"}`}>
                          {correct ? "Correcta" : op.trim() ? "" : "Vacía"}
                        </span>
                      </div>
                    );
                  })}
                </fieldset>
                <div className="adm-btn-row" style={{ justifyContent: "space-between" }}>
                  {form.options.length < 4 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="plus"
                      onClick={() => setForm({ ...form, options: [...form.options, ""] })}
                    >
                      Añadir 4ª opción
                    </Button>
                  ) : (
                    <span />
                  )}
                  <span className="adm-hint">Las opciones vacías se descartan al guardar.</span>
                </div>
              </div>

              <div className="adm-qe-group">
                <FormField
                  label="Explicación"
                  htmlFor="qe-exp"
                  required
                  hint="Se muestra a la alumna después de responder."
                  error={
                    tried && !form.explanation.trim() ? "La explicación es obligatoria." : undefined
                  }
                >
                  <TextArea
                    id="qe-exp"
                    value={form.explanation}
                    onChange={(e) => setForm({ ...form, explanation: e.target.value })}
                    rows={4}
                    invalid={tried && !form.explanation.trim()}
                    placeholder="¿Por qué es la respuesta correcta?"
                  />
                </FormField>
                <FormField label="Cita / fuente" htmlFor="qe-cite" hint="Opcional.">
                  <TextInput
                    id="qe-cite"
                    value={form.cite}
                    onChange={(e) => setForm({ ...form, cite: e.target.value })}
                    placeholder="Ej. RAC 61, cap. 3"
                  />
                </FormField>
              </div>

              <div className="adm-qe-group">
                <Eyebrow as="h3">Clasificación</Eyebrow>
                <div className="adm-qe-row-2">
                  <FormField label="Materia" htmlFor="qe-materia">
                    <SelectInput
                      id="qe-materia"
                      value={form.materia}
                      onChange={(e) => setForm({ ...form, materia: e.target.value })}
                    >
                      <option value="">Sin clasificar</option>
                      {MATERIAS_DEF.map((m) => (
                        <option key={m.slug} value={m.slug}>
                          {m.name}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                  {form.fuente && (
                    <FormField label="Manual" hint="Solo lectura.">
                      <TextInput value={`${fuenteLabel(form.fuente)} (${form.fuente})`} readOnly />
                    </FormField>
                  )}
                </div>
                {form.fuente && chaptersFor(form.fuente).length > 0 && (
                  <div className="adm-qe-row-2">
                    <FormField label={`${capLabel(form.fuente)} del temario`} htmlFor="qe-cap">
                      <SelectInput
                        id="qe-cap"
                        value={form.capitulo ?? ""}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            capitulo: e.target.value === "" ? undefined : Number(e.target.value),
                            seccion: undefined,
                          })
                        }
                      >
                        <option value="">Sin capítulo</option>
                        {chaptersFor(form.fuente).map((c) => (
                          <option key={c.num} value={c.num}>
                            {capLabel(form.fuente)} {c.num} · {c.titulo}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                    <FormField label="Sección" htmlFor="qe-sec">
                      <SelectInput
                        id="qe-sec"
                        value={form.seccion ?? ""}
                        onChange={(e) => setForm({ ...form, seccion: e.target.value || undefined })}
                        disabled={secciones.length === 0 && !form.seccion}
                      >
                        <option value="">Sin sección</option>
                        {/* La sección actual se conserva aunque ya no esté en el temario. */}
                        {form.seccion && !secciones.includes(form.seccion) && (
                          <option value={form.seccion}>{form.seccion} (fuera del temario)</option>
                        )}
                        {secciones.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                  </div>
                )}
              </div>

              <div className="adm-qe-group">
                <Eyebrow as="h3">Imagen / recurso visual</Eyebrow>
                <QuestionImageEditor
                  drafts={images}
                  fuente={form.fuente}
                  disabled={saving}
                  onChange={setImages}
                />
              </div>
            </fieldset>

            <aside className="adm-qe-side" aria-label="Vista previa y publicación">
              <div className="adm-stack" style={{ gap: 18 }}>
                <div>
                  <Eyebrow as="h3">Estado</Eyebrow>
                  <div style={{ marginTop: 8 }}>
                    <Segmented
                      label="Estado de la pregunta"
                      value={form.status}
                      onChange={(v) => setForm({ ...form, status: v })}
                      options={STATUS_OPTIONS}
                    />
                  </div>
                  <p className="adm-hint" style={{ marginTop: 6 }}>
                    {form.status === "publicada"
                      ? "Visible para las alumnas en cuanto guardes."
                      : form.status === "borrador"
                        ? "No se muestra a las alumnas hasta publicarla."
                        : "Retirada: no se muestra a las alumnas."}
                  </p>
                </div>
                <div>
                  <Eyebrow as="h3">Vista previa</Eyebrow>
                  <div style={{ marginTop: 8 }}>
                    <QuestionPreview
                      text={form.text}
                      options={form.options}
                      correctIndex={form.correctIndex}
                      explanation={form.explanation}
                      cite={form.cite}
                      images={images.length}
                      context={
                        form.fuente
                          ? fuenteLabel(form.fuente)
                          : form.materia
                            ? (materiaBySlug(form.materia)?.name ?? form.materia)
                            : "Sin clasificar"
                      }
                    />
                  </div>
                </div>
                <div>
                  <Eyebrow as="h3">Antes de guardar</Eyebrow>
                  <div style={{ marginTop: 8 }}>
                    <CheckList items={checks} strict={tried} />
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}
      </WideDialog>

      <ConfirmDialog
        open={confirmDiscard}
        title="¿Descartar los cambios?"
        body="Tienes cambios sin guardar en esta pregunta. Si cierras ahora, se pierden."
        confirmLabel="Descartar cambios"
        cancelLabel="Seguir editando"
        danger
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={closeEditor}
      />

      <ConfirmDialog
        open={toDelete !== null}
        danger
        title="Eliminar pregunta"
        body={
          toDelete ? (
            <>
              ¿Eliminar <strong>«{excerpt(toDelete.text)}»</strong> (
              <span className="adm-num">{toDelete.id}</span>)? Esta acción no se puede deshacer. Si
              solo quieres retirarla, mejor ocúltala.
            </>
          ) : null
        }
        confirmLabel="Sí, eliminar"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) {
            remove(toDelete);
            if (editId === toDelete.id) closeEditor();
          }
          setToDelete(null);
        }}
      />
    </AdminShell>
  );
}
