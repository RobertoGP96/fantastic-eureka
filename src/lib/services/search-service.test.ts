// El servicio del buscador con un Prisma de mentira mínimo: interesa qué
// filtros manda (el userId en TODAS las consultas) y cómo arma los grupos.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Db } from "./context";
import { searchAll, transactionSearchWhere } from "./search-service";

const CUP = { code: "CUP", decimalPlaces: 2 };

const account = (id: string, name: string, extra = {}) => ({
  id,
  name,
  type: "BANK",
  icon: null,
  archived: false,
  currency: { code: "CUP" },
  group: null,
  ...extra,
});
const debt = (id: string, status: string) => ({
  id,
  description: "Préstamo",
  direction: "RECEIVABLE",
  status,
  totalMinor: 100000,
  currency: CUP,
  contact: { name: "José Pérez" },
});

const invoice = (id: string, extra = {}) => ({
  id,
  description: "Reparación del techo",
  number: "F-2026/14",
  direction: "PAYABLE",
  status: "OPEN",
  totalMinor: 475000,
  dueAt: null,
  currency: CUP,
  contact: { name: "José Peña" },
  ...extra,
});
const receipt = (id: string, extra = {}) => ({
  id,
  reference: "TR 123 456 789",
  note: "Pagó mi mamá",
  fileName: "Transfermóvil.pdf",
  fileType: "application/pdf",
  issuedAt: new Date(2026, 11, 16, 12),
  ...extra,
});

function setup(rows: Record<string, unknown[]> = {}) {
  const model = (name: string) => ({
    findMany: vi.fn().mockResolvedValue(rows[name] ?? []),
  });
  const db = {
    account: model("account"),
    contact: model("contact"),
    debt: model("debt"),
    paymentPlan: model("paymentPlan"),
    invoice: model("invoice"),
    receipt: model("receipt"),
    category: model("category"),
    currency: model("currency"),
    transaction: model("transaction"),
    debtPayment: {
      groupBy: vi.fn().mockResolvedValue(rows.debtPayment ?? []),
    },
    invoicePayment: {
      groupBy: vi.fn().mockResolvedValue(rows.invoicePayment ?? []),
    },
  };
  const search = (query: unknown) =>
    searchAll({ db: db as unknown as Db, userId: "u1" }, query);
  return { db, search };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("searchAll", () => {
  it("con menos de dos letras no toca la BD; sin texto es un error", async () => {
    const { db, search } = setup();
    expect(await search(" a ")).toEqual({ success: true, data: [] });
    expect((await search(undefined)).success).toBe(false);
    expect(db.account.findMany).not.toHaveBeenCalled();
  });

  it("acota TODAS las consultas al usuario", async () => {
    const { db, search } = setup({
      debt: [debt("d1", "OPEN")],
      invoice: [invoice("f1")],
    });
    await search("jose");
    const { debtPayment, invoicePayment, ...models } = db;
    for (const { findMany } of Object.values(models)) {
      expect(findMany).toHaveBeenCalledTimes(1);
      expect(findMany.mock.calls[0][0].where.userId).toBe("u1");
    }
    expect(debtPayment.groupBy.mock.calls[0][0].where.debt).toEqual({
      userId: "u1",
    });
    expect(invoicePayment.groupBy.mock.calls[0][0].where.invoice).toEqual({
      userId: "u1",
    });
  });

  it("no devuelve facturas ni comprobantes de otro usuario", async () => {
    const { db, search } = setup();
    // Estos dos sí aplican el filtro, como la BD.
    const owned = (rows: { userId: string }[]) =>
      vi.fn(async ({ where }: { where: { userId?: string } }) =>
        rows.filter(
          (row) => where.userId === undefined || row.userId === where.userId
        )
      );
    db.invoice.findMany = owned([
      { ...invoice("mia"), userId: "u1" },
      { ...invoice("ajena"), userId: "u2" },
    ]);
    db.receipt.findMany = owned([
      { ...receipt("mio", { note: "Techo" }), userId: "u1" },
      { ...receipt("ajeno", { note: "Techo" }), userId: "u2" },
    ]);
    const result = await search("techo");
    if (!result.success) throw new Error(result.error);
    expect(result.data.flatMap((g) => g.hits.map((hit) => hit.href))).toEqual([
      "/facturas/mia",
      "/comprobantes/mio",
    ]);
  });

  it("agrupa, omite los grupos vacíos y enlaza a cada detalle", async () => {
    const { search } = setup({
      account: [
        account("a1", "Banco"),
        account("a2", "Efectivo", { type: "CASH" }),
      ],
      category: [
        { id: "c1", name: "Comisión bancaria", kind: "EXPENSE", active: true },
      ],
    });
    const result = await search("banc");
    if (!result.success) throw new Error(result.error);
    expect(
      result.data.map((g) => [g.label, g.hits.map((hit) => hit.href)])
    ).toEqual([
      ["Cuentas", ["/cuentas/a1"]],
      ["Categorías", ["/movimientos?mes=todos&categoria=c1"]],
    ]);
  });

  it("una deuda abierta enseña lo PENDIENTE y va antes que la saldada", async () => {
    const { search } = setup({
      debt: [debt("vieja", "PAID"), debt("viva", "OPEN")],
      debtPayment: [{ debtId: "viva", _sum: { amountMinor: 25000 } }],
    });
    const result = await search("perez");
    if (!result.success) throw new Error(result.error);
    expect(
      result.data[0].hits.map((hit) => [hit.id, hit.subtitle, hit.amountText])
    ).toEqual([
      ["viva", "Por cobrar · Préstamo", "750 CUP"],
      ["vieja", "Saldada · Préstamo", "1 000 CUP"],
    ]);
  });

  it("encuentra una factura por concepto, número, contacto y total exacto", async () => {
    const { search } = setup({ invoice: [invoice("f1")] });
    for (const query of [
      "reparacion",
      "f-2026/14",
      "f202614",
      "jose pena",
      "4 750",
    ]) {
      const result = await search(query);
      if (!result.success) throw new Error(result.error);
      expect(result.data.map((g) => [g.label, g.hits[0].href])).toEqual([
        ["Facturas", "/facturas/f1"],
      ]);
    }
    expect(await search("475")).toEqual({ success: true, data: [] });
  });

  it("una factura pendiente enseña lo que falta y va antes que la pagada", async () => {
    const { search } = setup({
      invoice: [
        invoice("vieja", { status: "PAID", number: null }),
        invoice("viva", { dueAt: new Date(2020, 0, 1) }),
      ],
      invoicePayment: [
        { invoiceId: "vieja", _sum: { amountMinor: 475000 } },
        { invoiceId: "viva", _sum: { amountMinor: 75000 } },
      ],
    });
    const result = await search("techo");
    if (!result.success) throw new Error(result.error);
    expect(
      result.data[0].hits.map((hit) => [
        hit.id,
        hit.subtitle,
        hit.amountText,
        hit.visual,
      ])
    ).toEqual([
      [
        "viva",
        "Por pagar · N.º F-2026/14 · José Peña",
        "4 000 CUP",
        {
          type: "invoice",
          direction: "PAYABLE",
          status: "OPEN",
          overdue: true,
        },
      ],
      [
        "vieja",
        "Pagada · José Peña",
        "4 750 CUP",
        {
          type: "invoice",
          direction: "PAYABLE",
          status: "PAID",
          overdue: false,
        },
      ],
    ]);
  });

  it("encuentra un comprobante por referencia, nota y nombre de archivo", async () => {
    const { search } = setup({ receipt: [receipt("r1")] });
    for (const query of ["123 456 789", "mama", "transfermovil"]) {
      const result = await search(query);
      if (!result.success) throw new Error(result.error);
      expect(result.data).toEqual([
        {
          key: "receipts",
          label: "Comprobantes",
          hasMore: false,
          hits: [
            {
              id: "r1",
              href: "/comprobantes/r1",
              title: "TR 123 456 789",
              subtitle: "16 dic 2026 · PDF · Pagó mi mamá",
              visual: { type: "receipt", fileType: "application/pdf" },
            },
          ],
        },
      ]);
    }
  });

  it("la clave del archivo ni se consulta ni sale en la respuesta", async () => {
    const { db, search } = setup({
      receipt: [receipt("r1", { fileKey: "u1/secreta" })],
    });
    const result = await search("transfermovil");
    expect(db.receipt.findMany.mock.calls[0][0].select).not.toHaveProperty(
      "fileKey"
    );
    expect(JSON.stringify(result)).toContain("/comprobantes/r1");
    expect(JSON.stringify(result)).not.toContain("secreta");
  });

  it("corta cada grupo en cinco y avisa de que hay más", async () => {
    const six = <T>(make: (id: string) => T) =>
      Array.from({ length: 6 }, (_, i) => make(`x${i}`));
    const { search } = setup({
      account: six((id) => account(id, `Techo ${id}`)),
      invoice: six((id) => invoice(id)),
      receipt: six((id) => receipt(id, { note: "Techo" })),
    });
    const result = await search("techo");
    if (!result.success) throw new Error(result.error);
    expect(
      result.data.map((g) => [g.key, g.hits.length, g.hasMore])
    ).toEqual([
      ["accounts", 5, true],
      ["invoices", 5, true],
      ["receipts", 5, true],
    ]);
  });

  it("un fallo de la BD es un error amigable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, search } = setup();
    db.contact.findMany.mockRejectedValue(new Error("sin conexión"));
    expect(await search("jose")).toMatchObject({
      success: false,
      error: "No se pudo buscar. Inténtalo de nuevo.",
    });
  });
});

describe("transactionSearchWhere", () => {
  const known = {
    accounts: [{ id: "a1", name: "Banco" }],
    categories: [{ id: "c1", name: "Alimentación" }],
    decimalPlaces: [2],
  };
  const clauses = (token: string) => {
    const where = transactionSearchWhere("u1", [token], known);
    return (where.AND as { OR: unknown[] }[])[0].OR;
  };

  it("cada palabra es una condición aparte y el usuario queda fuera del OR", () => {
    const where = transactionSearchWhere("u1", ["pan", "banco"], known);
    expect(where.userId).toBe("u1");
    expect(where.AND).toHaveLength(2);
  });

  it("busca por nota, cuenta (los dos lados), categoría, tipo y monto", () => {
    expect(clauses("camion")).toContainEqual({
      note: { contains: "camión", mode: "insensitive" },
    });
    expect(clauses("banco")).toEqual(
      expect.arrayContaining([
        { accountId: { in: ["a1"] } },
        { counterAccountId: { in: ["a1"] } },
      ])
    );
    expect(clauses("alimentacion")).toContainEqual({
      categoryId: { in: ["c1"] },
    });
    expect(clauses("transf")).toContainEqual({ kind: { in: ["TRANSFER"] } });
    expect(clauses("15,50")).toContainEqual({
      amountMinor: { in: [1550, -1550] },
      currency: { decimalPlaces: 2 },
    });
  });

  it("los comodines de LIKE se buscan literalmente", () => {
    expect(clauses("50%")).toContainEqual({
      note: { contains: "50\\%", mode: "insensitive" },
    });
  });
});
