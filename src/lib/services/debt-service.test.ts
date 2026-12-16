import { describe, expect, it, vi } from "vitest";

// debt-service importa @/lib/debts (server-only + prisma global) para los
// abonos; createDebt no lo usa: todo va por el `ctx.db` de mentira.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { createFakeDb, type FakeDb } from "@/test/fake-db";
import { createDebt } from "./debt-service";

// El contacto de createDebt cuando llega por NOMBRE («+ Nuevo contacto»).

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0, active: true, userId: "u1" };

const contact = (id: string, name: string, userId = "u1") => ({ id, name, userId });

const input = (over: Record<string, unknown> = {}) => ({
  direction: "RECEIVABLE",
  description: "Préstamo",
  total: "3000",
  currencyId: "cup",
  ...over,
});

const seeded = (contacts: ReturnType<typeof contact>[] = []): FakeDb =>
  createFakeDb({ currency: [CUP], contact: contacts });

describe("createDebt · contacto por nombre", () => {
  it("crea el contacto si el nombre es nuevo", async () => {
    const fake = seeded([contact("ajeno", "Ana", "u2")]);

    const result = await createDebt(
      { db: fake.db, userId: "u1" },
      input({ contactName: "Ana" })
    );

    expect(result.success).toBe(true);
    const created = fake.rows.contact.find((c) => c.userId === "u1");
    expect(created).toMatchObject({ name: "Ana" });
    expect(fake.rows.debt).toMatchObject([{ contactId: created!.id }]);
  });

  it("en la web reutiliza el contacto que ya se llama así en vez de duplicarlo", async () => {
    // El formulario abre en «+ Nuevo contacto»: se vuelve a teclear el nombre.
    const fake = seeded([contact("c1", "José Pérez")]);

    await createDebt(
      { db: fake.db, userId: "u1" },
      input({ contactName: "  jose perez " })
    );

    expect(fake.rows.contact).toHaveLength(1);
    expect(fake.rows.debt).toMatchObject([{ contactId: "c1" }]);
  });

  it("con id de cliente (móvil) crea el contacto con ese id aunque el nombre exista", async () => {
    const fake = seeded([contact("c1", "Ana")]);

    const result = await createDebt(
      { db: fake.tx, userId: "u1" },
      input({ contactName: "Ana" }),
      { id: "movil-deuda-0001", contactId: "movil-ana-0001" }
    );

    expect(result).toEqual({ success: true, data: { id: "movil-deuda-0001" } });
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c1", "movil-ana-0001"]);
    expect(fake.rows.debt).toMatchObject([{ contactId: "movil-ana-0001" }]);
  });

  it("el plan de cuotas de la deuda hereda el contacto reutilizado", async () => {
    const fake = seeded([contact("c1", "Ana")]);

    await createDebt(
      { db: fake.db, userId: "u1" },
      input({
        contactName: "ana",
        frequency: "MONTHLY",
        installmentAmount: "1000",
        firstDueAt: new Date(2026, 11, 20, 12),
      })
    );

    expect(fake.rows.paymentPlan).toMatchObject([
      { contactId: "c1", debtId: fake.rows.debt[0].id },
    ]);
  });
});
