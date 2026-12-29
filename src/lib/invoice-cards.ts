// Datos de las filas de factura. Las pintan /facturas, la ficha de un
// contacto, Inicio y la campana: la consulta (`include`) y el mapeo viven
// aquí una sola vez.

import type { Prisma } from "@prisma/client";
import { debtProgress, sumAmounts } from "@/lib/debts-core";
import type { DisplayCurrency } from "@/lib/format";

export const INVOICE_CARD_INCLUDE = {
  contact: { select: { id: true, name: true } },
  currency: { select: { id: true, code: true, decimalPlaces: true } },
  payments: { select: { amountMinor: true } },
  _count: { select: { items: true } },
} satisfies Prisma.InvoiceInclude;

type InvoiceForCard = Prisma.InvoiceGetPayload<{
  include: typeof INVOICE_CARD_INCLUDE;
}>;

export interface InvoiceCardData {
  id: string;
  direction: string;
  status: string;
  number: string | null;
  description: string;
  contactId: string | null;
  contactName: string | null;
  currencyId: string;
  currency: DisplayCurrency;
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  /** Porcentaje pagado, 0–100. */
  pct: number;
  dueAt: Date | null;
  /** Gastos del desglose; 0 si es de un solo monto. */
  itemCount: number;
}

export function toInvoiceCard(invoice: InvoiceForCard): InvoiceCardData {
  return {
    id: invoice.id,
    direction: invoice.direction,
    status: invoice.status,
    number: invoice.number,
    description: invoice.description,
    contactId: invoice.contactId,
    contactName: invoice.contact?.name ?? null,
    currencyId: invoice.currencyId,
    currency: invoice.currency,
    totalMinor: invoice.totalMinor,
    ...debtProgress(invoice.totalMinor, sumAmounts(invoice.payments)),
    dueAt: invoice.dueAt,
    itemCount: invoice._count.items,
  };
}
