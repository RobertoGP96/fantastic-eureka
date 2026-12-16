import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { createFakeDb } from "./fake-db";

// El doble solo sirve si se comporta como Postgres en lo que los servicios
// dan por hecho. Estos tests fijan esas reglas; los de cada servicio se
// apoyan en ellas. Se accede a los modelos sin tipos de Prisma: aquí se
// prueba el doble, no el cliente.
type Loose = Record<
  string,
  Record<string, (args?: unknown) => Promise<unknown>>
> & {
  $transaction: <T>(fn: (tx: Loose) => Promise<T>) => Promise<T>;
};

const loose = (db: unknown) => db as Loose;

function seeded() {
  return createFakeDb({
    contact: [
      { id: "c1", userId: "u1", name: "Ana", updatedAt: new Date(2026, 0, 1) },
      { id: "c2", userId: "u1", name: "Luis", updatedAt: new Date(2026, 0, 1) },
      { id: "c3", userId: "u2", name: "Ana", updatedAt: new Date(2026, 0, 1) },
    ],
    debt: [{ id: "d1", userId: "u1", contactId: "c1" }],
    paymentPlan: [
      {
        id: "p1",
        userId: "u1",
        contactId: "c2",
        debtId: null,
        updatedAt: new Date(2026, 0, 1),
      },
      { id: "p2", userId: "u1", contactId: null, debtId: "d1" },
    ],
  });
}

describe("createFakeDb · lecturas", () => {
  it("la semilla se copia: mutar una fila viva no toca el objeto de origen", async () => {
    const seed = [{ id: "c1", userId: "u1", name: "Ana" }];
    const fake = createFakeDb({ contact: seed });
    await loose(fake.db).contact.update({
      where: { id: "c1" },
      data: { name: "Otra" },
    });
    expect(seed[0].name).toBe("Ana");
    expect(fake.rows.contact[0].name).toBe("Otra");
  });

  it("where filtra por igualdad, ignora undefined y admite OR, in y not", async () => {
    const { db } = seeded();
    const contact = loose(db).contact;

    expect(await contact.findMany({ where: { userId: "u1" } })).toHaveLength(2);
    expect(
      await contact.findMany({ where: { userId: "u1", name: undefined } })
    ).toHaveLength(2);
    expect(
      await contact.findMany({
        where: { OR: [{ id: "c1" }, { id: "c3" }] },
      })
    ).toHaveLength(2);
    expect(
      await contact.findMany({ where: { id: { in: ["c1", "c2", "nope"] } } })
    ).toHaveLength(2);
    expect(
      await contact.findMany({ where: { userId: "u1", id: { not: "c1" } } })
    ).toMatchObject([{ id: "c2" }]);
  });

  it("un filtro que no conoce no casa con nada (mejor un test rojo)", async () => {
    const { db } = seeded();
    expect(
      await loose(db).contact.findMany({
        where: { name: { contains: "An" } },
      })
    ).toEqual([]);
  });

  it("atraviesa la relación plan → deuda", async () => {
    const { db } = seeded();
    expect(
      await loose(db).paymentPlan.findMany({
        where: { debt: { contactId: "c1" } },
      })
    ).toMatchObject([{ id: "p2" }]);
  });

  it("findFirst devuelve null, select proyecta y orderBy ordena", async () => {
    const { db } = seeded();
    const contact = loose(db).contact;
    expect(await contact.findFirst({ where: { id: "nope" } })).toBeNull();
    expect(
      await contact.findMany({
        where: { userId: "u1" },
        select: { id: true, name: true },
        orderBy: { id: "desc" },
      })
    ).toEqual([
      { id: "c2", name: "Luis" },
      { id: "c1", name: "Ana" },
    ]);
  });

  it("count cuenta lo que casa y _count los hijos", async () => {
    const { db } = seeded();
    expect(
      await loose(db).debt.count({ where: { contactId: "c1", userId: "u1" } })
    ).toBe(1);
    expect(await loose(db).debt.count({ where: { contactId: "c2" } })).toBe(0);
    expect(
      await loose(db).contact.findFirst({
        where: { id: "c2" },
        select: { id: true, _count: { select: { debts: true, plans: true } } },
      })
    ).toEqual({ id: "c2", _count: { debts: 0, plans: 1 } });
  });
});

describe("createFakeDb · escrituras", () => {
  it("create respeta el id recibido, genera uno si falta y deja en null lo undefined", async () => {
    const fake = createFakeDb();
    const contact = loose(fake.db).contact;

    const own = (await contact.create({
      data: { id: "movil-0001", userId: "u1", name: "Ana", phone: undefined },
    })) as Record<string, unknown>;
    const generated = (await contact.create({
      data: { id: undefined, userId: "u1", name: "Luis" },
    })) as Record<string, unknown>;

    expect(own).toMatchObject({ id: "movil-0001", phone: null });
    expect(own.updatedAt).toBeInstanceOf(Date);
    expect(generated.id).toEqual(expect.stringMatching(/^contact-\d+$/));
    expect(fake.writes).toEqual(["contact.create", "contact.create"]);
  });

  it("update y updateMany mueven updatedAt y no tocan los campos undefined", async () => {
    const fake = seeded();
    const before = fake.rows.contact[0].updatedAt as Date;

    await loose(fake.db).contact.update({
      where: { id: "c1", userId: "u1" },
      data: { name: "Ana María", phone: undefined },
    });
    expect(fake.rows.contact[0]).toMatchObject({ name: "Ana María" });
    expect("phone" in fake.rows.contact[0]).toBe(false);
    expect((fake.rows.contact[0].updatedAt as Date).getTime()).toBeGreaterThan(
      before.getTime()
    );

    const result = await loose(fake.db).paymentPlan.updateMany({
      where: { contactId: "c2" },
      data: { contactId: null },
    });
    expect(result).toEqual({ count: 1 });
    expect(fake.rows.paymentPlan[0].contactId).toBeNull();
    expect((fake.rows.paymentPlan[0].updatedAt as Date).getTime()).toBeGreaterThan(
      new Date(2026, 0, 1).getTime()
    );
  });

  it("update y delete de una fila que no existe lanzan P2025", async () => {
    const { db } = seeded();
    await expect(
      loose(db).contact.update({ where: { id: "c1", userId: "u2" }, data: {} })
    ).rejects.toMatchObject({ code: "P2025" });
    await expect(
      loose(db).contact.delete({ where: { id: "nope" } })
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  });

  it("borrar un contacto con deudas lanza P2003 (Restrict) y no borra nada", async () => {
    const fake = seeded();
    await expect(
      loose(fake.db).contact.delete({ where: { id: "c1" } })
    ).rejects.toMatchObject({ code: "P2003" });
    expect(fake.rows.contact).toHaveLength(3);
    expect(fake.writes).toEqual([]);
  });

  it("borrar un contacto deja sus planes sin contacto SIN mover su updatedAt (SetNull)", async () => {
    const fake = seeded();
    const before = fake.rows.paymentPlan[0].updatedAt;

    await loose(fake.db).contact.delete({ where: { id: "c2" } });

    expect(fake.rows.contact.map((row) => row.id)).toEqual(["c1", "c3"]);
    expect(fake.rows.paymentPlan[0].contactId).toBeNull();
    // Por esto los servicios desvinculan los planes a mano antes de borrar.
    expect(fake.rows.paymentPlan[0].updatedAt).toBe(before);
  });
});

describe("createFakeDb · transacciones y ganchos", () => {
  it("$transaction es todo o nada: si lanza, restaura filas y bitácora", async () => {
    const fake = seeded();
    const contacts = fake.rows.contact;

    await expect(
      loose(fake.db).$transaction(async (tx) => {
        await tx.contact.create({ data: { userId: "u1", name: "Nuevo" } });
        await tx.contact.update({ where: { id: "c1" }, data: { name: "X" } });
        throw new Error("abortar");
      })
    ).rejects.toThrow("abortar");

    // El mismo array (los tests guardan la referencia), con su contenido de antes.
    expect(fake.rows.contact).toBe(contacts);
    expect(contacts.map((row) => row.name)).toEqual(["Ana", "Luis", "Ana"]);
    expect(fake.writes).toEqual([]);
  });

  it("$transaction que termina conserva lo escrito y devuelve su resultado", async () => {
    const fake = seeded();
    const id = await loose(fake.db).$transaction(async (tx) => {
      const row = (await tx.contact.create({
        data: { userId: "u1", name: "Nuevo" },
      })) as { id: string };
      return row.id;
    });
    expect(fake.rows.contact.map((row) => row.id)).toContain(id);
    expect(fake.writes).toEqual(["contact.create"]);
  });

  it("fake.tx es una transacción ya abierta: sin $transaction y sin rollback propio", async () => {
    const fake = seeded();
    expect("$transaction" in (fake.tx as object)).toBe(false);
    await loose(fake.tx).contact.update({
      where: { id: "c1" },
      data: { name: "X" },
    });
    expect(fake.rows.contact[0].name).toBe("X");
    expect(fake.writes).toEqual(["contact.update"]);
  });

  it("beforeWrite corre antes de escribir y puede simular un fallo o una carrera", async () => {
    const fake = seeded();
    const seen: string[] = [];
    fake.hooks.beforeWrite = (operation) => {
      seen.push(operation);
      if (operation === "contact.delete") {
        // Carrera: aparece una deuda justo antes del borrado.
        fake.rows.debt.push({ id: "d9", userId: "u1", contactId: "c2" });
      }
    };

    await expect(
      loose(fake.db).contact.delete({ where: { id: "c2" } })
    ).rejects.toMatchObject({ code: "P2003" });
    expect(seen).toEqual(["contact.delete"]);
    // La escritura fallida no se anota.
    expect(fake.writes).toEqual([]);
  });
});
