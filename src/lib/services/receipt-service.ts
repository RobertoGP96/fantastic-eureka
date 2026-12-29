// Servicio de comprobantes de pago.
//
// Un comprobante es una foto, un PDF o una referencia (al menos una de las
// dos cosas). Respalda cualquier número de facturas, movimientos y pagos, y
// puede guardarse sin vincular. No mueve dinero por sí mismo; la excepción
// es `payInvoiceWithReceipt`, que da por pagada una factura (o una parte) SIN
// tocar ninguna cuenta: ese pago no tiene movimiento y su única prueba es el
// comprobante, así que mientras exista no se puede borrar ni desvincular.
//
// El archivo se sube ANTES de la transacción y se retira si esta falla: como
// mucho queda un archivo huérfano, nunca un comprobante sin su archivo.

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { fmtMinor } from "@/lib/format";
import {
  invoicePaidMinor,
  lockInvoice,
  syncInvoiceStatus,
} from "@/lib/invoices";
import { parseAmountToMinor } from "@/lib/money";
import {
  cleanFileName,
  FILE_EXTENSIONS,
  MAX_FILE_BYTES,
  MAX_USER_BYTES,
  sniffFileType,
} from "@/lib/receipt-file";
import {
  ActionError,
  createReceiptSchema,
  idSchema,
  linkReceiptSchema,
  payInvoiceWithReceiptSchema,
  updateReceiptSchema,
  type ActionResult,
} from "@/lib/schemas";
import type { FileStorage } from "@/lib/storage";
import { recordTombstone } from "@/lib/sync/tombstones";
import type { z } from "zod";
import {
  clientIdOrUndefined,
  inTx,
  type CreateOptions,
  type Db,
  type ServiceContext,
  unexpectedFailure,
} from "./context";

const NOT_FOUND = "Comprobante no encontrado";
const NEEDS_CONTENT = "Añade un archivo o un número de referencia";

export interface ReceiptUpload {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface ReceiptFileOptions {
  file?: ReceiptUpload | null;
  storage?: FileStorage | null;
}

type ReceiptTarget = z.infer<typeof linkReceiptSchema>["target"];
type ReceiptFields = Omit<z.infer<typeof createReceiptSchema>, "target">;

const invalid = (error: { issues: { message: string }[] }) =>
  ({
    success: false,
    error: error.issues[0]?.message ?? "Datos inválidos",
  }) as const;

/** Comprueba que la factura o el movimiento sea del usuario. */
async function assertTarget(
  db: Db,
  userId: string,
  target: ReceiptTarget
): Promise<void> {
  const where = { id: target.id, userId };
  const found =
    target.kind === "invoice"
      ? await db.invoice.findFirst({ where })
      : await db.transaction.findFirst({ where });
  if (!found) {
    throw new ActionError(
      target.kind === "invoice"
        ? "Factura no encontrada"
        : "Movimiento no encontrado"
    );
  }
}

const targetKey = (target: ReceiptTarget) =>
  target.kind === "invoice"
    ? { invoiceId: target.id }
    : { transactionId: target.id };

interface StoredFile {
  fileKey: string;
  fileName: string;
  fileType: string;
  fileSize: number;
}

/**
 * Sube el archivo (si hay), ejecuta `save` con sus datos y lo retira si algo
 * falla. `save` recibe null cuando el comprobante es solo una referencia.
 */
async function withStoredFile<T>(
  { db, userId }: ServiceContext,
  { file, storage }: ReceiptFileOptions,
  save: (stored: StoredFile | null) => Promise<T>
): Promise<T> {
  if (!file) return save(null);
  if (!storage) {
    throw new ActionError(
      "Los archivos no están disponibles ahora; usa el número de referencia"
    );
  }
  if (file.bytes.length > MAX_FILE_BYTES) {
    throw new ActionError("El archivo pesa demasiado (máximo 4 MB)");
  }
  const fileType = sniffFileType(file.bytes);
  if (!fileType) {
    throw new ActionError("Formato no admitido: usa una foto o un PDF");
  }
  const used = await db.receipt.aggregate({
    where: { userId },
    _sum: { fileSize: true },
  });
  if ((used._sum.fileSize ?? 0) + file.bytes.length > MAX_USER_BYTES) {
    throw new ActionError(
      "No te queda espacio para más archivos; elimina algún comprobante"
    );
  }

  const fileKey = `${userId}/${randomUUID()}.${FILE_EXTENSIONS[fileType]}`;
  try {
    await storage.put(fileKey, file.bytes, fileType);
  } catch (error) {
    console.error("Subida de comprobante:", error);
    throw new ActionError("No se pudo subir el archivo; inténtalo de nuevo");
  }
  try {
    return await save({
      fileKey,
      fileName: cleanFileName(file.name, fileType),
      fileType,
      fileSize: file.bytes.length,
    });
  } catch (error) {
    await removeFile(storage, fileKey);
    throw error;
  }
}

/** Borra el archivo; si falla solo se anota (queda huérfano, no visible). */
async function removeFile(storage: FileStorage, key: string): Promise<void> {
  try {
    await storage.remove(key);
  } catch (error) {
    console.error("Borrado del archivo de un comprobante:", error);
  }
}

function insertReceipt(
  tx: Prisma.TransactionClient,
  userId: string,
  data: ReceiptFields,
  stored: StoredFile | null,
  id?: string
) {
  if (!stored && !data.reference) throw new ActionError(NEEDS_CONTENT);
  return tx.receipt.create({
    data: {
      id: clientIdOrUndefined(id),
      userId,
      reference: data.reference || null,
      note: data.note || null,
      issuedAt: data.issuedAt ?? new Date(),
      ...stored,
    },
  });
}

/** Ids de cliente (solo push móvil): `id` → Receipt; `linkId` → su vínculo. */
export interface CreateReceiptOptions
  extends CreateOptions,
    ReceiptFileOptions {
  linkId?: string;
}

/** Guarda un comprobante y, si se indica, lo vincula a la vez. */
export async function createReceipt(
  ctx: ServiceContext,
  input: unknown,
  options: CreateReceiptOptions = {}
): Promise<ActionResult<{ id: string }>> {
  const parsed = createReceiptSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { target, ...data } = parsed.data;
  const { db, userId } = ctx;

  try {
    if (!options.file && !data.reference) throw new ActionError(NEEDS_CONTENT);
    if (target) await assertTarget(db, userId, target);

    const receipt = await withStoredFile(ctx, options, (stored) =>
      inTx(db, async (tx) => {
        const created = await insertReceipt(tx, userId, data, stored, options.id);
        if (target) {
          await tx.receiptLink.create({
            data: {
              id: clientIdOrUndefined(options.linkId),
              receiptId: created.id,
              ...targetKey(target),
            },
          });
        }
        return created;
      })
    );
    return { success: true, data: { id: receipt.id } };
  } catch (error) {
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure(
      "createReceipt",
      error,
      "No se pudo guardar el comprobante"
    );
  }
}

/** Cambia referencia, fecha y nota. El archivo no se sustituye. */
export async function updateReceipt(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const parsed = updateReceiptSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { id, reference, note, issuedAt } = parsed.data;

  try {
    const receipt = await db.receipt.findFirst({ where: { id, userId } });
    if (!receipt) return { success: false, error: NOT_FOUND };
    if (!receipt.fileKey && !reference) {
      return { success: false, error: NEEDS_CONTENT };
    }
    await db.receipt.update({
      where: { id, userId },
      data: {
        reference: reference || null,
        note: note || null,
        issuedAt: issuedAt ?? receipt.issuedAt,
      },
    });
    return { success: true, data: { id } };
  } catch (error) {
    return unexpectedFailure(
      "updateReceipt",
      error,
      "No se pudo guardar el comprobante"
    );
  }
}

/** Vincula un comprobante guardado. Repetirlo no hace nada. */
export async function linkReceipt(
  { db, userId }: ServiceContext,
  input: unknown,
  options: CreateOptions = {}
): Promise<ActionResult<{ id: string }>> {
  const parsed = linkReceiptSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { receiptId, target } = parsed.data;

  try {
    const receipt = await db.receipt.findFirst({
      where: { id: receiptId, userId },
    });
    if (!receipt) return { success: false, error: NOT_FOUND };
    await assertTarget(db, userId, target);

    const link = { receiptId, ...targetKey(target) };
    const existing = await db.receiptLink.findFirst({ where: link });
    if (!existing) {
      await db.receiptLink.create({
        data: { id: clientIdOrUndefined(options.id), ...link },
      });
    }
    return { success: true, data: { id: receiptId } };
  } catch (error) {
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure(
      "linkReceipt",
      error,
      "No se pudo vincular el comprobante"
    );
  }
}

/** Quita un vínculo; el comprobante se conserva. */
export async function unlinkReceipt(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };

  try {
    const link = await db.receiptLink.findFirst({
      where: { id: parsed.data, receipt: { userId } },
    });
    if (!link) return { success: false, error: "Vínculo no encontrado" };
    if (link.invoicePaymentId) {
      return {
        success: false,
        error: "Es la única prueba de ese pago: quita el pago desde la factura",
      };
    }
    await inTx(db, async (tx) => {
      await tx.receiptLink.delete({ where: { id: link.id } });
      await recordTombstone(tx, userId, "receiptLink", link.id);
    });
    return { success: true, data: { id: link.receiptId } };
  } catch (error) {
    return unexpectedFailure(
      "unlinkReceipt",
      error,
      "No se pudo quitar el vínculo"
    );
  }
}

/** Elimina el comprobante, sus vínculos y su archivo. */
export async function deleteReceipt(
  { db, userId }: ServiceContext,
  input: unknown,
  { storage }: Pick<ReceiptFileOptions, "storage"> = {}
): Promise<ActionResult<undefined>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };

  try {
    const receipt = await db.receipt.findFirst({
      where: { id: parsed.data, userId },
    });
    if (!receipt) return { success: false, error: NOT_FOUND };
    if (receipt.fileKey && !storage) {
      return {
        success: false,
        error: "Ahora no se puede eliminar su archivo; inténtalo más tarde",
      };
    }

    await inTx(db, async (tx) => {
      // Escribir la fila la bloquea: un pago que se apoye en ella a la vez
      // espera, y luego ya no la encuentra.
      await tx.receipt.update({
        where: { id: receipt.id, userId },
        data: { updatedAt: new Date() },
      });
      const backed = await tx.receiptLink.count({
        where: { receiptId: receipt.id, invoicePaymentId: { not: null } },
      });
      if (backed > 0) {
        throw new ActionError(
          "Es la única prueba de un pago: quita antes ese pago desde la factura"
        );
      }
      await tx.receipt.delete({ where: { id: receipt.id } }); // vínculos por Cascade
      await recordTombstone(tx, userId, "receipt", receipt.id);
    });
    if (receipt.fileKey && storage) await removeFile(storage, receipt.fileKey);
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure(
      "deleteReceipt",
      error,
      "No se pudo eliminar el comprobante"
    );
  }
}

/** Ids de cliente (solo push móvil). `id` → el InvoicePayment. */
export interface PayWithReceiptOptions
  extends CreateOptions,
    ReceiptFileOptions {
  receiptId?: string;
  linkId?: string;
}

/**
 * Da por pagada (o cobrada) la factura, entera o en parte, SIN mover ninguna
 * cuenta: la prueba es un comprobante, nuevo (`receipt`) o ya guardado
 * (`receiptId`).
 */
export async function payInvoiceWithReceipt(
  ctx: ServiceContext,
  input: unknown,
  options: PayWithReceiptOptions = {}
): Promise<ActionResult<{ id: string; settled: boolean; invoiceId: string }>> {
  const parsed = payInvoiceWithReceiptSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;
  const { db, userId } = ctx;

  try {
    const invoice = await db.invoice.findFirst({
      where: { id: data.invoiceId, userId },
      include: { currency: true },
    });
    if (!invoice) return { success: false, error: "Factura no encontrada" };
    if (!data.receiptId && !options.file && !data.receipt?.reference) {
      return { success: false, error: NEEDS_CONTENT };
    }
    const amountMinor = parseAmountToMinor(data.amount, invoice.currency);
    if (amountMinor <= 0) {
      return { success: false, error: "El monto debe ser mayor que cero" };
    }

    const upload = data.receiptId ? {} : options;
    const result = await withStoredFile(ctx, upload, (stored) =>
      inTx(db, async (tx) => {
        const locked = await lockInvoice(tx, invoice.id);
        if (locked.status !== "OPEN") {
          throw new ActionError("La factura no está pendiente");
        }
        const remaining =
          locked.totalMinor - (await invoicePaidMinor(invoice.id, tx));
        if (amountMinor > remaining) {
          throw new ActionError(
            `El monto supera lo pendiente (${fmtMinor(remaining, invoice.currency)})`
          );
        }

        let receiptId = data.receiptId;
        if (receiptId) {
          // Bloquea la fila (ver deleteReceipt) y comprueba que es suya.
          const { count } = await tx.receipt.updateMany({
            where: { id: receiptId, userId },
            data: { updatedAt: new Date() },
          });
          if (count === 0) throw new ActionError(NOT_FOUND);
        } else {
          const receipt = await insertReceipt(
            tx,
            userId,
            { issuedAt: data.paidAt, ...data.receipt },
            stored,
            options.receiptId
          );
          receiptId = receipt.id;
        }

        const payment = await tx.invoicePayment.create({
          data: {
            id: clientIdOrUndefined(options.id),
            invoiceId: invoice.id,
            transactionId: null,
            amountMinor,
            paidAt: data.paidAt ?? new Date(),
          },
        });
        await tx.receiptLink.create({
          data: {
            id: clientIdOrUndefined(options.linkId),
            receiptId,
            invoicePaymentId: payment.id,
          },
        });
        await syncInvoiceStatus(tx, invoice.id, locked);
        return { id: payment.id, settled: amountMinor === remaining };
      })
    );
    return { success: true, data: { ...result, invoiceId: invoice.id } };
  } catch (error) {
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure(
      "payInvoiceWithReceipt",
      error,
      "No se pudo registrar el pago"
    );
  }
}

/**
 * Quita un pago hecho SOLO con comprobante; la factura se recalcula y el
 * comprobante se conserva. Uno con movimiento se corrige en el movimiento.
 */
export async function removeReceiptPayment(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ invoiceId: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };

  try {
    const payment = await db.invoicePayment.findFirst({
      where: { id: parsed.data, invoice: { userId } },
    });
    if (!payment) return { success: false, error: "Pago no encontrado" };
    if (payment.transactionId) {
      return {
        success: false,
        error: "Este pago tiene un movimiento: elimínalo desde el movimiento",
      };
    }
    const { invoiceId } = payment;
    await inTx(db, async (tx) => {
      const locked = await lockInvoice(tx, invoiceId);
      await tx.invoicePayment.delete({ where: { id: payment.id } }); // vínculo por Cascade
      await syncInvoiceStatus(tx, invoiceId, locked);
      await recordTombstone(tx, userId, "invoicePayment", payment.id);
    });
    return { success: true, data: { invoiceId } };
  } catch (error) {
    return unexpectedFailure(
      "removeReceiptPayment",
      error,
      "No se pudo quitar el pago"
    );
  }
}
