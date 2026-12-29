"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtMinor, type DisplayCurrency } from "@/lib/format";
import {
  MAX_INVOICE_ITEMS,
  readItemDrafts,
  type InvoiceItemDraft,
} from "@/lib/invoices-core";

/** Fila del desglose; `id` solo la identifica en pantalla. */
export interface InvoiceItemRow extends InvoiceItemDraft {
  id: number;
}

/**
 * Desglose de una factura: una fila por gasto (o concepto, si se cobra) y el
 * total, que se suma solo. Las filas vacías se ignoran al guardar.
 */
export function InvoiceItemsField({
  rows,
  onChange,
  currency,
  receivable,
}: {
  rows: InvoiceItemRow[];
  onChange: (rows: InvoiceItemRow[]) => void;
  currency: DisplayCurrency | undefined;
  receivable: boolean;
}) {
  const noun = receivable ? "concepto" : "gasto";
  const Noun = receivable ? "Concepto" : "Gasto";
  const { items, totalMinor, complete } = readItemDrafts(rows, currency);

  const edit = (id: number, change: Partial<InvoiceItemDraft>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...change } : row)));
  const add = () =>
    onChange([
      ...rows,
      {
        id: Math.max(0, ...rows.map((row) => row.id)) + 1,
        description: "",
        amount: "",
      },
    ]);

  return (
    <div
      role="group"
      aria-label={receivable ? "Conceptos de la factura" : "Gastos de la factura"}
      className="flex flex-col gap-2"
    >
      {rows.map((row, index) => (
        <div key={row.id} className="flex items-center gap-2">
          <Input
            aria-label={`${Noun} ${index + 1}`}
            value={row.description}
            onChange={(e) => edit(row.id, { description: e.target.value })}
            placeholder={receivable ? "Servicio, producto…" : "Bebidas, transporte…"}
            maxLength={120}
            // La fila recién añadida recibe el foco; las del principio no, o
            // saltaría el teclado al abrir el formulario.
            autoFocus={index > 0 && !row.description && !row.amount}
            className="min-w-0 flex-1"
          />
          <Input
            aria-label={`Monto del ${noun} ${index + 1}`}
            value={row.amount}
            onChange={(e) => edit(row.id, { amount: e.target.value })}
            inputMode="decimal"
            placeholder="0"
            className="w-24 flex-none text-right"
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Quitar ${noun} ${index + 1}`}
            className="-mr-2 flex-none"
            disabled={rows.length === 1}
            onClick={() => onChange(rows.filter((other) => other.id !== row.id))}
          >
            <X />
          </Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_INVOICE_ITEMS}
          onClick={add}
        >
          <Plus className="size-3.5" />
          Añadir {noun}
        </Button>
        {currency && (
          <p className="text-sm text-muted">
            Total:{" "}
            <span className="money font-semibold whitespace-nowrap text-heading">
              {fmtMinor(totalMinor, currency)}
            </span>
          </p>
        )}
      </div>
      {items.length > 0 && !complete && (
        <p className="text-xs text-muted">
          Cada {noun} necesita una descripción y un monto.
        </p>
      )}
    </div>
  );
}
