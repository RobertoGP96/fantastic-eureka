// Servicio de facturas (por pagar y por cobrar).
//
// Una factura NO es dinero movido: crearla, editarla, anularla o eliminarla no
// cambia ningún saldo. Solo lo hacen sus pagos, que crean un movimiento normal
// (gasto o ingreso) con `registerIncomeExpense` DENTRO de la misma
// transacción: así heredan la conversión entre monedas y el desglose de
// denominaciones sin repetir sus reglas.
//
// Reglas:
//   · El pago se apunta en la moneda de la FACTURA, aunque la cuenta use otra.
//   · El pendiente se relee con la factura bloqueada (anti doble envío).
//   · Con desglose (`items`), el total es la suma de sus gastos. Los gastos no
//     son movimientos: el pago crea UNO solo, por lo que se pague.
//   · Con pagos registrados no cambian ni la dirección ni la moneda, y el
//     total no puede bajar de lo ya pagado.
//   · Anular conserva los pagos ya hechos; una anulada no se paga ni se edita
//     hasta reactivarla.

import { fmtMinor } from "@/lib/format";
import {
  invoicePaidMinor,
  lockInvoice,
  syncInvoiceStatus,
} from "@/lib/invoices";
import { invoiceKind, invoiceStatusFor } from "@/lib/invoices-core";
import { parseAmountToMinor, PRISMA_INT_MAX, sumMinor } from "@/lib/money";
import {
  ActionError,
  createInvoiceSchema,
  idSchema,
  payInvoiceSchema,
  setInvoiceCancelledSchema,
  updateInvoiceSchema,
  type ActionResult,
} from "@/lib/schemas";
import { recordTombstone } from "@/lib/sync/tombstones";
import type { z } from "zod";
import { contactIdForName } from "./contact-service";
import {
  clientIdOrUndefined,
  inTx,
  type CreateOptions,
  type Db,
  type ServiceContext,
  unexpectedFailure,
} from "./context";
import { registerIncomeExpense } from "./transaction-service";

const NOT_FOUND = "Factura no encontrada";

type InvoiceFields = z.infer<typeof createInvoiceSchema>;

/** Referencias que ya tenía la factura: siguen valiendo aunque se ocultaran. */
interface CurrentRefs {
  currencyId?: string;
  accountId?: string | null;
}

/** Un gasto del desglose, listo para guardar. */
interface ItemRow {
  description: string;
  amountMinor: number;
}

/** Montos del desglose en unidades menores, o el motivo del rechazo. */
function parseItems(
  items: NonNullable<InvoiceFields["items"]>,
  currency: { decimalPlaces: number }
): { ok: true; rows: ItemRow[] } | { ok: false; error: string } {
  const rows: ItemRow[] = [];
  for (const { description, amount } of items) {
    const amountMinor = parseAmountToMinor(amount, currency);
    if (amountMinor <= 0) {
      return {
        ok: false,
        error: `El monto de «${description}» debe ser mayor que cero`,
      };
    }
    rows.push({ description, amountMinor });
  }
  return { ok: true, rows };
}

const createItems = (tx: Db, invoiceId: string, rows: ItemRow[]) =>
  tx.invoiceItem.createMany({
    data: rows.map((row, position) => ({ ...row, invoiceId, position })),
  });

/** Valida moneda, contacto, categoría y cuenta; todas del usuario. */
async function checkInvoiceFields(
  db: Db,
  userId: string,
  data: InvoiceFields,
  current: CurrentRefs = {}
): Promise<
  | {
      ok: true;
      totalMinor: number;
      items: ItemRow[];
      currency: { code: string; decimalPlaces: number };
    }
  | { ok: false; error: string }
> {
  const currency = await db.currency.findFirst({
    where: { id: data.currencyId, userId },
  });
  if (!currency || (!currency.active && currency.id !== current.currencyId)) {
    return { ok: false, error: "Moneda no válida" };
  }

  if (data.contactId) {
    const contact = await db.contact.findFirst({
      where: { id: data.contactId, userId },
    });
    if (!contact) return { ok: false, error: "Contacto no válido" };
  }

  if (data.categoryId) {
    const category = await db.category.findFirst({
      where: { id: data.categoryId, userId },
    });
    if (!category || category.kind !== invoiceKind(data.direction)) {
      return { ok: false, error: "Categoría no válida" };
    }
  }

  if (data.accountId) {
    const account = await db.account.findFirst({
      where: { id: data.accountId, userId },
    });
    if (!account || (account.archived && account.id !== current.accountId)) {
      return { ok: false, error: "Cuenta no válida" };
    }
  }

  const items = parseItems(data.items ?? [], currency);
  if (!items.ok) return items;
  if (items.rows.length === 0 && data.total === undefined) {
    return { ok: false, error: "El monto es obligatorio" };
  }
  const totalMinor =
    items.rows.length > 0
      ? sumMinor(items.rows.map((row) => row.amountMinor))
      : parseAmountToMinor(data.total ?? "0", currency);
  if (totalMinor <= 0) {
    return { ok: false, error: "El total debe ser mayor que cero" };
  }
  if (totalMinor > PRISMA_INT_MAX) {
    return { ok: false, error: "Monto demasiado grande" };
  }
  return { ok: true, totalMinor, items: items.rows, currency };
}

/**
 * Ids de cliente de createInvoice (solo push móvil): `id` → la Invoice;
 * `contactId` → el Contact NUEVO, si llega por `contactName`.
 */
export interface CreateInvoiceOptions extends CreateOptions {
  contactId?: string;
}

export async function createInvoice(
  { db, userId }: ServiceContext,
  input: unknown,
  options: CreateInvoiceOptions = {}
): Promise<ActionResult<{ id: string }>> {
  const parsed = createInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }
  const data = parsed.data;

  try {
    const check = await checkInvoiceFields(db, userId, data);
    if (!check.ok) return { success: false, error: check.error };

    const invoice = await inTx(db, async (tx) => {
      const contactId =
        data.contactId ??
        (data.contactName
          ? await contactIdForName(
              tx,
              userId,
              data.contactName,
              options.contactId
            )
          : null);
      const created = await tx.invoice.create({
        data: {
          id: clientIdOrUndefined(options.id),
          userId,
          direction: data.direction,
          description: data.description,
          number: data.number || null,
          contactId,
          categoryId: data.categoryId ?? null,
          currencyId: data.currencyId,
          totalMinor: check.totalMinor,
          issuedAt: data.issuedAt ?? new Date(),
          dueAt: data.dueAt ?? null,
          accountId: data.accountId ?? null,
          note: data.note || null,
          status: "OPEN",
        },
      });
      if (check.items.length > 0) {
        await createItems(tx, created.id, check.items);
      }
      return created;
    });
    return { success: true, data: { id: invoice.id } };
  } catch (error) {
    return unexpectedFailure("createInvoice", error, "No se pudo crear la factura");
  }
}

/**
 * Reemplaza los datos de la factura (el formulario manda todos los campos). El
 * desglose también se reemplaza entero, salvo que `items` no venga: entonces
 * se conserva, y el total no puede contradecirlo.
 */
export async function updateInvoice(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const parsed = updateInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }
  const data = parsed.data;

  try {
    const invoice = await db.invoice.findFirst({
      where: { id: data.id, userId },
    });
    if (!invoice) return { success: false, error: NOT_FOUND };

    const check = await checkInvoiceFields(db, userId, data, invoice);
    if (!check.ok) return { success: false, error: check.error };

    await inTx(db, async (tx) => {
      const locked = await lockInvoice(tx, invoice.id);
      if (locked.status === "CANCELLED") {
        throw new ActionError("La factura está anulada; reactívala para editarla");
      }
      const paid = await invoicePaidMinor(invoice.id, tx);
      if (paid > 0) {
        // Sus movimientos ya son gastos (o ingresos) y su pago está apuntado
        // en esa moneda: cambiarlas dejaría los pagos sin sentido.
        if (
          data.direction !== invoice.direction ||
          data.currencyId !== invoice.currencyId
        ) {
          throw new ActionError(
            "Con pagos registrados no se puede cambiar la moneda ni si es por pagar o por cobrar"
          );
        }
        if (check.totalMinor < paid) {
          throw new ActionError(
            `El total no puede ser menor que lo ya registrado (${fmtMinor(paid, check.currency)})`
          );
        }
      }

      if (data.items === undefined) {
        // Cliente que no conoce el desglose: no lo borra sin querer.
        const current = await tx.invoiceItem.findMany({
          where: { invoiceId: invoice.id },
          select: { amountMinor: true },
        });
        if (
          current.length > 0 &&
          sumMinor(current.map((item) => item.amountMinor)) !== check.totalMinor
        ) {
          throw new ActionError(
            "El total sale de los gastos de la factura: cambia los gastos para cambiarlo"
          );
        }
      } else {
        await tx.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });
        if (check.items.length > 0) {
          await createItems(tx, invoice.id, check.items);
        }
      }

      const contactId =
        data.contactId ??
        (data.contactName
          ? await contactIdForName(tx, userId, data.contactName)
          : null);
      await tx.invoice.update({
        where: { id: invoice.id, userId },
        data: {
          direction: data.direction,
          description: data.description,
          number: data.number || null,
          contactId,
          categoryId: data.categoryId ?? null,
          currencyId: data.currencyId,
          totalMinor: check.totalMinor,
          issuedAt: data.issuedAt ?? invoice.issuedAt,
          dueAt: data.dueAt ?? null,
          accountId: data.accountId ?? null,
          note: data.note || null,
          status: invoiceStatusFor(check.totalMinor, paid),
        },
      });
    });
    return { success: true, data: { id: invoice.id } };
  } catch (error) {
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure("updateInvoice", error, "No se pudo guardar la factura");
  }
}

/**
 * Ids de cliente de payInvoice (solo push móvil): `id` → el InvoicePayment;
 * `transactionId` → el movimiento que lo respalda.
 */
export interface PayInvoiceOptions extends CreateOptions {
  transactionId?: string;
}

/**
 * Paga (o cobra) la factura, entera o en parte, con el saldo de una cuenta.
 * `settled` = quedó pagada del todo. No se comprueba el saldo de la cuenta:
 * la app tampoco lo hace con los gastos; el formulario avisa.
 */
export async function payInvoice(
  { db, userId }: ServiceContext,
  input: unknown,
  options: PayInvoiceOptions = {}
): Promise<
  ActionResult<{
    id: string;
    settled: boolean;
    invoiceId: string;
    accountId: string;
  }>
> {
  const parsed = payInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }
  const data = parsed.data;
  // Fallo del movimiento: se guarda para devolverlo tal cual tras deshacer la
  // transacción (con su `retryable`, que decide si el push móvil reintenta).
  let movementFailure: { success: false; error: string } | null = null;

  try {
    const invoice = await db.invoice.findFirst({
      where: { id: data.invoiceId, userId },
      include: { currency: true },
    });
    if (!invoice) return { success: false, error: NOT_FOUND };

    const amountMinor = parseAmountToMinor(data.amount, invoice.currency);
    if (amountMinor <= 0) {
      return { success: false, error: "El monto debe ser mayor que cero" };
    }

    const { id, settled } = await inTx(db, async (tx) => {
      const locked = await lockInvoice(tx, invoice.id);
      if (locked.status !== "OPEN") {
        throw new ActionError("La factura no está pendiente");
      }
      const paid = await invoicePaidMinor(invoice.id, tx);
      const remaining = locked.totalMinor - paid;
      if (amountMinor > remaining) {
        throw new ActionError(
          `El monto supera lo pendiente (${fmtMinor(remaining, invoice.currency)})`
        );
      }

      const movement = await registerIncomeExpense(
        { db: tx, userId },
        {
          kind: invoiceKind(invoice.direction),
          accountId: data.accountId,
          amount: data.amount,
          amountCurrencyId: invoice.currencyId,
          rate: data.rate,
          rateDirection: data.rateDirection,
          categoryId: invoice.categoryId ?? undefined,
          note: data.note || `Factura · ${invoice.description}`,
          occurredAt: data.occurredAt,
          denominationLines: data.denominationLines,
        },
        { id: options.transactionId }
      );
      if (!movement.success) {
        movementFailure = movement;
        throw new ActionError(movement.error);
      }

      const payment = await tx.invoicePayment.create({
        data: {
          id: clientIdOrUndefined(options.id),
          invoiceId: invoice.id,
          transactionId: movement.data.id,
          amountMinor,
          paidAt: data.occurredAt ?? new Date(),
        },
      });
      await syncInvoiceStatus(tx, invoice.id, locked);
      return { id: payment.id, settled: amountMinor === remaining };
    });

    return {
      success: true,
      data: { id, settled, invoiceId: invoice.id, accountId: data.accountId },
    };
  } catch (error) {
    if (movementFailure) return movementFailure;
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure("payInvoice", error, "No se pudo registrar el pago");
  }
}

/** Anula o reactiva una factura. Una pagada del todo no se anula. */
export async function setInvoiceCancelled(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const parsed = setInvoiceCancelledSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };
  const { invoiceId, cancelled } = parsed.data;

  try {
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, userId },
    });
    if (!invoice) return { success: false, error: NOT_FOUND };

    await inTx(db, async (tx) => {
      const locked = await lockInvoice(tx, invoice.id);
      if (cancelled) {
        if (locked.status === "PAID") {
          throw new ActionError("Una factura ya pagada no se puede anular");
        }
        await tx.invoice.update({
          where: { id: invoice.id, userId },
          data: { status: "CANCELLED" },
        });
      } else if (locked.status === "CANCELLED") {
        await syncInvoiceStatus(tx, invoice.id, { ...locked, status: "OPEN" });
      }
    });
    return { success: true, data: { id: invoice.id } };
  } catch (error) {
    if (error instanceof ActionError) {
      return { success: false, error: error.message };
    }
    return unexpectedFailure(
      "setInvoiceCancelled",
      error,
      "No se pudo actualizar la factura"
    );
  }
}

/**
 * Elimina la factura y el registro de sus pagos. Los movimientos de las
 * cuentas se CONSERVAN (igual que en deleteDebt): el dinero se movió de verdad.
 */
export async function deleteInvoice(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ invoiceId: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };

  try {
    const invoice = await db.invoice.findFirst({
      where: { id: parsed.data, userId },
    });
    if (!invoice) return { success: false, error: NOT_FOUND };

    await inTx(db, async (tx) => {
      await tx.invoicePayment.deleteMany({ where: { invoiceId: invoice.id } });
      await tx.invoice.delete({ where: { id: invoice.id } });
      await recordTombstone(tx, userId, "invoice", invoice.id);
    });
    return { success: true, data: { invoiceId: invoice.id } };
  } catch (error) {
    return unexpectedFailure("deleteInvoice", error, "No se pudo eliminar la factura");
  }
}
