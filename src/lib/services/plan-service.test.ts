import { afterEach, describe, expect, it, vi } from "vitest";

// plan-service importa @/lib/debts (server-only + prisma global) para saldar
// cuotas; createPlan no lo usa: todo va por el `ctx.db` de mentira.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { createFakeDb, type FakeDb } from "@/test/fake-db";
import { createPlan } from "./plan-service";

// El contacto de createPlan: uno existente, uno nuevo por nombre o ninguno.

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0, active: true, userId: "u1" };

const contact = (id: string, name: string, userId = "u1") => ({ id, name, userId });

const input = (over: Record<string, unknown> = {}) => ({
  kind: "PAY",
  description: "Alquiler",
  currencyId: "cup",
  amount: "1000",
  frequency: "MONTHLY",
  firstDueAt: new Date(2026, 11, 20, 12),
  ...over,
});

const seeded = (contacts: ReturnType<typeof contact>[] = []): FakeDb =>
  createFakeDb({ currency: [CUP], contact: contacts });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createPlan · contacto", () => {
  it("sin contacto la mensualidad queda «Sin contacto» y no crea ninguno", async () => {
    const fake = seeded();

    const result = await createPlan({ db: fake.db, userId: "u1" }, input());

    expect(result.success).toBe(true);
    expect(fake.rows.paymentPlan).toMatchObject([{ contactId: null, userId: "u1" }]);
    expect(fake.rows.contact).toEqual([]);
  });

  it("con contactName crea el contacto junto al plan", async () => {
    const fake = seeded();

    const result = await createPlan(
      { db: fake.db, userId: "u1" },
      input({ contactName: " Casero " })
    );

    expect(result.success).toBe(true);
    expect(fake.rows.contact).toMatchObject([{ name: "Casero", userId: "u1" }]);
    expect(fake.rows.paymentPlan[0].contactId).toBe(fake.rows.contact[0].id);
  });

  it("en la web reutiliza el contacto que ya se llama así", async () => {
    const fake = seeded([contact("c1", "José Pérez")]);

    await createPlan(
      { db: fake.db, userId: "u1" },
      input({ contactName: "jose perez" })
    );

    expect(fake.rows.contact).toHaveLength(1);
    expect(fake.rows.paymentPlan).toMatchObject([{ contactId: "c1" }]);
  });

  it("con id de cliente (móvil) crea el contacto con ese id aunque el nombre exista", async () => {
    const fake = seeded([contact("c1", "Ana")]);

    const result = await createPlan(
      { db: fake.tx, userId: "u1" },
      input({ contactName: "Ana" }),
      { id: "movil-plan-0001", contactId: "movil-ana-0001" }
    );

    expect(result).toEqual({ success: true, data: { id: "movil-plan-0001" } });
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c1", "movil-ana-0001"]);
    expect(fake.rows.paymentPlan).toMatchObject([{ contactId: "movil-ana-0001" }]);
  });

  it("un contactId existente manda sobre contactName", async () => {
    const fake = seeded([contact("c1", "Ana")]);

    await createPlan(
      { db: fake.db, userId: "u1" },
      input({ contactId: "c1", contactName: "Otra persona" })
    );

    expect(fake.rows.contact).toHaveLength(1);
    expect(fake.rows.paymentPlan).toMatchObject([{ contactId: "c1" }]);
  });

  it("rechaza el contactId de otro usuario", async () => {
    const fake = seeded([contact("ajeno", "Ana", "u2")]);

    expect(
      await createPlan({ db: fake.db, userId: "u1" }, input({ contactId: "ajeno" }))
    ).toEqual({ success: false, error: "Contacto no válido" });
    expect(fake.rows.paymentPlan).toEqual([]);
  });

  it("si el plan falla no queda el contacto nuevo huérfano", async () => {
    const fake = seeded();
    vi.spyOn(console, "error").mockImplementation(() => {});
    fake.hooks.beforeWrite = (operation) => {
      if (operation === "paymentPlan.create") throw new Error("conexión perdida");
    };

    expect(
      await createPlan(
        { db: fake.db, userId: "u1" },
        input({ contactName: "Casero" })
      )
    ).toMatchObject({ success: false, error: "No se pudo crear el plan" });
    expect(fake.rows.contact).toEqual([]);
  });
});
