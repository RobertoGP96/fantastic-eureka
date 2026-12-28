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

function setup(rows: Record<string, unknown[]> = {}) {
  const model = (name: string) => ({
    findMany: vi.fn().mockResolvedValue(rows[name] ?? []),
  });
  const db = {
    account: model("account"),
    contact: model("contact"),
    debt: model("debt"),
    paymentPlan: model("paymentPlan"),
    category: model("category"),
    currency: model("currency"),
    transaction: model("transaction"),
    debtPayment: {
      groupBy: vi.fn().mockResolvedValue(rows.debtPayment ?? []),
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
    const { db, search } = setup({ debt: [debt("d1", "OPEN")] });
    await search("jose");
    const { debtPayment, ...models } = db;
    for (const { findMany } of Object.values(models)) {
      expect(findMany).toHaveBeenCalledTimes(1);
      expect(findMany.mock.calls[0][0].where.userId).toBe("u1");
    }
    expect(debtPayment.groupBy.mock.calls[0][0].where.debt).toEqual({
      userId: "u1",
    });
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

  it("corta cada grupo en cinco y avisa de que hay más", async () => {
    const { search } = setup({
      account: Array.from({ length: 6 }, (_, i) =>
        account(`a${i}`, `Caja ${i}`)
      ),
    });
    const result = await search("caja");
    if (!result.success) throw new Error(result.error);
    expect(result.data[0].hits).toHaveLength(5);
    expect(result.data[0].hasMore).toBe(true);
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
