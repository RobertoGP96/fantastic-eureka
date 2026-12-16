"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TRANSACTION_KINDS,
  TRANSACTION_KIND_LABELS,
} from "@/lib/domain";
import { cn } from "@/lib/utils";

const ALL = "__all__";

interface Option {
  id: string;
  name: string;
}

interface Filters {
  mes: string;
  cuenta: string;
  categoria: string;
  tipo: string;
}

const MONTH_FMT = new Intl.DateTimeFormat("es", { month: "long" });

// Toda la barra comparte alto: 44 px en táctil y 36 px con ratón (`dense:`),
// el del control segmentado. Los filtros traen 32 px de fábrica con ratón;
// aquí se igualan para que la fila no baile.
const CONTROL_HEIGHT = "min-h-11 dense:min-h-9";

// Hueco del período (selector de mes o «Todo el historial»): en móvil ocupa
// lo que deja el control segmentado; en escritorio tiene ancho fijo para que
// los filtros no se desplacen al cambiar de modo ni de mes.
const PERIOD_SLOT = "min-w-0 flex-1 @2xl/main:w-52 @2xl/main:flex-none";

// Piezas del selector de mes. Van dentro de un marco con overflow-hidden, así
// que el foco se pinta hacia dentro (ring-inset) para que no quede recortado.
const STEP_ARROW =
  "flex h-full w-11 flex-none items-center justify-center text-ink-soft transition-colors hover:bg-subtle hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset dense:w-9";

// Filtro compacto: en móvil los tres llenan la fila repartiéndose el ancho
// según su texto (flex-auto: el que lleva un nombre de cuenta toma más); en
// escritorio miden lo que su texto. Un valor largo se trunca en vez de
// desbordar la barra.
const FILTER_TRIGGER = `min-w-0 flex-auto @2xl/main:max-w-56 @2xl/main:flex-none ${CONTROL_HEIGHT}`;
// Filtro con valor: tinte de acento, para distinguirlo de «todas» de un vistazo.
const FILTER_ACTIVE = "border-brand-soft bg-chip text-brand-ink hover:bg-chip";

const PERIOD_OPTIONS = [
  { value: "mes", label: "Mes" },
  { value: "todo", label: "Todo" },
] as const;

type Period = (typeof PERIOD_OPTIONS)[number]["value"];

function shiftMonth(mes: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(mes);
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const monthIndex = (match ? Number(match[2]) - 1 : now.getMonth()) + delta;
  const date = new Date(year, monthIndex, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** «Diciembre 2026»: sin el «de», que a 375 px no cabía junto a las flechas. */
function monthLabel(mes: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!match) return "";
  const month = MONTH_FMT.format(
    new Date(Number(match[1]), Number(match[2]) - 1, 1)
  );
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${match[1]}`;
}

/**
 * Filtro de una dimensión (cuenta, categoría, tipo). Sin valor, el botón dice
 * de QUÉ filtra («Cuenta»); con valor, lo muestra con tinte de acento. Su
 * nombre accesible lleva siempre las dos cosas. Es un combobox, no un enlace:
 * los tests cuentan los enlaces de toda la página.
 */
function FilterSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  const current = options.find((option) => option.id === value);
  const active = value !== "";
  return (
    <Select
      value={value || ALL}
      onValueChange={(next) => onChange(next === ALL ? "" : next)}
    >
      <SelectTrigger
        aria-label={`${label}: ${current?.name ?? allLabel}`}
        className={cn(FILTER_TRIGGER, active && FILTER_ACTIVE)}
      >
        <span className="truncate">
          <SelectValue>{current?.name ?? label}</SelectValue>
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const KIND_OPTIONS: Option[] = TRANSACTION_KINDS.map((kind) => ({
  id: kind,
  name: TRANSACTION_KIND_LABELS[kind],
}));

export function FilterBar({
  filters,
  accounts,
  categories,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
}) {
  const router = useRouter();
  const isAllTime = filters.mes === "todos";

  const apply = (next: Partial<Filters>) => {
    const merged = { ...filters, ...next };
    const params = new URLSearchParams();
    if (merged.mes) params.set("mes", merged.mes);
    if (merged.cuenta) params.set("cuenta", merged.cuenta);
    if (merged.categoria) params.set("categoria", merged.categoria);
    if (merged.tipo) params.set("tipo", merged.tipo);
    router.replace(`/movimientos?${params.toString()}`);
  };

  // «Mes» vuelve al mes en curso; «Todo» quita el límite de fechas. Antes
  // esto se hacía tocando el nombre del mes, sin nada que lo indicara.
  const changePeriod = (period: Period) => {
    if (period === "todo" && !isAllTime) apply({ mes: "todos" });
    if (period === "mes" && isAllTime) apply({ mes: shiftMonth("", 0) });
  };

  return (
    // Una sola barra y solo filtros (exportar es una acción de la pantalla y
    // va en su cabecera): en móvil el período ocupa su línea y los tres
    // filtros la de debajo; en escritorio todo cabe en una fila.
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex w-full min-w-0 items-center gap-2 @2xl/main:w-auto">
        <Segmented
          size="sm"
          ariaLabel="Período"
          options={PERIOD_OPTIONS}
          value={isAllTime ? "todo" : "mes"}
          onValueChange={changePeriod}
          className="flex-none"
        />
        {isAllTime ? (
          <span className={`${PERIOD_SLOT} truncate px-1 text-sm text-muted`}>
            Todo el historial
          </span>
        ) : (
          <div
            role="group"
            aria-label="Mes"
            className={`${PERIOD_SLOT} flex h-11 items-stretch overflow-hidden rounded-lg border border-line bg-card dense:h-9`}
          >
            <button
              type="button"
              onClick={() => apply({ mes: shiftMonth(filters.mes, -1) })}
              aria-label="Mes anterior"
              className={STEP_ARROW}
            >
              <ChevronLeft className="size-4" />
            </button>
            <span
              aria-live="polite"
              className="flex min-w-0 flex-1 items-center justify-center px-1 text-sm font-medium text-heading"
            >
              <span className="truncate">{monthLabel(filters.mes)}</span>
            </span>
            <button
              type="button"
              onClick={() => apply({ mes: shiftMonth(filters.mes, 1) })}
              aria-label="Mes siguiente"
              className={STEP_ARROW}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        )}
      </div>

      <div className="flex w-full min-w-0 items-center gap-2 @2xl/main:w-auto">
        <FilterSelect
          label="Cuenta"
          allLabel="Todas las cuentas"
          value={filters.cuenta}
          options={accounts}
          onChange={(cuenta) => apply({ cuenta })}
        />
        <FilterSelect
          label="Categoría"
          allLabel="Todas las categorías"
          value={filters.categoria}
          options={categories}
          onChange={(categoria) => apply({ categoria })}
        />
        <FilterSelect
          label="Tipo"
          allLabel="Todos los tipos"
          value={filters.tipo}
          options={KIND_OPTIONS}
          onChange={(tipo) => apply({ tipo })}
        />
      </div>
    </div>
  );
}
