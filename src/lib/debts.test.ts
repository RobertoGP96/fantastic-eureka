import { beforeEach, describe, expect, it, vi } from "vitest";

// Prisma de mentira: aquí solo importa QUÉ se pide (una consulta, solo las
// abiertas del usuario) y cómo se transforma lo que devuelve.
const findMany = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { debt: { findMany } } }));

import { openDebtsOverview } from "./debts";

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0 };

const pending = (...dueAts: Date[]) => ({
  installments: dueAts.map((dueAt) => ({ dueAt, status: "PENDING" })),
});

const debtRow = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  direction: "RECEIVABLE",
  description: "Préstamo",
  createdAt: new Date(2026, 0, 10),
  totalMinor: 3_000,
  currencyId: "cup",
  contact: { id: "ana", name: "Ana" },
  currency: CUP,
  payments: [] as { amountMinor: number }[],
  plans: [] as ReturnType<typeof pending>[],
  ...over,
});

beforeEach(() => {
  findMany.mockReset();
});

describe("openDebtsOverview", () => {
  it("pide en UNA consulta solo las deudas abiertas del usuario", async () => {
    findMany.mockResolvedValue([]);

    expect(await openDebtsOverview("user-1")).toEqual([]);

    expect(findMany).toHaveBeenCalledTimes(1);
    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: "user-1", status: "OPEN" });
    // De cada plan ACTIVO basta su primera cuota pendiente.
    expect(args.select.plans.where).toEqual({ active: true });
    expect(args.select.plans.select.installments).toMatchObject({
      where: { status: "PENDING" },
      orderBy: { dueAt: "asc" },
      take: 1,
    });
  });

  it("calcula avance, contacto y próxima cuota de cada deuda", async () => {
    findMany.mockResolvedValue([
      debtRow({
        payments: [{ amountMinor: 700 }, { amountMinor: 300 }],
        // Dos planes activos: manda la cuota pendiente más cercana.
        plans: [pending(new Date(2026, 2, 1)), pending(new Date(2026, 1, 5))],
      }),
    ]);

    expect(await openDebtsOverview("user-1")).toEqual([
      {
        id: "d1",
        direction: "RECEIVABLE",
        description: "Préstamo",
        createdAt: new Date(2026, 0, 10),
        totalMinor: 3_000,
        paidMinor: 1_000,
        remainingMinor: 2_000,
        pct: 33,
        currencyId: "cup",
        currency: CUP,
        contactId: "ana",
        contactName: "Ana",
        nextDueAt: new Date(2026, 1, 5),
      },
    ]);
  });

  it("sin abonos ni plan deja el avance en cero y la cuota en null", async () => {
    findMany.mockResolvedValue([debtRow({ plans: [pending()] })]);

    const [debt] = await openDebtsOverview("user-1");
    expect(debt).toMatchObject({
      paidMinor: 0,
      remainingMinor: 3_000,
      pct: 0,
      nextDueAt: null,
    });
  });

  it("ordena por urgencia: vencimiento, luego pendiente, luego nombre", async () => {
    const due = new Date(2026, 1, 5);
    findMany.mockResolvedValue([
      debtRow({ id: "sin-cuota", contact: { id: "z", name: "Zoila" } }),
      debtRow({ id: "tarde", plans: [pending(new Date(2026, 5, 1))] }),
      debtRow({ id: "poco", totalMinor: 500, plans: [pending(due)] }),
      debtRow({ id: "mucho", totalMinor: 9_000, plans: [pending(due)] }),
      debtRow({ id: "sin-cuota-ana" }),
    ]);

    const ids = (await openDebtsOverview("user-1")).map((debt) => debt.id);
    expect(ids).toEqual(["mucho", "poco", "tarde", "sin-cuota-ana", "sin-cuota"]);
  });
});
