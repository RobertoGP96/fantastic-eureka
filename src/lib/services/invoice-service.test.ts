import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { createFakeDb, type FakeDb } from "@/test/fake-db";
import { deleteAccount } from "./account-service";
import { deleteCategory } from "./category-service";
import { deleteContact, mergeContacts } from "./contact-service";
import {
  createInvoice,
  deleteInvoice,
  payInvoice,
  setInvoiceCancelled,
  updateInvoice,
} from "./invoice-service";
import { deleteTransaction, updateTransaction } from "./transaction-service";

const currency = (id: string, decimalPlaces: number) => ({
  id,
  code: id.toUpperCase(),
  decimalPlaces,
  active: true,
  userId: "u1",
});
const account = (id: string, currencyId: string, userId = "u1") => ({
  id,
  name: id,
  type: "BANK",
  currencyId,
  archived: false,
  userId,
});

const FIELDS = {
  direction: "PAYABLE",
  description: "Electricidad",
  currencyId: "cup",
  total: "1000",
};

let fake: FakeDb;
let ctx: { db: FakeDb["db"]; userId: string };

beforeEach(() => {
  fake = createFakeDb({
    currency: [currency("cup", 0), currency("usd", 2)],
    account: [
      account("banco", "cup"),
      account("zelle", "usd"),
      account("ajena", "cup", "u2"),
    ],
    category: [
      { id: "luz", kind: "EXPENSE", userId: "u1" },
      { id: "ventas", kind: "INCOME", userId: "u1" },
    ],
    contact: [
      { id: "c1", name: "Ana", phone: null, note: null, userId: "u1" },
      { id: "c2", name: "Eva", phone: null, note: null, userId: "u1" },
    ],
  });
  ctx = { db: fake.db, userId: "u1" };
});

async function create(over: Record<string, unknown> = {}): Promise<string> {
  const result = await createInvoice(ctx, { ...FIELDS, ...over });
  if (!result.success) throw new Error(result.error);
  return result.data.id;
}
const pay = (invoiceId: string, amount: string, over = {}) =>
  payInvoice(ctx, { invoiceId, accountId: "banco", amount, ...over });
const invoice = () => fake.rows.invoice[0];

describe("createInvoice", () => {
  it("nace pendiente y no crea ningún movimiento", async () => {
    await create({ number: " F-7 ", categoryId: "luz", contactName: "ana" });
    expect(invoice()).toMatchObject({
      status: "OPEN",
      totalMinor: 1000,
      number: "F-7",
      // Reutiliza el contacto existente, como las deudas.
      contactId: "c1",
      dueAt: null,
    });
    expect(fake.rows.transaction).toHaveLength(0);
  });

  it.each([
    [{ categoryId: "ventas" }, "Categoría no válida"],
    [{ accountId: "ajena" }, "Cuenta no válida"],
    [{ contactId: "nadie" }, "Contacto no válido"],
    [{ currencyId: "eur" }, "Moneda no válida"],
    [{ total: "0" }, "El total debe ser mayor que cero"],
    [{ description: "  " }, "Indica el concepto"],
  ])("rechaza %o", async (over, error) => {
    expect(await createInvoice(ctx, { ...FIELDS, ...over })).toEqual({
      success: false,
      error,
    });
    expect(fake.rows.invoice).toHaveLength(0);
  });
});

describe("desglose en gastos", () => {
  const EVENT = {
    description: "Cumpleaños",
    total: undefined,
    items: [
      { description: "Bebidas", amount: "300" },
      { description: " Transporte ", amount: "200" },
    ],
  };
  const items = () =>
    fake.rows.invoiceItem.map(({ position, description, amountMinor }) => [
      position,
      description,
      amountMinor,
    ]);
  const update = (id: string, over: Record<string, unknown>) =>
    updateInvoice(ctx, { id, ...FIELDS, description: "Cumpleaños", ...over });

  it("el total es la suma, y pagarla crea UN movimiento con ese total", async () => {
    // El total que mande el cliente no cuenta: manda la suma.
    const id = await create({ ...EVENT, total: "9" });
    expect(invoice().totalMinor).toBe(500);
    expect(items()).toEqual([
      [0, "Bebidas", 300],
      [1, "Transporte", 200],
    ]);
    expect(fake.rows.transaction).toHaveLength(0);

    await pay(id, "500");
    expect(fake.rows.transaction).toMatchObject([
      { kind: "EXPENSE", amountMinor: 500, note: "Factura · Cumpleaños" },
    ]);
    expect(invoice().status).toBe("PAID");
  });

  it.each([
    [[{ description: "Hielo", amount: "0" }], "El monto de «Hielo» debe ser mayor que cero"],
    [[{ description: " ", amount: "5" }], "Describe cada gasto de la factura"],
    [
      [
        { description: "a", amount: "2000000000" },
        { description: "b", amount: "2000000000" },
      ],
      "Monto demasiado grande",
    ],
    [[], "El monto es obligatorio"],
  ])("rechaza %o", async (rows, error) => {
    expect(
      await createInvoice(ctx, { ...FIELDS, total: undefined, items: rows })
    ).toEqual({ success: false, error });
    expect(fake.rows.invoice).toHaveLength(0);
    expect(fake.rows.invoiceItem).toHaveLength(0);
  });

  it("añadir un gasto a una pagada la reabre por la diferencia", async () => {
    const id = await create(EVENT);
    await pay(id, "500");
    await update(id, {
      items: [...EVENT.items, { description: "Hielo", amount: "50" }],
    });
    expect(invoice()).toMatchObject({ totalMinor: 550, status: "OPEN" });
    expect(items()).toHaveLength(3);
  });

  it("no baja de lo pagado, y el rechazo conserva los gastos", async () => {
    const id = await create(EVENT);
    await pay(id, "400");
    const result = await update(id, { items: [EVENT.items[0]] });
    expect(result.success).toBe(false);
    expect(items()).toHaveLength(2);
  });

  it("sin `items` se conserva el desglose y el total no lo contradice", async () => {
    const id = await create(EVENT);
    expect(await update(id, { total: "700" })).toEqual({
      success: false,
      error:
        "El total sale de los gastos de la factura: cambia los gastos para cambiarlo",
    });
    expect((await update(id, { total: "500", note: "Sala" })).success).toBe(true);
    expect(invoice().note).toBe("Sala");
    expect(items()).toHaveLength(2);
  });

  it("[] lo quita, y eliminar la factura borra sus gastos", async () => {
    const id = await create(EVENT);
    await update(id, { total: "700", items: [] });
    expect(items()).toEqual([]);
    expect(invoice().totalMinor).toBe(700);

    await update(id, { total: undefined, items: EVENT.items });
    await deleteInvoice(ctx, id);
    expect(items()).toEqual([]);
  });
});

describe("payInvoice", () => {
  it("un pago parcial crea el gasto y deja la factura pendiente; el resto la salda", async () => {
    const id = await create({ categoryId: "luz" });

    const first = await pay(id, "400");
    expect(first).toMatchObject({ success: true, data: { settled: false } });
    expect(fake.rows.transaction).toMatchObject([
      {
        kind: "EXPENSE",
        accountId: "banco",
        amountMinor: 400,
        categoryId: "luz",
        note: "Factura · Electricidad",
      },
    ]);
    expect(invoice().status).toBe("OPEN");

    const second = await pay(id, "600");
    expect(second).toMatchObject({ success: true, data: { settled: true } });
    expect(invoice().status).toBe("PAID");
  });

  it("cobrar una factura es un ingreso", async () => {
    await pay(await create({ direction: "RECEIVABLE" }), "1000");
    expect(fake.rows.transaction).toMatchObject([{ kind: "INCOME" }]);
  });

  it("no deja pagar más de lo pendiente ni una ya pagada", async () => {
    const id = await create();
    await pay(id, "900");
    expect(await pay(id, "200")).toEqual({
      success: false,
      error: "El monto supera lo pendiente (100 CUP)",
    });
    await pay(id, "100");
    expect(await pay(id, "1")).toEqual({
      success: false,
      error: "La factura no está pendiente",
    });
    expect(fake.rows.transaction).toHaveLength(2);
  });

  it("desde una cuenta en otra moneda convierte, y el pago cuenta en la de la factura", async () => {
    const id = await create({ currencyId: "usd", total: "10" });
    const result = await pay(id, "10", {
      rate: "400",
      rateDirection: "AMOUNT_TO_ACCOUNT",
    });
    expect(result.success).toBe(true);
    expect(fake.rows.transaction).toMatchObject([
      { amountMinor: 4000, currencyId: "cup", counterAmountMinor: 1000 },
    ]);
    expect(fake.rows.invoicePayment).toMatchObject([{ amountMinor: 1000 }]);
    expect(invoice().status).toBe("PAID");
  });

  it("si el movimiento se rechaza no queda pago ni factura tocada", async () => {
    const id = await create({ currencyId: "usd", total: "10" });
    const before = { ...invoice() };
    expect(await pay(id, "10")).toMatchObject({
      success: false,
      error: "Indica la tasa USD/CUP",
    });
    expect(await pay(id, "10", { accountId: "ajena" })).toMatchObject({
      success: false,
      error: "Cuenta no válida",
    });
    expect(fake.rows.invoicePayment).toHaveLength(0);
    expect(fake.rows.transaction).toHaveLength(0);
    expect(invoice()).toEqual(before);
  });

  it("respeta los ids del móvil y la fecha indicada", async () => {
    const id = await create();
    const occurredAt = new Date(2026, 10, 3, 9);
    await payInvoice(
      { db: fake.tx, userId: "u1" },
      { invoiceId: id, accountId: "banco", amount: "5", occurredAt },
      { id: "movil-pago-1", transactionId: "movil-mov-01" }
    );
    expect(fake.rows.invoicePayment).toMatchObject([
      { id: "movil-pago-1", transactionId: "movil-mov-01", paidAt: occurredAt },
    ]);
    expect(fake.rows.transaction).toMatchObject([
      { id: "movil-mov-01", occurredAt },
    ]);
  });

  it("la factura de otro usuario no existe", async () => {
    const id = await create();
    const result = await payInvoice(
      { db: fake.db, userId: "u2" },
      { invoiceId: id, accountId: "ajena", amount: "5" }
    );
    expect(result).toEqual({ success: false, error: "Factura no encontrada" });
  });
});

describe("updateInvoice", () => {
  it("con pagos: ni moneda, ni dirección, ni total por debajo de lo pagado", async () => {
    const id = await create();
    await pay(id, "400");
    for (const over of [{ currencyId: "usd" }, { direction: "RECEIVABLE" }]) {
      expect(await updateInvoice(ctx, { id, ...FIELDS, ...over })).toMatchObject({
        success: false,
        error: expect.stringContaining("Con pagos registrados"),
      });
    }
    expect(await updateInvoice(ctx, { id, ...FIELDS, total: "399" })).toEqual({
      success: false,
      error: "El total no puede ser menor que lo ya registrado (400 CUP)",
    });
  });

  it("igualar el total a lo pagado la salda, y subirlo la reabre", async () => {
    const id = await create();
    await pay(id, "400");
    await updateInvoice(ctx, { id, ...FIELDS, total: "400" });
    expect(invoice().status).toBe("PAID");
    await updateInvoice(ctx, { id, ...FIELDS, total: "500" });
    expect(invoice().status).toBe("OPEN");
  });

  it("quita los opcionales que ya no llegan", async () => {
    const id = await create({
      contactId: "c1",
      categoryId: "luz",
      dueAt: "2026-12-31T17:00:00.000Z",
      note: "x",
    });
    await updateInvoice(ctx, { id, ...FIELDS });
    expect(invoice()).toMatchObject({
      contactId: null,
      categoryId: null,
      dueAt: null,
      note: null,
    });
  });
});

describe("anular y eliminar", () => {
  it("anulada no se paga ni se edita; al reactivarla vuelve a estar pendiente", async () => {
    const id = await create();
    await pay(id, "400");
    await setInvoiceCancelled(ctx, { invoiceId: id, cancelled: true });
    expect(invoice().status).toBe("CANCELLED");
    expect((await pay(id, "1")).success).toBe(false);
    expect((await updateInvoice(ctx, { id, ...FIELDS })).success).toBe(false);

    await setInvoiceCancelled(ctx, { invoiceId: id, cancelled: false });
    expect(invoice().status).toBe("OPEN");
    expect(fake.rows.invoicePayment).toHaveLength(1);
  });

  it("una pagada no se anula", async () => {
    const id = await create();
    await pay(id, "1000");
    expect(
      await setInvoiceCancelled(ctx, { invoiceId: id, cancelled: true })
    ).toEqual({
      success: false,
      error: "Una factura ya pagada no se puede anular",
    });
  });

  it("eliminar conserva los movimientos y deja lápida", async () => {
    const id = await create();
    await pay(id, "400");
    expect((await deleteInvoice(ctx, id)).success).toBe(true);
    expect(fake.rows.invoice).toHaveLength(0);
    expect(fake.rows.invoicePayment).toHaveLength(0);
    expect(fake.rows.transaction).toHaveLength(1);
    expect(fake.rows.syncTombstone).toMatchObject([
      { collection: "invoice", rowId: id },
    ]);
  });
});

describe("cambios en el movimiento o la cuenta que pagó", () => {
  const edit = (over: Record<string, unknown>) =>
    updateTransaction(ctx, {
      id: fake.rows.transaction[0].id,
      occurredAt: new Date(2026, 11, 1),
      ...over,
    });

  it("editar el monto ajusta el pago y reabre o salda la factura", async () => {
    const id = await create();
    await pay(id, "1000");

    const result = await edit({ amount: "700" });
    expect(result).toMatchObject({
      success: true,
      data: { touched: { invoiceIds: [id] } },
    });
    expect(fake.rows.invoicePayment).toMatchObject([
      { amountMinor: 700, paidAt: new Date(2026, 11, 1) },
    ]);
    expect(invoice().status).toBe("OPEN");

    await edit({ amount: "1000" });
    expect(invoice().status).toBe("PAID");
    expect(await edit({ amount: "1001" })).toEqual({
      success: false,
      error: "El monto supera lo pendiente de la factura (1 000 CUP)",
    });
    expect(fake.rows.transaction[0].amountMinor).toBe(1000);
  });

  it("en otra moneda manda el monto original, no lo que salió de la cuenta", async () => {
    await pay(await create({ currencyId: "usd", total: "10" }), "10", {
      rate: "400",
      rateDirection: "AMOUNT_TO_ACCOUNT",
    });
    // Salió más CUP por la tasa: la factura sigue pagada con 10 USD.
    expect((await edit({ amount: "4500", counterAmount: "10" })).success).toBe(true);
    expect(invoice().status).toBe("PAID");
    await edit({ amount: "4500", counterAmount: "8" });
    expect(fake.rows.invoicePayment[0].amountMinor).toBe(800);
    expect(invoice().status).toBe("OPEN");
  });

  it("eliminar el movimiento borra el pago y reabre la factura", async () => {
    const id = await create();
    await pay(id, "1000");
    const result = await deleteTransaction(ctx, fake.rows.transaction[0].id);
    expect(result).toMatchObject({
      success: true,
      data: { touched: { invoiceIds: [id] } },
    });
    expect(fake.rows.invoicePayment).toHaveLength(0);
    expect(invoice().status).toBe("OPEN");
  });

  it("eliminar la cuenta reabre lo que se pagó con ella y no toca otras facturas", async () => {
    await pay(await create(), "1000");
    const other = await create({ currencyId: "usd", total: "5" });
    await pay(other, "5", { accountId: "zelle" });

    expect((await deleteAccount(ctx, "banco")).success).toBe(true);
    expect(fake.rows.invoice.map((row) => row.status)).toEqual(["OPEN", "PAID"]);
    expect(fake.rows.invoicePayment).toHaveLength(1);
  });
});

describe("contactos y categorías", () => {
  it("al eliminar el contacto la factura queda sin él, con updatedAt nuevo", async () => {
    await create({ contactId: "c1" });
    const before = invoice().updatedAt as Date;
    expect((await deleteContact(ctx, "c1")).success).toBe(true);
    expect(invoice().contactId).toBeNull();
    expect((invoice().updatedAt as Date).getTime()).toBeGreaterThan(
      before.getTime()
    );
  });

  it("al fusionar contactos la factura pasa al que queda", async () => {
    await create({ contactId: "c1" });
    await mergeContacts(ctx, { sourceId: "c1", targetId: "c2" });
    expect(invoice().contactId).toBe("c2");
  });

  it("una categoría con facturas no se elimina", async () => {
    await create({ categoryId: "luz" });
    expect(await deleteCategory(ctx, "luz")).toEqual({
      success: false,
      error: "Tiene facturas asociadas; ocúltala en su lugar",
    });
  });
});
