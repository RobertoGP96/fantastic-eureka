import { describe, expect, it, vi } from "vitest";

// tx-rows es de servidor (lo usan las páginas): aquí solo interesa el mapeo.
vi.mock("server-only", () => ({}));

import { toTxRow, txTitle } from "./tx-rows";

const CUP = { code: "CUP", decimalPlaces: 0 };
const USD = { code: "USD", decimalPlaces: 2 };

type Tx = Parameters<typeof toTxRow>[0];

function tx(overrides: Partial<Tx> = {}): Tx {
  return {
    id: "t1",
    kind: "EXPENSE",
    amountMinor: 1250,
    counterAmountMinor: null,
    note: null,
    occurredAt: new Date(2026, 11, 14, 18, 30),
    accountId: "caja",
    account: { name: "Caja principal" },
    counterAccount: null,
    currency: CUP,
    counterCurrency: null,
    category: { name: "Alimentación" },
    ...overrides,
  };
}

describe("txTitle", () => {
  it("ingresos y gastos: la categoría, o el tipo si no tienen", () => {
    expect(txTitle(tx())).toBe("Alimentación");
    expect(txTitle(tx({ category: null }))).toBe("Gasto");
    expect(txTitle(tx({ kind: "INCOME", category: null }))).toBe("Ingreso");
  });

  it("transferencias: «Hacia» el destino o «Desde» el origen según quién mira", () => {
    const transfer = tx({
      kind: "TRANSFER",
      category: null,
      counterAccount: { name: "Banco" },
    });
    // Vista global y vista desde la cuenta de origen.
    expect(txTitle(transfer)).toBe("Hacia Banco");
    expect(txTitle(transfer, "caja")).toBe("Hacia Banco");
    // Vista desde la cuenta que recibe.
    expect(txTitle(transfer, "banco")).toBe("Desde Caja principal");
  });

  it("una transferencia sin cuenta de destino no revienta", () => {
    expect(txTitle(tx({ kind: "TRANSFER", category: null }))).toBe(
      "Hacia otra cuenta"
    );
  });

  it("ajustes: la nota («Saldo inicial») o el tipo", () => {
    const adjustment = tx({ kind: "ADJUSTMENT", category: null });
    expect(txTitle({ ...adjustment, note: "Saldo inicial" })).toBe(
      "Saldo inicial"
    );
    expect(txTitle(adjustment)).toBe("Ajuste");
  });
});

describe("toTxRow", () => {
  it("usa el mismo título que txTitle", () => {
    const transfer = tx({
      kind: "TRANSFER",
      category: null,
      counterAccount: { name: "Banco" },
      counterAmountMinor: 1250,
    });
    expect(toTxRow(transfer).title).toBe(txTitle(transfer));
    expect(toTxRow(transfer, "banco").title).toBe(txTitle(transfer, "banco"));
  });

  it("signo: el gasto resta, el ingreso suma y el ajuste trae el suyo", () => {
    expect(toTxRow(tx()).amountMinor).toBe(-1250);
    expect(toTxRow(tx({ kind: "INCOME" })).amountMinor).toBe(1250);
    expect(
      toTxRow(tx({ kind: "ADJUSTMENT", amountMinor: -300 })).amountMinor
    ).toBe(-300);
  });

  it("transferencia recibida: entra en positivo y en la moneda de esa cuenta", () => {
    const transfer = tx({
      kind: "TRANSFER",
      category: null,
      amountMinor: 40_000,
      counterAmountMinor: 10_000,
      counterAccount: { name: "Ahorros USD" },
      counterCurrency: USD,
    });
    const outgoing = toTxRow(transfer, "caja", CUP);
    expect(outgoing.amountMinor).toBe(-40_000);
    expect(outgoing.currency).toBe(CUP);

    const incoming = toTxRow(transfer, "ahorros", USD);
    expect(incoming.amountMinor).toBe(10_000);
    expect(incoming.currency).toBe(USD);
  });

  it("vista global: el subtítulo abre con la cuenta; desde una cuenta, no", () => {
    expect(toTxRow(tx()).subtitle).toBe("Caja principal");
    expect(toTxRow(tx(), "caja", CUP).subtitle).toBe("");
  });

  it("multi-moneda: el monto original va en el subtítulo", () => {
    const row = toTxRow(
      tx({ counterAmountMinor: 500, counterCurrency: USD, note: "Mercado" })
    );
    expect(row.subtitle).toBe("Caja principal · 5 USD · Mercado");
  });

  it("no repite en el subtítulo la nota que ya hace de título", () => {
    const row = toTxRow(
      tx({ kind: "ADJUSTMENT", category: null, note: "Saldo inicial" }),
      "caja",
      CUP
    );
    expect(row.title).toBe("Saldo inicial");
    expect(row.subtitle).toBe("");
  });

  it("conserva id, tipo y fecha del movimiento", () => {
    const source = tx();
    expect(toTxRow(source)).toMatchObject({
      id: "t1",
      kind: "EXPENSE",
      occurredAt: source.occurredAt,
    });
  });
});
