import { describe, expect, it } from "vitest";
import { createFakeDb } from "@/test/fake-db";
import { createAccount, updateAccount } from "./account-service";

// «Cuenta de control» (excludeFromTotals): el servicio la guarda al crear y
// solo la cambia si llega; la app móvil anterior no manda el campo.

const setup = (excludeFromTotals = false) =>
  createFakeDb({
    currency: [
      {
        id: "cup",
        userId: "u1",
        code: "CUP",
        kind: "CASH",
        active: true,
        decimalPlaces: 0,
      },
    ],
    account: [
      {
        id: "a1",
        userId: "u1",
        name: "Fondo",
        archived: false,
        excludeFromTotals,
      },
    ],
  });

describe("cuenta de control", () => {
  it.each([
    [undefined, false],
    [false, false],
    [true, true],
  ])("al crear con %s guarda %s", async (sent, saved) => {
    const fake = setup();
    const result = await createAccount(
      { db: fake.db, userId: "u1" },
      { name: "Nueva", type: "CASH", currencyId: "cup", excludeFromTotals: sent }
    );
    expect(result.success).toBe(true);
    const row = fake.rows.account.find((r) => r.name === "Nueva");
    expect(row?.excludeFromTotals).toBe(saved);
  });

  it("al editar se puede activar y desactivar", async () => {
    const fake = setup();
    const ctx = { db: fake.db, userId: "u1" };
    await updateAccount(ctx, { id: "a1", name: "Fondo", excludeFromTotals: true });
    expect(fake.rows.account[0].excludeFromTotals).toBe(true);
    await updateAccount(ctx, { id: "a1", name: "Fondo", excludeFromTotals: false });
    expect(fake.rows.account[0].excludeFromTotals).toBe(false);
  });

  it("renombrar sin mandar el campo no la saca de control", async () => {
    const fake = setup(true);
    await updateAccount({ db: fake.db, userId: "u1" }, { id: "a1", name: "Otro" });
    expect(fake.rows.account[0]).toMatchObject({
      name: "Otro",
      excludeFromTotals: true,
    });
  });
});
