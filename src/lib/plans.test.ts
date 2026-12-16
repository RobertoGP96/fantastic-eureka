import { beforeEach, describe, expect, it, vi } from "vitest";

// Prisma de mentira: aquí solo importa QUÉ se pide (una consulta, solo los
// planes activos del usuario) y cómo se transforma lo que devuelve.
const findMany = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { paymentPlan: { findMany } } }));

import { activePlansOverview } from "./plans";

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0 };

const planRow = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  kind: "PAY",
  description: "Renta",
  amountMinor: 1_000,
  frequency: "MONTHLY",
  currencyId: "cup",
  contactId: null as string | null,
  debtId: null as string | null,
  currency: CUP,
  contact: null as { id: string; name: string } | null,
  debt: null as {
    id: string;
    contactId: string;
    contact: { name: string };
  } | null,
  installments: [] as { id: string; dueAt: Date; amountMinor: number }[],
  ...over,
});

beforeEach(() => {
  findMany.mockReset();
});

describe("activePlansOverview", () => {
  it("pide en UNA consulta solo los planes activos del usuario", async () => {
    findMany.mockResolvedValue([]);

    expect(await activePlansOverview("user-1")).toEqual([]);

    expect(findMany).toHaveBeenCalledTimes(1);
    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: "user-1", active: true });
    // Solo la primera cuota pendiente, nunca el historial entero.
    expect(args.select.installments).toMatchObject({
      where: { status: "PENDING" },
      orderBy: { dueAt: "asc" },
      take: 1,
    });
  });

  it("devuelve el plan con su próxima cuota y su contacto propio", async () => {
    const next = { id: "i1", dueAt: new Date(2026, 1, 5), amountMinor: 1_000 };
    findMany.mockResolvedValue([
      planRow({
        contactId: "ana",
        contact: { id: "ana", name: "Ana" },
        installments: [next],
      }),
    ]);

    expect(await activePlansOverview("user-1")).toEqual([
      {
        id: "p1",
        kind: "PAY",
        description: "Renta",
        active: true,
        amountMinor: 1_000,
        frequency: "MONTHLY",
        currencyId: "cup",
        currency: CUP,
        contactId: "ana",
        contactName: "Ana",
        debtId: null,
        next,
        nextDueAt: new Date(2026, 1, 5),
      },
    ]);
  });

  it("un plan de deuda sin contacto propio toma el de la deuda", async () => {
    findMany.mockResolvedValue([
      planRow({
        debtId: "d1",
        debt: { id: "d1", contactId: "beto", contact: { name: "Beto" } },
      }),
    ]);

    const [plan] = await activePlansOverview("user-1");
    expect(plan).toMatchObject({
      contactId: "beto",
      contactName: "Beto",
      debtId: "d1",
    });
  });

  it("sin contacto ni cuota pendiente deja ambos en null", async () => {
    findMany.mockResolvedValue([planRow()]);

    const [plan] = await activePlansOverview("user-1");
    expect(plan).toMatchObject({
      contactId: null,
      contactName: null,
      next: null,
      nextDueAt: null,
    });
  });

  it("ordena por urgencia y deja al final los que no tienen cuota", async () => {
    const inst = (id: string, dueAt: Date) => [{ id, dueAt, amountMinor: 1_000 }];
    const due = new Date(2026, 1, 5);
    findMany.mockResolvedValue([
      planRow({ id: "sin-cuota", description: "Agua" }),
      planRow({ id: "tarde", installments: inst("i1", new Date(2026, 5, 1)) }),
      planRow({ id: "zumba", description: "Zumba", installments: inst("i2", due) }),
      planRow({ id: "luz", description: "Luz", installments: inst("i3", due) }),
    ]);

    const ids = (await activePlansOverview("user-1")).map((plan) => plan.id);
    expect(ids).toEqual(["luz", "zumba", "tarde", "sin-cuota"]);
  });
});
