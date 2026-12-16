"use client";

import type { ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { clampQty } from "@/lib/counting";
import { fmtMinor, type DisplayCurrency } from "@/lib/format";
import {
  DENOMINATION_KIND_LABELS,
  type DenominationKind,
} from "@/lib/domain";

export interface CounterDenomination {
  id: string;
  valueMinor: number;
  kind: string;
  /** Texto extra junto al tipo (ej. "quedan 4" en cajas con stock). */
  hint?: string;
}

// Filas de conteo por denominación compartidas por el arqueo, la calculadora
// y el desglose de /registrar. NO llevan marco propio: son filas divididas y
// la tarjeta la pone quien las usa (`<Card padding="none">`). El subtotal va en una línea
// propia bajo la fila (aparece solo con cantidad > 0) para que nunca se salga
// en móviles: los controles ya ocupan 44 + 56 + 44 px (el botón de icono mide
// lo mismo que el campo: 44 px en táctil y 36 px con ratón).
// Los aria-label («Quitar…», «Cantidad de…», «Añadir…») los usan los tests
// E2E para localizar cada control: no cambiarlos.
export function DenominationCounter({
  denominations,
  quantities,
  onQtyChange,
  currency,
}: {
  denominations: CounterDenomination[];
  quantities: Record<string, number>;
  onQtyChange: (id: string, qty: number) => void;
  currency: DisplayCurrency;
}) {
  const setQty = (id: string, value: number) => {
    onQtyChange(id, clampQty(value));
  };

  return (
    <div className="divide-y divide-line-2">
      {denominations.map((d) => {
        const qty = quantities[d.id] ?? 0;
        const subtotal = d.valueMinor * qty;
        const valueLabel = fmtMinor(d.valueMinor, currency);
        return (
          <div key={d.id} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="money truncate text-sm font-medium text-heading">
                  {valueLabel}
                </div>
                <div className="truncate text-xs text-muted">
                  {DENOMINATION_KIND_LABELS[d.kind as DenominationKind] ??
                    d.kind}
                  {d.hint ? ` · ${d.hint}` : ""}
                </div>
              </div>
              <div className="flex flex-none items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="flex-none"
                  onClick={() => setQty(d.id, qty - 1)}
                  aria-label={`Quitar ${valueLabel}`}
                >
                  <Minus />
                </Button>
                <Input
                  value={qty === 0 ? "" : String(qty)}
                  onChange={(e) => setQty(d.id, Number(e.target.value))}
                  inputMode="numeric"
                  placeholder="0"
                  className="money w-14 flex-none px-1 text-center font-semibold"
                  aria-label={`Cantidad de ${valueLabel}`}
                />
                <Button
                  variant="outline"
                  size="icon"
                  className="flex-none"
                  onClick={() => setQty(d.id, qty + 1)}
                  aria-label={`Añadir ${valueLabel}`}
                >
                  <Plus />
                </Button>
              </div>
            </div>
            {qty > 0 && (
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="money text-xs text-muted">
                  {qty} × {valueLabel}
                </span>
                <span className="money text-sm font-semibold text-heading">
                  {fmtMinor(subtotal, currency)}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Esqueleto de las dos pantallas de conteo (arqueo y calculadora), definido
// UNA vez para que no vuelvan a divergir:
//  - móvil: resumen pegado arriba → lista de denominaciones → acciones;
//  - escritorio (`@4xl/main`): lista a la izquierda y, a la derecha, resumen +
//    acciones en una columna que se queda fija mientras se recorre la lista.
// En el DOM la lista va primero y la columna después, así el orden de
// tabulación es contar y luego guardar. En móvil la columna es
// `display: contents`: sus hijos pasan a ser hijos de `root` y el resumen
// sube con `order-first`. Es lo ÚNICO que se reordena y no tiene nada
// enfocable, así que el tabulado sigue el orden que se ve.
// `root` es flex en móvil y no grid: un hijo sticky de una rejilla no puede
// salir de su celda, y el resumen se soltaría al primer scroll.
export const COUNT_LAYOUT = {
  root: "flex flex-col gap-5 @4xl/main:grid @4xl/main:grid-cols-12 @4xl/main:items-start",
  list: "min-w-0 @4xl/main:col-span-8",
  aside:
    "contents @4xl/main:sticky @4xl/main:top-4 @4xl/main:col-span-4 @4xl/main:flex @4xl/main:min-w-0 @4xl/main:flex-col @4xl/main:gap-4",
} as const;

/**
 * Tarjeta «Total contado» de las pantallas de conteo. En móvil se queda
 * pegada arriba mientras se recorre la lista, sobre una franja del color del
 * lienzo que tapa las filas que pasan por debajo.
 *
 * OJO, fijado por el test E2E de arqueo: `total` se pinta como UN solo nodo
 * de texto y esta tarjeta se monta UNA vez por pantalla (nada de copia móvil
 * + copia escritorio): «1 750 CUP» a secas solo puede casar con un elemento.
 * Por eso no es un StatCard, que parte cifra y unidad.
 */
export function CountSummary({
  total,
  children,
}: {
  /** Monto ya formateado con fmtMinor. */
  total: string;
  /** Detalle junto al total: teórico y diferencia, número de piezas… */
  children?: ReactNode;
}) {
  return (
    <div className="sticky top-0 z-10 order-first -mx-5 -my-2 bg-app px-5 py-2 md:mx-0 md:px-0 @4xl/main:static @4xl/main:order-none @4xl/main:my-0 @4xl/main:bg-transparent @4xl/main:py-0">
      <Card className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="text-xs font-medium text-muted">Total contado</div>
          <div className="money mt-1 text-[22px] font-semibold tracking-tight break-words text-heading">
            {total}
          </div>
        </div>
        {children && (
          // ml-auto: si el total es largo y el detalle baja de línea, sigue
          // pegado a la derecha.
          <div className="ml-auto flex min-w-0 flex-col items-end gap-1.5">
            {children}
          </div>
        )}
      </Card>
    </div>
  );
}
