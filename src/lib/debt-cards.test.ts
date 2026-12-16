import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEBT_CARD_INCLUDE,
  PLAN_CARD_INCLUDE,
  toDebtCard,
  toPlanCard,
} from "./debt-cards";

// «Hoy» fijo: `overdue` compara el vencimiento contra el reloj.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

const CUP = { id: "cur-cup", code: "CUP", decimalPlaces: 0 };
const inDays = (days: number) => new Date(2026, 11, 16 + days, 12, 0);

type DebtInput = Parameters<typeof toDebtCard>[0];
type PlanInput = Parameters<typeof toPlanCard>[0];

/** Solo lo que el mapeo lee: el resto de columnas no le importan. */
function debtRow(overrides: Record<string, unknown> = {}): DebtInput {
  return {
    id: "d1",
    description: "Préstamo moto",
    direction: "RECEIVABLE",
    status: "OPEN",
    currencyId: CUP.id,
    currency: CUP,
    totalMinor: 3000,
    contact: { id: "c1", name: "Cliente Prueba" },
    payments: [{ amountMinor: 400 }, { amountMinor: 600 }],
    plans: [
      { installments: [{ dueAt: inDays(30), status: "PENDING" }] },
      { installments: [{ dueAt: inDays(5), status: "PENDING" }] },
    ],
    ...overrides,
  } as unknown as DebtInput;
}

function planRow(overrides: Record<string, unknown> = {}): PlanInput {
  return {
    id: "p1",
    description: "Renta local",
    kind: "PAY",
    frequency: "MONTHLY",
    active: true,
    currencyId: CUP.id,
    currency: CUP,
    amountMinor: 1000,
    accountId: null,
    contact: null,
    debt: null,
    installments: [
      { id: "i3", dueAt: inDays(4), amountMinor: 1000, status: "PENDING" },
    ],
    _count: { installments: 2 },
    ...overrides,
  } as unknown as PlanInput;
}

describe("toDebtCard", () => {
  it("suma los abonos y calcula pendiente y porcentaje", () => {
    const card = toDebtCard(debtRow());
    expect(card.paidMinor).toBe(1000);
    expect(card.remainingMinor).toBe(2000);
    expect(card.pct).toBe(33);
    expect(card.contactName).toBe("Cliente Prueba");
    expect(card.currency).toEqual({ code: "CUP", decimalPlaces: 0 });
  });

  it("la próxima cuota es la pendiente más cercana entre sus planes activos", () => {
    expect(toDebtCard(debtRow()).nextDueAt).toEqual(inDays(5));
    expect(toDebtCard(debtRow({ plans: [] })).nextDueAt).toBeNull();
  });

  it("la consulta solo trae planes activos y su primera cuota pendiente", () => {
    expect(DEBT_CARD_INCLUDE.plans.where).toEqual({ active: true });
    expect(DEBT_CARD_INCLUDE.plans.select.installments).toMatchObject({
      where: { status: "PENDING" },
      orderBy: { dueAt: "asc" },
      take: 1,
    });
  });
});

describe("toPlanCard", () => {
  // La lista ya no carga el historial entero de cada plan: una cuota
  // pendiente (solo se materializa una a la vez) y el conteo de saldadas.
  it("la consulta es ligera: una cuota pendiente y el conteo de saldadas", () => {
    expect(PLAN_CARD_INCLUDE.installments).toMatchObject({
      where: { status: "PENDING" },
      orderBy: { dueAt: "asc" },
      take: 1,
    });
    expect(PLAN_CARD_INCLUDE._count).toEqual({
      select: { installments: { where: { status: "PAID" } } },
    });
  });

  it("toma la cuota pendiente y las saldadas del conteo", () => {
    const card = toPlanCard(planRow());
    expect(card.next).toEqual({
      id: "i3",
      dueAt: inDays(4),
      amountMinor: 1000,
    });
    expect(card.nextDueAt).toEqual(inDays(4));
    expect(card.paidCount).toBe(2);
    expect(card.overdue).toBe(false);
  });

  it("vencida = su cuota pendiente ya pasó; hoy todavía no cuenta", () => {
    const overdue = planRow({
      installments: [
        { id: "i3", dueAt: inDays(-1), amountMinor: 1000, status: "PENDING" },
      ],
    });
    expect(toPlanCard(overdue).overdue).toBe(true);

    const today = planRow({
      installments: [
        { id: "i3", dueAt: inDays(0), amountMinor: 1000, status: "PENDING" },
      ],
    });
    expect(toPlanCard(today).overdue).toBe(false);
  });

  it("sin cuota pendiente (finalizada) no hay próxima ni vencimiento", () => {
    const card = toPlanCard(planRow({ active: false, installments: [] }));
    expect(card.next).toBeNull();
    expect(card.nextDueAt).toBeNull();
    expect(card.overdue).toBe(false);
  });

  it("plan suelto: su contacto y su cuenta; sin deuda no hay pendiente que recortar", () => {
    const card = toPlanCard(
      planRow({ contact: { id: "c9", name: "Casero" }, accountId: "a1" })
    );
    expect(card.contactName).toBe("Casero");
    expect(card.settleAccountId).toBe("a1");
    expect(card.debtRemainingMinor).toBeNull();
  });

  it("plan de deuda: hereda contacto y cuenta de la deuda y trae su pendiente", () => {
    const card = toPlanCard(
      planRow({
        kind: "COLLECT",
        debt: {
          id: "d1",
          totalMinor: 3000,
          accountId: "a2",
          contact: { id: "c1", name: "Cliente Prueba" },
          payments: [{ amountMinor: 2600 }],
        },
      })
    );
    expect(card.contactName).toBe("Cliente Prueba");
    expect(card.settleAccountId).toBe("a2");
    expect(card.debtRemainingMinor).toBe(400);
  });

  it("la cuenta propia del plan gana a la de su deuda", () => {
    const card = toPlanCard(
      planRow({
        accountId: "a1",
        debt: {
          id: "d1",
          totalMinor: 3000,
          accountId: "a2",
          contact: { id: "c1", name: "Cliente Prueba" },
          payments: [],
        },
      })
    );
    expect(card.settleAccountId).toBe("a1");
  });
});
