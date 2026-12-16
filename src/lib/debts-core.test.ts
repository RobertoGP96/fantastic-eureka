import { describe, expect, it } from "vitest";
import {
  abonadoLabel,
  compareDebtsByUrgency,
  debtProgress,
  pendingByCurrency,
  settleDefaultMinor,
  sumAmounts,
} from "./debts-core";

describe("sumAmounts", () => {
  it("suma los montos", () => {
    expect(
      sumAmounts([{ amountMinor: 1_000 }, { amountMinor: 250 }, { amountMinor: 5 }])
    ).toBe(1_255);
  });

  it("sin filas devuelve 0", () => {
    expect(sumAmounts([])).toBe(0);
  });
});

describe("debtProgress", () => {
  it("calcula abonado, pendiente y porcentaje redondeado", () => {
    // 1 000 / 3 000 = 33,33 % → 33
    expect(debtProgress(3_000, 1_000)).toEqual({
      paidMinor: 1_000,
      remainingMinor: 2_000,
      pct: 33,
    });
    // 2 000 / 3 000 = 66,66 % → 67
    expect(debtProgress(3_000, 2_000).pct).toBe(67);
  });

  it("sin abonos queda en 0 %", () => {
    expect(debtProgress(3_000, 0)).toEqual({
      paidMinor: 0,
      remainingMinor: 3_000,
      pct: 0,
    });
  });

  it("saldada exacta llega a 100 % con pendiente 0", () => {
    expect(debtProgress(3_000, 3_000)).toEqual({
      paidMinor: 3_000,
      remainingMinor: 0,
      pct: 100,
    });
  });

  it("un sobrepago se queda en 100 % y deja el pendiente en negativo", () => {
    expect(debtProgress(3_000, 4_500)).toEqual({
      paidMinor: 4_500,
      remainingMinor: -1_500,
      pct: 100,
    });
  });

  it("un total de cero no divide entre cero", () => {
    expect(debtProgress(0, 0)).toEqual({
      paidMinor: 0,
      remainingMinor: 0,
      pct: 0,
    });
    expect(debtProgress(0, 50)).toEqual({
      paidMinor: 50,
      remainingMinor: -50,
      pct: 100,
    });
  });

  it("no llega a 100 % mientras quede pendiente apreciable", () => {
    // 994 / 1 000 = 99,4 % → 99
    expect(debtProgress(1_000, 994).pct).toBe(99);
  });
});

describe("abonadoLabel", () => {
  it("compone la frase que fijan los tests E2E", () => {
    expect(abonadoLabel("1 000 CUP", "3 000 CUP", 33)).toBe(
      "Abonado 1 000 CUP de 3 000 CUP (33%)"
    );
    expect(abonadoLabel("0 CUP", "3 000 CUP", 0)).toBe(
      "Abonado 0 CUP de 3 000 CUP (0%)"
    );
  });
});

describe("pendingByCurrency", () => {
  const debt = (
    direction: string,
    currencyId: string,
    remainingMinor: number
  ) => ({ direction, currencyId, remainingMinor });

  it("agrupa por moneda solo la dirección pedida", () => {
    const debts = [
      debt("RECEIVABLE", "cup", 2_000),
      debt("PAYABLE", "cup", 700),
      debt("RECEIVABLE", "cup", 500),
    ];
    expect(pendingByCurrency(debts, "RECEIVABLE")).toEqual([
      { currencyId: "cup", amountMinor: 2_500 },
    ]);
    expect(pendingByCurrency(debts, "PAYABLE")).toEqual([
      { currencyId: "cup", amountMinor: 700 },
    ]);
  });

  it("ordena las monedas de mayor a menor importe", () => {
    expect(
      pendingByCurrency(
        [
          debt("RECEIVABLE", "usd", 300),
          debt("RECEIVABLE", "cup", 90_000),
          debt("RECEIVABLE", "mlc", 4_000),
          debt("RECEIVABLE", "usd", 200),
        ],
        "RECEIVABLE"
      )
    ).toEqual([
      { currencyId: "cup", amountMinor: 90_000 },
      { currencyId: "mlc", amountMinor: 4_000 },
      { currencyId: "usd", amountMinor: 500 },
    ]);
  });

  it("a igual importe conserva el orden de aparición", () => {
    expect(
      pendingByCurrency(
        [debt("PAYABLE", "usd", 100), debt("PAYABLE", "cup", 100)],
        "PAYABLE"
      ).map((total) => total.currencyId)
    ).toEqual(["usd", "cup"]);
  });

  it("omite las deudas sin pendiente o sobrepagadas", () => {
    expect(
      pendingByCurrency(
        [
          debt("RECEIVABLE", "cup", 1_000),
          // Un pendiente negativo no debe restar del total de las demás.
          debt("RECEIVABLE", "cup", -400),
          debt("RECEIVABLE", "usd", 0),
          debt("RECEIVABLE", "mlc", -50),
        ],
        "RECEIVABLE"
      )
    ).toEqual([{ currencyId: "cup", amountMinor: 1_000 }]);
  });

  it("sin deudas de esa dirección devuelve lista vacía", () => {
    expect(pendingByCurrency([], "RECEIVABLE")).toEqual([]);
    expect(
      pendingByCurrency([debt("PAYABLE", "cup", 100)], "RECEIVABLE")
    ).toEqual([]);
  });
});

describe("settleDefaultMinor", () => {
  it("sin deuda propone la cuota tal cual", () => {
    expect(settleDefaultMinor(1_000, null)).toBe(1_000);
  });

  it("con pendiente de sobra propone la cuota", () => {
    expect(settleDefaultMinor(1_000, 2_500)).toBe(1_000);
    expect(settleDefaultMinor(1_000, 1_000)).toBe(1_000);
  });

  it("recorta la cuota a lo que queda de la deuda", () => {
    expect(settleDefaultMinor(1_000, 300)).toBe(300);
  });

  it("nunca propone un monto negativo", () => {
    expect(settleDefaultMinor(1_000, 0)).toBe(0);
    expect(settleDefaultMinor(1_000, -200)).toBe(0);
  });
});

describe("compareDebtsByUrgency", () => {
  const row = (
    contactName: string,
    nextDueAt: Date | null,
    remainingMinor = 1_000
  ) => ({ contactName, nextDueAt, remainingMinor });

  const names = (rows: ReturnType<typeof row>[]) =>
    [...rows].sort(compareDebtsByUrgency).map((r) => r.contactName);

  it("pone primero el vencimiento más cercano (las vencidas arriba)", () => {
    expect(
      names([
        row("Marzo", new Date(2026, 2, 10)),
        row("Vencida", new Date(2025, 11, 1)),
        row("Enero", new Date(2026, 0, 3)),
      ])
    ).toEqual(["Vencida", "Enero", "Marzo"]);
  });

  it("deja al final las que no tienen cuota pendiente", () => {
    expect(
      names([
        row("Sin cuota", null, 999_999),
        row("Con cuota", new Date(2026, 0, 3), 1),
      ])
    ).toEqual(["Con cuota", "Sin cuota"]);
  });

  it("a igual vencimiento gana el mayor pendiente", () => {
    const due = new Date(2026, 0, 3);
    expect(
      names([row("Poco", due, 500), row("Mucho", due, 9_000), row("Medio", due, 2_000)])
    ).toEqual(["Mucho", "Medio", "Poco"]);
  });

  it("sin cuota en ninguna ordena por pendiente", () => {
    expect(names([row("Poco", null, 500), row("Mucho", null, 9_000)])).toEqual([
      "Mucho",
      "Poco",
    ]);
  });

  it("desempata por nombre (orden español, acentos incluidos)", () => {
    const due = new Date(2026, 0, 3);
    expect(
      names([row("Zoila", due), row("Álvaro", due), row("Beto", due)])
    ).toEqual(["Álvaro", "Beto", "Zoila"]);
    expect(names([row("Zoila", null), row("Ana", null)])).toEqual([
      "Ana",
      "Zoila",
    ]);
  });

  it("dos filas idénticas empatan", () => {
    const due = new Date(2026, 0, 3);
    expect(compareDebtsByUrgency(row("Ana", due), row("Ana", due))).toBe(0);
    expect(compareDebtsByUrgency(row("Ana", null), row("Ana", null))).toBe(0);
  });
});
