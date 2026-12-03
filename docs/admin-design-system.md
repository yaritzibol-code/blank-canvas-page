# Design system del panel admin (`adm-`)

Guía para rediseñar páginas de `/admin` con el lenguaje de FlightPath. Las piezas viven en:

| Archivo | Qué contiene |
| --- | --- |
| `src/components/admin/admin.css` | Tokens (`--adm-*`) y todas las clases `adm-`. Lo importa `AdminShell`; no hay que importarlo otra vez. |
| `src/components/admin/ui.tsx` | Componentes React (`PageHeader`, `Panel`, `KpiTile`, `DataTable`, `Dialog`…) y las piezas heredadas. |
| `src/components/admin/AdminShell.tsx` | Marco: sidebar, barra superior, búsqueda global, encabezado de página, guard de admin. También los helpers de formato (`fmtDate`, `timeAgo`, `generalStateColor`, `activityVisual`…). |
| `src/components/admin/AdminQuickSearch.tsx` | Búsqueda global (Ctrl/⌘ + K): estudiantes y secciones. |
| `src/lib/admin/admin-presentation.ts` | Helpers **puros** de presentación: series diarias CDMX, color heredado → tono, iniciales, fechas cortas. Probados en `tests/admin-presentation.cjs`. |

Páginas ya rediseñadas que sirven de referencia: `routes/admin/index.tsx` (tablero), `estudiantes.tsx` (lista + cajón), `perfil.tsx` (héroe + pestañas + diálogos) y `accesos.tsx` (tabla con acciones).

## Lenguaje visual

- **Cabina azul marino**: fondo `--adm-bg` (#030a18) con resplandor navy y retícula tenue; paneles de vidrio con borde de 1 px (`--adm-line`).
- **Dorado** (`--adm-gold` #c7a052, `--adm-gold-2` #e3c98a) solo para lo importante: la acción primaria, el elemento activo, los eyebrows.
- **Tipografía**: títulos en Instrument Serif (`.adm-page-title`, `.adm-section-title`, `.adm-display`); UI en Manrope; **eyebrows y números en JetBrains Mono** (`.adm-eyebrow`, `.adm-num`, cifras tabulares). Los números grandes NO van en serif: el “1” de Instrument Serif se confunde con una “l”.
- **Paleta semántica única** (badges, avisos, tendencias, líneas de tiempo): `success`, `warning`, `danger`, `info`, `neutral`, `gold`, `violet`. Nunca hex sueltos para estados.
- **Movimiento contenido**: aparición suave de diálogos, cajones y pestañas; se apaga con `prefers-reduced-motion`.

### Tonos

Todo componente con tono lee la variable `--tone`. En React usa la prop `tone="success"`; en CSS, la clase `adm-tone-success`. Para un color heredado (p. ej. `SEGMENT_COLOR`, `generalStateColor()`), pasa `color={hex}`: `toneFromColor` lo traduce a la paleta si lo conoce y, si no, lo respeta.

## AdminShell

```tsx
<AdminShell
  title="Banco de preguntas"          // barra superior + título serif
  active="banco"                      // clave de ADMIN_NAV (marca el item activo)
  description="Una o dos frases: qué es y para qué sirve."
  actions={<Button variant="primary" icon="plus">Nueva pregunta</Button>}
  eyebrow="Contenido"                 // opcional; por defecto, el grupo de la navegación
  backTo={{ label: "Estudiantes", to: "/admin/estudiantes" }} // opcional
  maxWidth={1240}                     // opcional (1180 por defecto)
  hideHeader                          // opcional: la página pinta su propio encabezado (perfil, resumen)
>
```

El shell ya pinta el `PageHeader` (eyebrow, título serif, descripción y acciones). **No pongas otro `<h1>` en la página** salvo con `hideHeader`.

## Esqueleto de página

```tsx
import { AdminShell, Flash, useFlash, fmtDate } from "@/components/admin/AdminShell";
import {
  Button, DataTable, KpiGrid, KpiTile, Notice, Panel, SearchInput, Segmented,
  Timeline, type Column,
} from "@/components/admin/ui";

function MiPagina() {
  const { flash, showFlash } = useFlash();
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState<"todos" | "abiertos">("todos");
  const rows = useMemo(/* datos existentes, sin cambiar la lógica */);

  const columns: Column<Fila>[] = [
    { key: "nombre", header: "Nombre", sortable: true, cell: (r) => <span className="adm-cell-title">{r.nombre}</span> },
    { key: "total", header: "Total", numeric: true, align: "right", cell: (r) => r.total },
    { key: "acciones", header: "Acciones", srHeader: true, stopRowClick: true, align: "right",
      cell: (r) => <Button size="sm" onClick={() => editar(r)}>Editar</Button> },
  ];

  return (
    <AdminShell title="Soporte y feedback" active="soporte" description="Reportes de estudiantes, del más antiguo al más reciente.">
      <Flash flash={flash} />
      <div className="adm-stack">                 {/* ritmo vertical de 18 px; adm-stack-lg = 30 px */}
        <KpiGrid>
          <KpiTile icon="headset" tone="warning" label="Pendientes" value={12} hint="Sin respuesta" />
          <KpiTile icon="check" tone="success" label="Resueltos (7 días)" value={40} trend={{ value: 6, label: "vs. semana pasada" }} spark={[3, 5, 4, 8, 6]} />
        </KpiGrid>

        <div className="adm-filter-panel">
          <div className="adm-toolbar">
            <SearchInput className="adm-grow" value={q} onChange={setQ} placeholder="Buscar…" />
            <Segmented label="Estado" value={estado} onChange={setEstado}
              options={[{ value: "todos", label: "Todos" }, { value: "abiertos", label: "Abiertos", count: 12 }]} />
          </div>
        </div>

        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id}
          onRowClick={abrir} rowLabel={(r) => `Abrir ${r.nombre}`}
          empty={{ title: "Sin reportes", text: "Todo al día." }}
          renderCard={(r) => <span className="adm-cell-title">{r.nombre}</span>} />

        <div className="adm-grid-2">
          <Panel icon="clock" title="Actividad reciente"><Timeline items={items} /></Panel>
          <Panel icon="alert" tone="danger" title="Zona de riesgo">…</Panel>
        </div>
      </div>
    </AdminShell>
  );
}
```

Layouts: `adm-stack` / `adm-stack-lg` (columna), `adm-grid-2` (2 columnas ≥ 380 px), `adm-grid-3`, `adm-split` (principal + lateral de 300–380 px; `is-narrow-side` para 240–300 px). Todos colapsan a una columna en móvil y ponen `min-width: 0` a sus hijos.

## Catálogo de componentes (`ui.tsx`)

### Estructura
| Componente | Props clave | Notas |
| --- | --- | --- |
| `PageHeader` | `eyebrow`, `title`, `description`, `actions`, `back` | Lo pinta el shell; úsalo a mano solo con `hideHeader`. |
| `Section` | `eyebrow`, `title`, `description`, `actions`, `id` | Agrupa paneles con un título serif de sección. |
| `Panel` | `title`, `subtitle`, `eyebrow`, `icon`, `iconTone`, `actions`, `tone` (`default`·`highlight`·`warning`·`danger`·`flat`), `body` (`default`·`flush`·`tight`·`none`), `footer`, `as` | Tarjeta de vidrio. `body="flush"` para listas a sangre. |
| `ActionGroup` | `title`, `description`, `danger` | Grupo de botones con explicación (ver perfil → Plan). Usa `.adm-action-groups` como contenedor. |
| `QuickLink` | `to`, `search`, `icon`, `title`, `text`, `tone` | Acceso directo; contenedor `.adm-quicklinks`. |
| `AlertList` | `items: { id, tone, count, title, text, action }[]`, `empty` | Lista "Requiere atención". |

### Datos
| Componente | Props clave | Notas |
| --- | --- | --- |
| `KpiTile` | `label`, `value`, `unit`, `icon`, `tone` o `color`, `hint`, `trend: { value, label, good: "up"·"down"·"none", suffix }`, `spark: number[]`, `sparkLabel`, `estimate`, `onClick`+`active` (filtro, `aria-pressed`), `to`+`search` (enlace), `compact` | La mini-gráfica reutiliza `SparkChart` en modo `compact`. |
| `KpiGrid` | `compact` | Rejilla auto-fit; 2 columnas en móvil. |
| `.adm-rail` (clase) | — | Fila de `KpiTile compact` que filtran: rejilla en escritorio, scroll horizontal en móvil (ver Estudiantes/Accesos). |
| `DataTable<T>` | `columns: Column<T>[]`, `rows`, `rowKey`, `sort`, `onSort(key)`, `onRowClick`, `rowLabel`, `selectedKey`, `dense`, `loading`, `error`, `empty`, `renderCard`, `minWidth`, `maxHeight`, `caption` | Encabezado fijo; encabezados ordenables son botones con `aria-sort`; filas clicables con Enter/Espacio; scroll horizontal **dentro** de la caja; con `renderCard` pasa a tarjetas ≤ 760 px. Estados de carga (esqueleto), error y vacío integrados. Si `sort.key` coincide con una columna no ordenable, se muestra la flecha fija. |
| `Column<T>` | `key`, `header`, `cell`, `sortable`, `align`, `numeric`, `width`, `wrap`, `srHeader`, `stopRowClick` | Usa `adm-cell-main` / `adm-cell-title` / `adm-cell-sub` dentro de las celdas. |
| `nextSort(current, key, naturalDir)` | — | Estado de orden al pulsar un encabezado. |
| `DescriptionList` | `items: { label, value, hint }[]`, `layout` (`grid`·`rows`), `min` | Clave/valor (`<dl>`), etiquetas en mono. |
| `Timeline` | `items: { id, title, icon?, tone?, meta?, body?, time?, aside? }[]`, `empty` | Actividad, historial, bitácoras. Sin `icon` usa un punto. |
| `Meter` | `value` (0–100), `tone`, `label`, `showValue`, `width` | Barra de progreso con `role="meter"`. |
| `StackBar` | `segments: { value, tone/color, label }[]`, `label` | Distribución (planes). |
| `Pill` | `tone` o `color`, `dot`, `icon`, `size="sm"`, `mono`, `title` | Badge/estado único del panel. `Badge` (heredado) ya lo usa por dentro. |
| `Dot`, `Avatar` (`name`, `size`, `variant: navy·gold`, `ring`), `Num`, `Kbd`, `Eyebrow` | | |

### Acciones y formularios
| Componente | Props clave | Notas |
| --- | --- | --- |
| `Button` | `variant` (`primary`·`secondary`·`ghost`·`danger`·`success`), `size` (`sm`·`md`·`lg`), `icon`, `iconRight`, `loading`, `block`, `solid` (danger relleno) + props de `<button>` | Una sola acción `primary` por zona. |
| `buttonClass(variant, size, extra)` | | Para dar estilo de botón a un `<Link>`. |
| `IconButton` | `icon`, `label` (obligatorio), `size`, `ghost` | `label` = nombre accesible y tooltip. |
| `FormField` | `label`, `htmlFor`, `hint`, `error`, `required` | Sin `htmlFor` envuelve en `<label>`. |
| `TextInput` (`icon`, `end`, `invalid`), `TextArea`, `SelectInput` | props nativas | |
| `Toggle` | `checked`, `onChange`, `label`, `description` | `role="switch"`. |
| `ChoiceList` | `options: { value, title, description, meta }[]`, `value`, `onChange`, `label` | Radio en tarjetas con flechas (elegir plan). |
| `SearchInput` | `value`, `onChange`, `placeholder`, `label`, `shortcut` (atajo "/"), `onEnter`, `inputRef`, `autoFocus` | Escape limpia; botón ×. |
| `Segmented` | `options: { value, label, count, icon }[]`, `value`, `onChange`, `label` | radiogroup con flechas, Inicio, Fin. |
| `FilterChip` | `pressed`+`onClick` (conmutable) o `onRemove` (chip de filtro activo), `count`, `tone`, `icon` | |
| `SortControl` | `options: Record<K,string>`, `value`, `dir`, `onChange(value, dir)` | Orden en móvil (en escritorio, encabezados de tabla). |
| `Toolbar`, `.adm-filter-panel`, `.adm-filter-extra`, `.adm-result-line` | | Barra de búsqueda/filtros y línea "N de M" con chips activos. |

### Capas y estados
| Componente | Props clave | Notas |
| --- | --- | --- |
| `Dialog` | `open`, `onClose`, `title`, `description`, `icon`, `tone`, `danger`, `size` (`sm`·`md`·`lg`), `footer` | Modal accesible. En móvil es una hoja inferior. |
| `ConfirmDialog` | `open`, `title`, `body`, `confirmLabel`, `cancelLabel`, `danger`, `busy`, `onConfirm`, `onCancel` | `alertdialog`; el foco cae en confirmar. **Toda acción destructiva pasa por aquí.** |
| `Drawer` + `DrawerSection` | `open`, `onClose`, `title`, `label`, `footer`, `width` | Vista rápida lateral. |
| `Modal` (heredado) | `open`, `onClose`, `maxWidth`, `label` | Solo marco; para páginas antiguas. Las nuevas usan `Dialog`. |
| `Tabs` + `TabPanel` | `tabs: { id, label, icon, count }[]`, `value`, `onChange`, `label`, `idBase` / `id`, `idBase`, `active` | WAI-ARIA con flechas. Guarda la pestaña en la URL si tiene sentido (ver perfil, `?tab=`). |
| `useFlash()` + `<Flash>` | `showFlash(msg, error?)` | Toast arriba a la derecha (`status`/`alert`). |
| `Notice` | `tone` (`info`·`warn`·`error`·`ok`), `title`, `action` | Aviso en línea. |
| `EmptyState` (`icon`, `title`, `text`, `action`, `compact`), `ErrorState` (`title`, `detail`, `onRetry`), `LoadingLine`, `Skeleton`, `SkeletonRows` | | Estados consistentes: no uses textos sueltos tipo "Cargando…". |
| `Pager` | `page`, `totalPages`, `onPage`, `total`, `pageSize`, `noun` | Con `total` muestra "1–25 de 80". |

### Hooks y utilidades
- `useDialogBehavior(open, ref, onClose)`: Escape (solo la capa superior), trampa de foco, bloqueo de scroll y foco devuelto. Ya lo usan `Dialog`, `ConfirmDialog`, `Drawer`, `Modal`, el cajón móvil y la búsqueda.
- `AdminPortal`: renderiza dentro de `.adm-root` (conserva tokens) fuera de cualquier contenedor. Úsalo para overlays propios.
- `useSlashFocus(ref)`: atajo "/" (no se activa con un diálogo abierto).
- `useLocalPref(key, initial)`: preferencias por visitante (densidad, sidebar) tolerantes a almacenamiento bloqueado.
- `cx(...)`, `toneAttrs(tone, color)`.

## Patrones de UX del panel

1. **Los contadores son filtros**: un riel de `KpiTile compact onClick active` sobre la tabla (Estudiantes, Accesos). Un clic, sin selects.
2. **Fila → cajón**: la fila abre una vista rápida (`Drawer`) y queda seleccionada (`selectedKey`); el perfil completo es la acción primaria del pie.
3. **Una acción primaria por zona** (dorada); el resto `secondary`/`ghost`; lo destructivo `danger` + `ConfirmDialog` con el nombre de la persona en el texto.
4. **Números**: `adm-num`/`numeric` (mono, tabulares), `toLocaleString("es-MX")`, fechas cortas en tablas (`shortDate`) con la larga en `title`.
5. **Urgencia con tono, no con texto rojo suelto**: `daysLeftTone`, `scoreTone`.
6. **Estados honestos**: demo, cargando, error y vacío siempre explícitos (`Notice`, `EmptyState`, `DataTable loading/error/empty`).
7. **Responsive hasta 390 px sin scroll horizontal de página**: tablas con `renderCard` o scroll interno; toolbars que envuelven; `adm-mobile-only` / `adm-desktop-only` para variantes.

## Accesibilidad (obligatorio)

- Todo elemento interactivo es `<button>`/`<a>`; foco visible dorado (global en `.adm-root`).
- `IconButton` siempre con `label`. Filas clicables con `rowLabel`.
- Diálogos y cajones: `useDialogBehavior` (ya incluido). Escape cierra solo la capa de arriba.
- Encabezados ordenables con `aria-sort`; filtros conmutables con `aria-pressed`; grupos con `role="radiogroup"`/`tablist`.
- Avisos de resultado con `aria-live` (`Flash`, línea "N de M").

## Migrar una página heredada

| Antes | Ahora |
| --- | --- |
| `cardStyle` + `cardHeadStyle` | `<Panel icon title>` |
| `StatCard` + `statGridStyle` | `<KpiTile>` + `<KpiGrid>` |
| `tableWrapStyle`/`thStyle`/`tdStyle` | `<DataTable>` |
| `smallBtnStyle`, `primaryBtnStyle`, `dangerBtnStyle`… | `<Button variant size>` |
| `inputStyle` + `labelStyle` | `<FormField>` + `<TextInput>`/`<SelectInput>`/`<TextArea>` |
| `Modal` + `modalTitleStyle` + botones | `<Dialog title description footer>` |
| `Badge text color` | `<Pill color>` o `<Pill tone>` |
| `PageIntro` | prop `description` de `AdminShell` |
| `Field` + `fieldGridStyle` | `<DescriptionList>` |
| `.adm-desktop-only`/`.adm-mobile-only` duplicando tabla y tarjetas | `DataTable renderCard` |

Las exportaciones heredadas siguen funcionando (ya con los tokens nuevos), así que se puede migrar por partes.

## Trampas conocidas

- **No uses `backdrop-filter` ni `transform` permanentes en contenedores**: crean un bloque contenedor y rompen los `position: fixed` de dentro. Los overlays de `ui.tsx` ya van por portal.
- En rejillas, los hijos necesitan `min-width: 0` para que una tabla ancha no empuje la página (las clases `adm-stack`/`adm-grid-*`/`adm-split` ya lo hacen).
- `--tone` en SVG: los atributos de presentación no resuelven `var()`; usa `TONE_HEX[tone]` (así lo hace `KpiTile` con `SparkChart`).
- `<Link>` de TanStack pone `aria-current` por coincidencia parcial; el sidebar usa `activeOptions={{ exact: true }}`.
- Restricciones de los tests: `AdminShell.tsx` debe conservar `case "Prueba vencida":`, `case "Acceso cancelado":` y el literal `reloadDocument={item.path === "/admin/revision-learning-paths"}`; las pantallas admin no pueden decidir "Pro" con `.plan === "paga"` (usa `classifyStudent`).
- No cambies lógica de negocio: `src/lib/admin/student-status.ts` y las server functions se quedan como están; los helpers nuevos van en `admin-presentation.ts` (puros y con test).
