import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { MAX_FILE_BYTES, MAX_USER_BYTES } from "@/lib/receipt-file";
import type { FileStorage } from "@/lib/storage";
import { createFakeDb, type FakeDb } from "@/test/fake-db";
import {
  createReceipt,
  deleteReceipt,
  linkReceipt,
  payInvoiceWithReceipt,
  removeReceiptPayment,
  unlinkReceipt,
  updateReceipt,
} from "./receipt-service";

let fake: FakeDb;
let ctx: { db: FakeDb["db"]; userId: string };
let files: Map<string, string>;
let storage: FileStorage;

const invoiceRow = (id: string, userId = "u1") => ({
  id,
  userId,
  direction: "PAYABLE",
  description: "Luz",
  currencyId: "cup",
  totalMinor: 1000,
  status: "OPEN",
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake = createFakeDb({
    currency: [{ id: "cup", code: "CUP", decimalPlaces: 0, userId: "u1" }],
    invoice: [invoiceRow("f1"), invoiceRow("ajena", "u2")],
    transaction: [{ id: "t1", userId: "u1" }],
    receipt: [
      { id: "r1", userId: "u1", reference: "TR-1", fileKey: null },
      { id: "r2", userId: "u2", reference: "AJENO", fileKey: null },
    ],
  });
  ctx = { db: fake.db, userId: "u1" };
  files = new Map();
  storage = {
    put: async (key, _bytes, type) => void files.set(key, type),
    get: async () => null,
    remove: async (key) => void files.delete(key),
  };
});

const pdf = (size = 8) => {
  const bytes = new Uint8Array(size);
  bytes.set([...("%PDF-")].map((c) => c.charCodeAt(0)));
  return { name: "recibo.pdf", bytes };
};
const mine = () => fake.rows.receipt.filter((r) => r.userId === "u1");
const invoice = () => fake.rows.invoice[0];

describe("createReceipt", () => {
  it("guarda el archivo bajo la carpeta del usuario y lo vincula", async () => {
    const result = await createReceipt(
      ctx,
      { target: { kind: "transaction", id: "t1" } },
      { file: pdf(), storage }
    );
    expect(result.success).toBe(true);
    const saved = mine()[1];
    expect(saved).toMatchObject({
      fileName: "recibo.pdf",
      fileType: "application/pdf",
      fileSize: 8,
      reference: null,
    });
    expect(saved.fileKey).toMatch(/^u1\/[0-9a-f-]{36}\.pdf$/);
    expect([...files.keys()]).toEqual([saved.fileKey]);
    expect(fake.rows.receiptLink).toMatchObject([
      { receiptId: saved.id, transactionId: "t1" },
    ]);
  });

  it("basta con la referencia", async () => {
    expect(await createReceipt(ctx, { reference: " 123 " })).toMatchObject({
      success: true,
    });
    expect(mine()[1]).toMatchObject({ reference: "123" });
  });

  it.each([
    ["sin nada", {}, {}, "Añade un archivo o un número de referencia"],
    [
      "factura ajena",
      { reference: "1", target: { kind: "invoice", id: "ajena" } },
      {},
      "Factura no encontrada",
    ],
    [
      "formato falso",
      {},
      { file: { name: "foto.jpg", bytes: new Uint8Array(20) } },
      "Formato no admitido: usa una foto o un PDF",
    ],
    [
      "demasiado grande",
      {},
      { file: pdf(MAX_FILE_BYTES + 1) },
      "El archivo pesa demasiado (máximo 4 MB)",
    ],
    [
      "sin almacén",
      {},
      { file: pdf(), storage: null },
      "Los archivos no están disponibles ahora; usa el número de referencia",
    ],
  ])("rechaza %s sin guardar nada", async (_name, input, options, error) => {
    expect(await createReceipt(ctx, input, { storage, ...options })).toEqual({
      success: false,
      error,
    });
    expect(mine()).toHaveLength(1);
    expect(files.size).toBe(0);
  });

  it("respeta el espacio por usuario", async () => {
    fake.rows.receipt[0].fileSize = MAX_USER_BYTES;
    expect(
      await createReceipt(ctx, {}, { file: pdf(), storage })
    ).toMatchObject({ success: false, error: expect.stringContaining("espacio") });
  });

  it("si la BD falla retira el archivo ya subido", async () => {
    fake.hooks.beforeWrite = (operation) => {
      if (operation === "receipt.create") {
        expect(files.size).toBe(1);
        throw new Error("BD caída");
      }
    };
    expect(
      await createReceipt(ctx, {}, { file: pdf(), storage })
    ).toMatchObject({ success: false, error: "No se pudo guardar el comprobante" });
    expect(files.size).toBe(0);
  });
});

describe("vincular y editar", () => {
  it("un mismo comprobante respalda varias cosas; repetir no duplica", async () => {
    const link = (kind: string, id: string) =>
      linkReceipt(ctx, { receiptId: "r1", target: { kind, id } });
    await link("invoice", "f1");
    await link("transaction", "t1");
    await link("transaction", "t1");
    expect(fake.rows.receiptLink).toHaveLength(2);

    await unlinkReceipt(ctx, fake.rows.receiptLink[0].id);
    expect(fake.rows.receiptLink).toHaveLength(1);
    expect(fake.rows.syncTombstone).toMatchObject([{ collection: "receiptLink" }]);
  });

  it("no toca los de otro usuario", async () => {
    fake.rows.receiptLink.push({ id: "l2", receiptId: "r2", transactionId: "x" });
    const target = { kind: "invoice", id: "f1" };
    for (const result of [
      await linkReceipt(ctx, { receiptId: "r2", target }),
      await updateReceipt(ctx, { id: "r2", reference: "x" }),
      await deleteReceipt(ctx, "r2", { storage }),
      await unlinkReceipt(ctx, "l2"),
    ]) {
      expect(result.success).toBe(false);
    }
  });

  it("sin archivo no puede quedarse sin referencia", async () => {
    expect(await updateReceipt(ctx, { id: "r1", reference: " " })).toMatchObject({
      success: false,
    });
    fake.rows.receipt[0].fileKey = "u1/a.pdf";
    expect(await updateReceipt(ctx, { id: "r1", reference: "" })).toMatchObject({
      success: true,
    });
  });
});

describe("pagar solo con comprobante", () => {
  const pay = (over = {}, options = {}) =>
    payInvoiceWithReceipt(
      ctx,
      { invoiceId: "f1", amount: "1000", receiptId: "r1", ...over },
      { storage, ...options }
    );

  it("salda la factura sin crear ningún movimiento", async () => {
    expect(await pay()).toMatchObject({ success: true, data: { settled: true } });
    expect(invoice().status).toBe("PAID");
    expect(fake.rows.transaction).toHaveLength(1);
    expect(fake.rows.invoicePayment).toMatchObject([
      { invoiceId: "f1", transactionId: null, amountMinor: 1000 },
    ]);
  });

  it("con un comprobante nuevo lo guarda y admite pagos parciales", async () => {
    const result = await pay(
      { amount: "400", receiptId: undefined, receipt: { reference: "" } },
      { file: pdf() }
    );
    expect(result).toMatchObject({ success: true, data: { settled: false } });
    expect(invoice().status).toBe("OPEN");
    expect(mine()).toHaveLength(2);
    expect(files.size).toBe(1);
  });

  it.each([
    [{ amount: "1001" }, "El monto supera lo pendiente (1 000 CUP)"],
    [{ receiptId: "r2" }, "Comprobante no encontrado"],
    [{ receiptId: undefined }, "Añade un archivo o un número de referencia"],
    [{ invoiceId: "ajena" }, "Factura no encontrada"],
  ])("rechaza %o", async (over, error) => {
    const result = await pay(over);
    expect(result).toMatchObject({ success: false });
    if (!result.success) {
      expect(result.error.replace(/\s/g, " ")).toBe(error);
    }
    expect(fake.rows.invoicePayment).toHaveLength(0);
  });

  it("un pago rechazado no deja el archivo subido", async () => {
    await pay({ amount: "5000", receiptId: undefined }, { file: pdf() });
    expect(files.size).toBe(0);
    expect(mine()).toHaveLength(1);
  });

  it("mientras respalda el pago no se puede borrar ni desvincular", async () => {
    await pay();
    const [link] = fake.rows.receiptLink;
    expect(await unlinkReceipt(ctx, link.id)).toMatchObject({ success: false });
    expect(await deleteReceipt(ctx, "r1", { storage })).toMatchObject({
      success: false,
      error: expect.stringContaining("única prueba"),
    });
    expect(mine()).toHaveLength(1);
  });

  it("quitar el pago reabre la factura y libera el comprobante", async () => {
    await pay();
    const [payment] = fake.rows.invoicePayment;
    expect(await removeReceiptPayment(ctx, payment.id)).toMatchObject({
      success: true,
      data: { invoiceId: "f1" },
    });
    expect(invoice().status).toBe("OPEN");
    expect(await deleteReceipt(ctx, "r1", { storage })).toMatchObject({
      success: true,
    });
    expect(fake.rows.syncTombstone.map((t) => t.collection)).toEqual([
      "invoicePayment",
      "receipt",
    ]);
  });

  it("un pago con movimiento no se quita por aquí", async () => {
    fake.rows.invoicePayment.push({
      id: "p1",
      invoiceId: "f1",
      transactionId: "t1",
      amountMinor: 10,
    });
    expect(await removeReceiptPayment(ctx, "p1")).toMatchObject({
      success: false,
    });
    expect(fake.rows.invoicePayment).toHaveLength(1);
  });
});

describe("deleteReceipt", () => {
  it("borra también su archivo, y sin almacén no lo deja huérfano", async () => {
    await createReceipt(ctx, {}, { file: pdf(), storage });
    const { id } = mine()[1];
    expect(await deleteReceipt(ctx, id)).toMatchObject({ success: false });
    expect(await deleteReceipt(ctx, id, { storage })).toMatchObject({
      success: true,
    });
    expect(files.size).toBe(0);
    expect(mine()).toHaveLength(1);
  });
});
