import { describe, expect, it, vi } from "vitest";

// El catálogo importa TODOS los servicios; algunos arrastran módulos
// server-only y el prisma global, que aquí no se usan: cada operación recibe
// su `ctx.db`.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { createFakeDb } from "@/test/fake-db";
import { OP_HANDLERS } from "./op-registry";

// Operaciones de contactos tal como las manda el teléfono: dentro de la
// transacción del push (`fake.tx`) y con los ids que generó offline.

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0, active: true, userId: "u1" };

const contact = (id: string, name: string) => ({
  id,
  name,
  phone: null,
  note: null,
  userId: "u1",
});

describe("OP_HANDLERS · contactos", () => {
  it("contact.create respeta el id del teléfono aunque el nombre ya exista", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "Ana")] });

    const result = await OP_HANDLERS["contact.create"](
      { db: fake.tx, userId: "u1" },
      { name: "Ana", phone: "555" },
      { id: "movil-ana-0001" }
    );

    expect(result).toEqual({
      success: true,
      data: { id: "movil-ana-0001", name: "Ana" },
    });
    expect(fake.rows.contact).toHaveLength(2);
  });

  it("plan.create pasa ids.contactId al contacto que crea por nombre", async () => {
    const fake = createFakeDb({ currency: [CUP], contact: [contact("c1", "Ana")] });

    const result = await OP_HANDLERS["plan.create"](
      { db: fake.tx, userId: "u1" },
      {
        kind: "COLLECT",
        description: "Renta",
        currencyId: "cup",
        amount: "500",
        frequency: "MONTHLY",
        firstDueAt: "2026-12-20T17:00:00.000Z",
        contactName: "Ana",
      },
      {
        id: "movil-plan-0001",
        contactId: "movil-ana-0001",
        installmentId: "movil-cuota-0001",
      }
    );

    expect(result).toEqual({ success: true, data: { id: "movil-plan-0001" } });
    expect(fake.rows.paymentPlan).toMatchObject([{ contactId: "movil-ana-0001" }]);
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c1", "movil-ana-0001"]);
  });

  it("contact.update, contact.merge y contact.delete llegan a su servicio", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana"), contact("c2", "ana"), contact("c3", "Berta")],
      debt: [{ id: "d1", contactId: "c2", userId: "u1" }],
    });
    const ctx = { db: fake.tx, userId: "u1" };

    expect(
      await OP_HANDLERS["contact.update"](ctx, { id: "c3", name: "Berta", note: "tía" }, {})
    ).toMatchObject({ success: true });
    expect(
      await OP_HANDLERS["contact.merge"](ctx, { sourceId: "c2", targetId: "c1" }, {})
    ).toMatchObject({
      success: true,
      data: { id: "c1", sourceId: "c2", movedDebts: 1, movedPlans: 0 },
    });
    // El payload de un idSchema es el id a secas, no un objeto.
    expect(await OP_HANDLERS["contact.delete"](ctx, "c3", {})).toMatchObject({
      success: true,
    });

    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c1"]);
    expect(fake.rows.syncTombstone).toMatchObject([
      { collection: "contact", rowId: "c2" },
      { collection: "contact", rowId: "c3" },
    ]);
  });
});
