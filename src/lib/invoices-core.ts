// Lógica pura de facturas: estado que se muestra, textos, orden por urgencia
// y qué parte del monto de un movimiento cuenta en la moneda de la factura.
// Sin Prisma ni React — se testea en invoices-core.test.ts.

import { debtTone, type CommitmentTone } from "@/lib/commitment-tones";
import type { CategoryKind, InvoiceStatus } from "@/lib/domain";
import { amountOrNull } from "@/lib/op-rate";

/** Estado tras un cambio de total o de pagos. CANCELLED no pasa por aquí. */
export function invoiceStatusFor(
  totalMinor: number,
  paidMinor: number
): Extract<InvoiceStatus, "OPEN" | "PAID"> {
  return paidMinor >= totalMinor ? "PAID" : "OPEN";
}

/**
 * Pagar una factura es un gasto y cobrarla, un ingreso: vale tanto para el
 * tipo del movimiento como para el de la categoría admitida.
 */
export function invoiceKind(direction: string): CategoryKind {
  return direction === "RECEIVABLE" ? "INCOME" : "EXPENSE";
}

/** «Pendiente», «Pagada en parte», «Cobrada», «Anulada»… */
export function invoiceStatusLabel(invoice: {
  direction: string;
  status: string;
  paidMinor: number;
}): string {
  const settled = invoice.direction === "RECEIVABLE" ? "Cobrada" : "Pagada";
  if (invoice.status === "CANCELLED") return "Anulada";
  if (invoice.status === "PAID") return settled;
  return invoice.paidMinor > 0 ? `${settled} en parte` : "Pendiente";
}

/** «Pagado X de Y (N%)»; los montos llegan ya formateados. */
export function invoicePaidLabel(
  direction: string,
  paid: string,
  total: string,
  pct: number
): string {
  const verb = direction === "RECEIVABLE" ? "Cobrado" : "Pagado";
  return `${verb} ${paid} de ${total} (${pct}%)`;
}

/**
 * Segunda línea de una factura: número y contacto, lo que haya. Sin ninguno,
 * al menos la dirección (el color solo no basta para distinguirla). Detrás,
 * cuántos gastos agrupa.
 */
export function invoiceSubtitle(invoice: {
  direction: string;
  number: string | null;
  contactName: string | null;
  itemCount?: number;
}): string {
  const parts = [
    invoice.number && `N.º ${invoice.number}`,
    invoice.contactName,
  ].filter(Boolean);
  if (parts.length === 0) {
    parts.push(
      invoice.direction === "RECEIVABLE"
        ? "Factura por cobrar"
        : "Factura por pagar"
    );
  }
  if (invoice.itemCount) {
    parts.push(invoiceItemsLabel(invoice.direction, invoice.itemCount));
  }
  return parts.join(" · ");
}

/** «4 gastos»; lo que se cobra no es un gasto: «4 conceptos». */
export function invoiceItemsLabel(direction: string, count: number): string {
  const noun = direction === "RECEIVABLE" ? "concepto" : "gasto";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Tope de gastos por factura (lo aplica el schema). */
export const MAX_INVOICE_ITEMS = 100;

/** Fila del desglose tal como se escribe en el formulario. */
export interface InvoiceItemDraft {
  description: string;
  amount: string;
}

/**
 * Lee el desglose a medio escribir: las filas vacías no cuentan y `complete`
 * exige descripción y monto en las demás (y al menos una). El total suma lo
 * que ya se entiende, para verlo crecer mientras se teclea.
 */
export function readItemDrafts(
  drafts: readonly InvoiceItemDraft[],
  currency: { decimalPlaces: number } | undefined
): { items: InvoiceItemDraft[]; totalMinor: number; complete: boolean } {
  const items = drafts
    .map(({ description, amount }) => ({
      description: description.trim(),
      amount: amount.trim(),
    }))
    .filter(({ description, amount }) => description || amount);
  const amounts = items.map(({ amount }) => amountOrNull(amount, currency));
  return {
    items,
    totalMinor: amounts.reduce<number>((sum, minor) => sum + (minor ?? 0), 0),
    complete:
      items.length > 0 &&
      items.every(({ description }) => description) &&
      amounts.every((minor) => minor !== null),
  };
}

/** Tono del mapa de compromisos; vencida manda sobre la dirección. */
export function invoiceTone(
  direction: string,
  state: { status?: string; overdue?: boolean } = {}
): CommitmentTone {
  const tone = debtTone(direction, state.status);
  return tone !== "neutral" && state.overdue ? "danger" : tone;
}

/**
 * Orden de las pendientes: vencimiento más cercano primero (las vencidas
 * quedan arriba por ser fechas pasadas), sin vencimiento al final; luego mayor
 * pendiente y concepto.
 */
export function compareInvoicesByUrgency(
  a: { dueAt: Date | null; remainingMinor: number; description: string },
  b: { dueAt: Date | null; remainingMinor: number; description: string }
): number {
  if (a.dueAt && b.dueAt) {
    const diff = a.dueAt.getTime() - b.dueAt.getTime();
    if (diff !== 0) return diff;
  } else if (a.dueAt !== b.dueAt) {
    return a.dueAt ? -1 : 1;
  }
  if (a.remainingMinor !== b.remainingMinor) {
    return b.remainingMinor - a.remainingMinor;
  }
  return a.description.localeCompare(b.description, "es");
}

/**
 * Cuánto paga un movimiento EN LA MONEDA DE LA FACTURA: si se pagó desde una
 * cuenta en otra divisa, lo que cuenta es el monto original
 * (counterAmountMinor), no lo que salió de la cuenta.
 */
export function invoiceAmountOfMovement(movement: {
  amountMinor: number;
  counterAmountMinor: number | null;
}): number {
  return movement.counterAmountMinor ?? movement.amountMinor;
}
