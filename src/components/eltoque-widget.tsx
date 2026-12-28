import { Suspense } from "react";
import { CircleDollarSign } from "lucide-react";
import { RateSparkline } from "@/components/rate-sparkline";
import {
  WidgetGuard,
  WidgetPlaceholder,
} from "@/components/dashboard-widgets";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardWidget } from "@/lib/dashboard-prefs";
import { eltoqueRates, isEltoqueConfigured } from "@/lib/eltoque";
import {
  DEFAULT_ELTOQUE_CODES,
  eltoqueRows,
  eltoqueUpdatedAt,
  type EltoqueRow,
} from "@/lib/eltoque-core";
import { fmtDateTime, fmtRate } from "@/lib/format";

// Gadget «Tasas elTOQUE»: tasas del mercado informal, SOLO informativas (no
// tocan saldos ni las tasas del usuario). Citar la fuente es condición de uso
// de su API: el pie no es decorativo.

/** «+5 CUP», «-2.5 CUP» o «Sin cambios». */
function deltaLabel(deltaScaled: number): string {
  if (deltaScaled === 0) return "Sin cambios";
  return `${deltaScaled > 0 ? "+" : "-"}${fmtRate(Math.abs(deltaScaled))} CUP`;
}

function RateRow({ row }: { row: EltoqueRow }) {
  return (
    <li className="flex items-center gap-3 border-t border-line-2 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-heading">{row.label}</div>
        <div className="truncate text-xs text-muted">{row.name}</div>
      </div>
      {/* Por debajo de ~256 px el gráfico le quitaría sitio a la cifra. */}
      <span className="hidden flex-none @3xs/widget:block">
        <RateSparkline values={row.trend} width={64} height={28} />
      </span>
      <div className="flex-none text-right">
        <div className="money text-sm font-semibold whitespace-nowrap text-heading">
          {fmtRate(row.rateScaled)} CUP
        </div>
        {/* Neutro, como en /tasas: que suba no es bueno ni malo en sí. */}
        {row.deltaScaled !== null && (
          <div className="money text-[11px] whitespace-nowrap text-muted">
            {deltaLabel(row.deltaScaled)}
          </div>
        )}
      </div>
    </li>
  );
}

export async function EltoqueRatesWidget({
  widget,
}: {
  widget: DashboardWidget;
}) {
  if (!isEltoqueConfigured()) {
    return (
      <WidgetPlaceholder
        icon={CircleDollarSign}
        title="Tasas de elTOQUE sin configurar"
        description="Falta la Clave API de elTOQUE en el servidor."
      />
    );
  }
  const { current, history } = await eltoqueRates();
  const rows = eltoqueRows(
    widget.rateCodes ?? DEFAULT_ELTOQUE_CODES,
    current,
    history
  );
  if (rows.length === 0) {
    return (
      <WidgetPlaceholder
        icon={CircleDollarSign}
        title="Sin tasas por ahora"
        description="elTOQUE no publica en este momento las monedas elegidas. Elige otras desde «Personalizar Inicio»."
      />
    );
  }
  const hasDelta = rows.some((row) => row.deltaScaled !== null);
  return (
    <Card asChild className="flex h-full flex-col">
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-heading">
          <CircleDollarSign className="size-4 text-brand-ink" />
          Tasas elTOQUE
        </h2>
        <ul className="grid grid-cols-1 gap-x-8 @xl/widget:grid-cols-2 @4xl/widget:grid-cols-3">
          {rows.map((row) => (
            <RateRow key={row.code} row={row} />
          ))}
        </ul>
        <p className="mt-auto border-t border-line-2 pt-2.5 text-[11px] text-muted">
          Fuente:{" "}
          <a
            href="https://eltoque.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand-ink hover:underline"
          >
            elTOQUE
          </a>
          , mercado informal · {fmtDateTime(eltoqueUpdatedAt(current))}. Valores
          de referencia
          {hasDelta ? "; variación frente al cierre del día anterior" : ""}.
        </p>
      </section>
    </Card>
  );
}

/**
 * El gadget con su propia espera: es el único que depende de un servicio
 * externo, y sin este <Suspense> una respuesta lenta de elTOQUE retendría
 * Inicio entero en su skeleton.
 */
export function EltoqueRatesCell({ widget }: { widget: DashboardWidget }) {
  return (
    <Suspense
      fallback={
        <Card className="h-full">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-4 h-28 w-full" />
        </Card>
      }
    >
      <WidgetGuard render={() => EltoqueRatesWidget({ widget })} />
    </Suspense>
  );
}
