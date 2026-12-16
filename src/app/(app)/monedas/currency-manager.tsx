"use client";

import { useState } from "react";
import Link from "next/link";
import { EllipsisVertical, Eye, EyeOff, Star } from "lucide-react";
import { ConfirmDrawer } from "@/components/confirm-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  setBaseCurrency,
  toggleCurrency,
} from "@/app/actions/currency-actions";
import { runAction } from "@/lib/run-action";
import { useRefresh } from "@/lib/use-refresh";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

export interface CurrencyItem {
  id: string;
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isBase: boolean;
  active: boolean;
  kind: string;
  accountCount: number;
  denominationCount: number;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * Línea secundaria de la fila: nombre y contadores con su plural («1
 * cuenta», no «1 cuentas»). Una moneda digital no lleva denominaciones, así
 * que no se mencionan (la insignia «Digital» ya lo dice).
 */
export function currencyMeta(currency: CurrencyItem): string {
  return [
    currency.name,
    currency.kind === "DIGITAL"
      ? null
      : currency.denominationCount === 0
        ? "sin denominaciones"
        : plural(currency.denominationCount, "denominación", "denominaciones"),
    currency.accountCount > 0
      ? plural(currency.accountCount, "cuenta", "cuentas")
      : null,
    currency.decimalPlaces === 0
      ? "sin decimales"
      : plural(currency.decimalPlaces, "decimal", "decimales"),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Lista de monedas: UNA tarjeta con una fila por divisa. Cada fila enlaza a
 * su detalle (denominaciones) y lleva sus acciones en un menú ⋮, como las
 * categorías y las denominaciones: «Hacer base» (con confirmación en drawer:
 * cambia en qué moneda se consolidan los totales) y ocultar/mostrar (de un
 * toque). El alta vive en el drawer de la página.
 */
export function CurrencyManager({
  currencies,
}: {
  currencies: CurrencyItem[];
}) {
  const { showToast } = useUI();
  // La moneda y el «abierto» van aparte: al cerrar, el drawer sigue
  // pintando su código mientras dura la animación de salida.
  const [newBase, setNewBase] = useState<CurrencyItem | null>(null);
  const [baseOpen, setBaseOpen] = useState(false);
  // Cambio de visibilidad en vuelo y, tras el éxito, el refresco de la
  // página (`refreshing`, ver useRefresh): mientras dure alguno de los dos,
  // ningún ⋮ se abre. La action es un toggle de verdad, así que un segundo
  // toque sobre la fila que aún dice «Ocultar» lo deshacía. Antes el
  // bloqueo se soltaba al volver la action, cuando la página refrescada
  // podía seguir en camino.
  const [pendingId, setPendingId] = useState<string | null>(null);
  const { refreshing, refresh } = useRefresh();
  const toggleBusy = pendingId !== null || refreshing;

  const toggle = async (id: string) => {
    if (toggleBusy) return;
    setPendingId(id);
    const result = await runAction(() => toggleCurrency(id));
    // En la misma tanda: el bloqueo pasa de `pendingId` a `refreshing`.
    if (result.success) refresh();
    setPendingId(null);
    showToast(
      result.success
        ? result.data.active
          ? "Moneda visible"
          : "Moneda oculta"
        : result.error
    );
  };

  const makeBase = async () => {
    if (!newBase) return null;
    const result = await runAction(() => setBaseCurrency(newBase.id));
    if (!result.success) return result.error;
    showToast("Moneda base actualizada");
    setBaseOpen(false);
    return null;
  };

  return (
    <>
      {currencies.length > 0 && (
        <Card padding="none" className="divide-y divide-line-2 overflow-hidden">
          {currencies.map((currency) => (
            // El enlace al detalle y el menú son HERMANOS (un botón dentro de
            // un <a> no es válido). Una sola línea a cualquier ancho: antes
            // los dos botones bajaban a una segunda en móvil.
            <div
              key={currency.id}
              className="flex items-center gap-2 py-1.5 pr-2 pl-4"
            >
              <Link
                href={`/monedas/${currency.id}`}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-9 flex-none items-center justify-center rounded-xl font-semibold",
                    // Oculta: tesela neutra, sin el tinte de acento.
                    currency.active
                      ? "bg-chip text-brand-ink"
                      : "bg-subtle text-ink-soft",
                    // Símbolos largos («CUC$») no caben a tamaño normal.
                    currency.symbol.length > 2 ? "text-[11px]" : "text-sm"
                  )}
                >
                  {currency.symbol}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium text-heading transition-colors group-hover:text-brand-ink">
                      {currency.code}
                    </span>
                    {currency.isBase && <Badge variant="featured">Base</Badge>}
                    {currency.kind === "DIGITAL" && (
                      <Badge variant="neutral">Digital</Badge>
                    )}
                    {/* Oculta: insignia y contraste normal, no opacidad. */}
                    {!currency.active && (
                      <Badge variant="neutral">Oculta</Badge>
                    )}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {currencyMeta(currency)}
                  </span>
                </span>
              </Link>

              {currency.isBase ? (
                // La base no se oculta ni se «hace base»: sin menú. El hueco
                // (del tamaño del botón ⋮) mantiene alineadas las filas.
                <span aria-hidden className="size-11 flex-none dense:size-9" />
              ) : (
                // modal={false}: «Hacer base» abre un drawer (diálogo modal).
                // Con el menú también modal, los dos se disputan el foco y
                // el bloqueo de punteros del body.
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="flex-none"
                      aria-label={`Opciones de ${currency.code}`}
                      disabled={toggleBusy}
                    >
                      <EllipsisVertical />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    <DropdownMenuItem
                      onSelect={() => {
                        setNewBase(currency);
                        setBaseOpen(true);
                      }}
                    >
                      <Star />
                      Hacer base
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => void toggle(currency.id)}
                    >
                      {currency.active ? <EyeOff /> : <Eye />}
                      {currency.active ? "Ocultar" : "Mostrar"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          ))}
        </Card>
      )}

      <ConfirmDrawer
        open={baseOpen}
        onClose={() => setBaseOpen(false)}
        title={`¿Hacer de ${newBase?.code ?? ""} la moneda base?`}
        description="Los totales se consolidarán en esta moneda. Las tasas registradas no cambian: solo hace falta un par (directo o inverso) entre cada moneda y la nueva base."
        confirmLabel="Confirmar base"
        busyLabel="Guardando…"
        tone="default"
        onConfirm={makeBase}
      />
    </>
  );
}
