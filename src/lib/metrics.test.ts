import { beforeEach, describe, expect, it, vi } from "vitest";

// Qué cuentas entran en las métricas generales se decide en el `where` de la
// consulta: se comprueba el filtro que sale hacia Prisma.
const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findAccount: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    transaction: { findMany: mocks.findMany },
    account: { findFirst: mocks.findAccount },
  },
}));
vi.mock("@/lib/balances", () => ({
  latestRatesByCurrency: async () => new Map(),
}));
vi.mock("@/lib/debts", () => ({ openDebtsOverview: async () => [] }));

import { dashboardMetrics, incomeCardData } from "./metrics";

const base = { id: "cup", code: "CUP", decimalPlaces: 0 };
const where = () => mocks.findMany.mock.calls[0][0].where;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
});

describe("las cuentas de control en las métricas", () => {
  it("quedan fuera de los ingresos y gastos de Inicio", async () => {
    await dashboardMetrics("u1", base);
    expect(where()).toMatchObject({
      userId: "u1",
      account: { excludeFromTotals: false },
    });
  });

  it("quedan fuera del «Resumen de ingresos» de todas las cuentas", async () => {
    await incomeCardData("u1", base);
    expect(where()).toMatchObject({ account: { excludeFromTotals: false } });
  });

  it("elegida a mano en el gadget, muestra lo suyo", async () => {
    mocks.findAccount.mockResolvedValue({ id: "a1", name: "Fondo", currency: base });
    await incomeCardData("u1", base, "a1");
    expect(where()).toMatchObject({ accountId: "a1" });
    expect(where()).not.toHaveProperty("account");
  });
});
