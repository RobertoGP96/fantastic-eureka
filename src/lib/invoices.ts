import "server-only";

import { cache } from "react";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import { INVOICE_CARD_INCLUDE, toInvoiceCard } from "@/lib/invoice-cards";
import { invoiceStatusFor } from "@/lib/invoices-core";

type Db = PrismaClient | Prisma.TransactionClient;

/** Pagado hasta ahora, en la moneda de la factura. */
export async function invoicePaidMinor(
  invoiceId: string,
  db: Db = prisma
): Promise<number> {
  const paid = await db.invoicePayment.aggregate({
    where: { invoiceId },
    _sum: { amountMinor: true },
  });
  return paid._sum.amountMinor ?? 0;
}

/**
 * Bloquea la fila de la factura hasta el final de la transacción y la
 * devuelve ya releída. Llamar ANTES de sumar sus pagos (mismo motivo que
 * `lockDebt`: bajo READ COMMITTED dos pagos simultáneos verían el mismo
 * pendiente).
 */
export async function lockInvoice(
  tx: Prisma.TransactionClient,
  invoiceId: string
): Promise<{ status: string; totalMinor: number }> {
  return tx.invoice.update({
    where: { id: invoiceId },
    data: { updatedAt: new Date() },
    select: { status: true, totalMinor: true },
  });
}

/**
 * Recalcula Pendiente ⇄ Pagada tras cambiar sus pagos o su total. Una factura
 * anulada no se toca. Con el bloqueo de `lockInvoice` ya tomado.
 */
export async function syncInvoiceStatus(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  invoice: { status: string; totalMinor: number }
): Promise<void> {
  if (invoice.status === "CANCELLED") return;
  const paid = await invoicePaidMinor(invoiceId, tx);
  await tx.invoice.update({
    where: { id: invoiceId },
    data: { status: invoiceStatusFor(invoice.totalMinor, paid) },
  });
}

// cache() de React, como upcomingInstallments: la campana del layout y la
// página de Inicio comparten una sola consulta por render.
const loadUpcomingInvoices = cache(
  async (userId: string, withinDays: number) => {
    const limit = new Date();
    limit.setDate(limit.getDate() + withinDays);
    limit.setHours(23, 59, 59, 999);

    const invoices = await prisma.invoice.findMany({
      where: { userId, status: "OPEN", dueAt: { lte: limit } },
      include: INVOICE_CARD_INCLUDE,
      orderBy: { dueAt: "asc" },
    });
    return invoices.map(toInvoiceCard);
  }
);

/**
 * Facturas pendientes vencidas o que vencen dentro de `withinDays` días. El
 * array se comparte dentro del render: copiar antes de reordenar.
 */
export function upcomingInvoices(userId: string, withinDays = 7) {
  return loadUpcomingInvoices(userId, withinDays);
}
