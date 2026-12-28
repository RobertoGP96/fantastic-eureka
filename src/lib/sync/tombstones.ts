// Lápidas de borrado para la app móvil. El pull incremental solo ve filas que
// EXISTEN con updatedAt reciente; un borrado no deja fila, así que se anota
// aquí y el móvil lo replica.
//
// Solo se registran los borrados RAÍZ. Los hijos caen en el móvil por las
// mismas cascadas que aquí (Room replica las FKs de este esquema): al borrar
// una cuenta caen sus movimientos, arqueos y abonos; al borrar una deuda,
// sus abonos y planes; al borrar un movimiento, su desglose y su abono.
// Registrar la lápida SIEMPRE dentro de la transacción del borrado.
//
// El contacto es la excepción a «las mismas cascadas»: aquí la FK de sus
// mensualidades es SET NULL y en Room es RESTRICT, y un SET NULL de la BD no
// mueve `updatedAt` (el pull no lo entregaría). Por eso contact-service
// reescribe las filas que lo referencian ANTES de borrarlo (planes a «sin
// contacto» al eliminar; deudas y planes al destino al fusionar): viajan en
// el mismo pull que la lápida y el móvil debe aplicarlas primero.

import type { Prisma } from "@prisma/client";

export const TOMBSTONE_COLLECTIONS = [
  "account",
  "accountGroup",
  "category",
  "denomination",
  "transaction",
  "debt",
  "paymentPlan",
  // Un contacto borrado nunca tiene deudas (se bloquea); sus mensualidades
  // sueltas quedan sin contacto y llegan además por pull con contactId null.
  "contact",
  // Sus pagos caen en cascada; los movimientos se conservan.
  "invoice",
  // Solo los pagos SIN movimiento, que se quitan por separado; los demás caen
  // con su movimiento o con su factura.
  "invoicePayment",
  "receipt",
  // Vínculo quitado a mano; si se borra uno de los dos lados cae en cascada.
  "receiptLink",
] as const;

export type TombstoneCollection = (typeof TOMBSTONE_COLLECTIONS)[number];

export async function recordTombstone(
  tx: Prisma.TransactionClient,
  userId: string,
  collection: TombstoneCollection,
  rowId: string
): Promise<void> {
  await tx.syncTombstone.create({ data: { userId, collection, rowId } });
}
