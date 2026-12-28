import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";
import type { ServiceContext } from "./context";
import {
  contactIdForName,
  createContact,
  deleteContact,
  mergeContacts,
  updateContact,
} from "./contact-service";

// Servicio real contra la BD en memoria de src/test/fake-db.ts (transacciones
// todo o nada, `updatedAt` que se mueve y las FKs reales del contacto).

const DUPLICATE = "Ya existe un contacto con ese nombre";
const NOT_FOUND = "Contacto no encontrado";
const hasDebts = (what: string) =>
  `Tiene ${what}; elimínalas o fusiona el contacto con otro`;

const web = (fake: FakeDb, userId = "u1"): ServiceContext => ({
  db: fake.db,
  userId,
});

const contact = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  phone: null,
  note: null,
  userId: "u1",
  ...over,
});

const debt = (id: string, contactId: string, over: Record<string, unknown> = {}) => ({
  id,
  contactId,
  status: "OPEN",
  userId: "u1",
  ...over,
});

const plan = (
  id: string,
  contactId: string | null,
  over: Record<string, unknown> = {}
) => ({
  id,
  contactId,
  debtId: null,
  userId: "u1",
  updatedAt: new Date(2026, 0, 1),
  ...over,
});

const row = (fake: FakeDb, model: "contact" | "debt" | "paymentPlan", id: string) =>
  fake.rows[model].find((candidate) => candidate.id === id);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createContact", () => {
  it("guarda nombre, teléfono y nota recortados; lo vacío queda en null", async () => {
    const fake = createFakeDb();

    const result = await createContact(web(fake), {
      name: "  Ana Pérez ",
      phone: " 5 555 1234 ",
      note: "   ",
    });

    expect(result).toEqual({
      success: true,
      data: { id: fake.rows.contact[0].id, name: "Ana Pérez" },
    });
    expect(fake.rows.contact).toMatchObject([
      { name: "Ana Pérez", phone: "5 555 1234", note: null, userId: "u1" },
    ]);
  });

  it("acepta teléfono y nota en null (así los entrega el pull)", async () => {
    const fake = createFakeDb();

    const result = await createContact(web(fake), {
      name: "Ana",
      phone: null,
      note: null,
    });

    expect(result.success).toBe(true);
    expect(fake.rows.contact).toMatchObject([{ phone: null, note: null }]);
  });

  it("exige el nombre con un mensaje en español", async () => {
    const fake = createFakeDb();

    expect(await createContact(web(fake), { name: "   " })).toEqual({
      success: false,
      error: "El nombre es obligatorio",
    });
    expect(fake.rows.contact).toEqual([]);
  });

  it("los límites de longitud se explican en español", async () => {
    const fake = createFakeDb();
    const errorOf = async (input: Record<string, string>) => {
      const result = await createContact(web(fake), input);
      return result.success ? null : result.error;
    };

    expect(await errorOf({ name: "a".repeat(61) })).toBe(
      "El nombre admite hasta 60 caracteres"
    );
    expect(await errorOf({ name: "Ana", phone: "5".repeat(31) })).toBe(
      "El teléfono admite hasta 30 caracteres"
    );
    expect(await errorOf({ name: "Ana", note: "x".repeat(201) })).toBe(
      "La nota admite hasta 200 caracteres"
    );
    expect(fake.rows.contact).toEqual([]);
  });

  it("en la web rechaza un nombre que ya existe salvo mayúsculas, acentos o espacios", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "José  Pérez")] });

    expect(await createContact(web(fake), { name: "jose perez" })).toEqual({
      success: false,
      error: DUPLICATE,
    });
    expect(fake.rows.contact).toHaveLength(1);
  });

  it("la «ñ» distingue: «Pena» no es un duplicado de «Peña»", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "Peña")] });

    expect((await createContact(web(fake), { name: "Pena" })).success).toBe(true);
    expect(await createContact(web(fake), { name: "PEÑA" })).toEqual({
      success: false,
      error: DUPLICATE,
    });
    expect(fake.rows.contact).toHaveLength(2);
  });

  it("el mismo nombre en OTRO usuario no cuenta como repetido", async () => {
    const fake = createFakeDb({
      contact: [contact("ajeno", "Ana", { userId: "u2" })],
    });

    const result = await createContact(web(fake), { name: "Ana" });

    expect(result.success).toBe(true);
    expect(fake.rows.contact).toHaveLength(2);
  });

  it("con id de cliente (móvil) no deduplica y respeta ese id", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "Ana")] });

    const result = await createContact(
      // Dentro de la transacción del push, como llega de verdad.
      { db: fake.tx, userId: "u1" },
      { name: "Ana" },
      { id: "movil-ana-0001" }
    );

    expect(result).toEqual({
      success: true,
      data: { id: "movil-ana-0001", name: "Ana" },
    });
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c1", "movil-ana-0001"]);
  });
});

describe("updateContact", () => {
  it("es parcial: lo que no viene se conserva; \"\" y null borran el dato", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana", { phone: "111", note: "vecina" })],
    });

    // Un cliente que solo conoce el nombre no pisa teléfono ni nota.
    expect(
      await updateContact(web(fake), { id: "c1", name: "Ana María" })
    ).toEqual({ success: true, data: { id: "c1" } });
    expect(row(fake, "contact", "c1")).toMatchObject({
      name: "Ana María",
      phone: "111",
      note: "vecina",
    });

    await updateContact(web(fake), { id: "c1", name: "Ana María", phone: "" });
    expect(row(fake, "contact", "c1")).toMatchObject({
      phone: null,
      note: "vecina",
    });

    await updateContact(web(fake), {
      id: "c1",
      name: "Ana María",
      phone: " 222 ",
      note: null,
    });
    expect(row(fake, "contact", "c1")).toMatchObject({
      phone: "222",
      note: null,
    });
  });

  it("rechaza renombrarlo al nombre de otro contacto", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana"), contact("c2", "Berta")],
    });

    expect(await updateContact(web(fake), { id: "c2", name: " ANA " })).toEqual({
      success: false,
      error: DUPLICATE,
    });
    expect(row(fake, "contact", "c2")).toMatchObject({ name: "Berta" });
  });

  it("deja corregir mayúsculas y acentos aunque ya comparta nombre con otro", async () => {
    // Duplicados anteriores a la regla: editar uno no obliga a fusionar antes.
    const fake = createFakeDb({
      contact: [contact("c1", "jose"), contact("c2", "Jose")],
    });

    const result = await updateContact(web(fake), {
      id: "c1",
      name: "José",
      phone: "555",
    });

    expect(result.success).toBe(true);
    expect(row(fake, "contact", "c1")).toMatchObject({ name: "José", phone: "555" });
  });

  it("un contacto de otro usuario es como si no existiera", async () => {
    const fake = createFakeDb({
      contact: [contact("ajeno", "Ana", { userId: "u2" })],
    });

    expect(await updateContact(web(fake), { id: "ajeno", name: "Robado" })).toEqual({
      success: false,
      error: NOT_FOUND,
    });
    expect(row(fake, "contact", "ajeno")).toMatchObject({ name: "Ana" });
  });
});

describe("deleteContact", () => {
  it("se bloquea si tiene deudas, aunque ya estén saldadas", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana")],
      debt: [debt("d1", "c1", { status: "PAID" })],
      paymentPlan: [plan("p1", "c1")],
    });

    expect(await deleteContact(web(fake), "c1")).toEqual({
      success: false,
      error: hasDebts("1 deuda registrada"),
    });
    // La comprobación va DENTRO de la transacción (con el contacto ya
    // bloqueado) y al abortar se deshace hasta el bloqueo.
    expect(fake.writes).toEqual([]);
    expect(fake.rows.contact).toHaveLength(1);
    expect(row(fake, "paymentPlan", "p1")).toMatchObject({ contactId: "c1" });
  });

  it("el aviso cuenta las deudas", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana")],
      debt: [debt("d1", "c1"), debt("d2", "c1"), debt("d-ajena", "c1", { userId: "u2" })],
    });

    expect(await deleteContact(web(fake), "c1")).toEqual({
      success: false,
      error: hasDebts("2 deudas registradas"),
    });
  });

  it("sin deudas: deja sus planes sin contacto, lo borra y anota la lápida", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana"), contact("c2", "Berta")],
      paymentPlan: [plan("p1", "c1"), plan("p2", "c1"), plan("p-otro", "c2")],
    });
    const before = row(fake, "paymentPlan", "p1")!.updatedAt;

    const result = await deleteContact(web(fake), "c1");

    expect(result).toEqual({ success: true, data: { id: "c1" } });
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c2"]);
    expect(row(fake, "paymentPlan", "p1")).toMatchObject({ contactId: null });
    expect(row(fake, "paymentPlan", "p2")).toMatchObject({ contactId: null });
    expect(row(fake, "paymentPlan", "p-otro")).toMatchObject({ contactId: "c2" });
    // El plan se reescribe ANTES del borrado: es lo que mueve `updatedAt` y
    // hace que el pull del móvil lo entregue (el SET NULL de la FK no lo hace).
    expect(row(fake, "paymentPlan", "p1")!.updatedAt).not.toEqual(before);
    expect(fake.writes).toEqual([
      "contact.updateMany", // el bloqueo de la fila (lockContacts)
      "paymentPlan.updateMany",
      "invoice.updateMany",
      "contact.delete",
      "syncTombstone.create",
    ]);
    expect(fake.rows.syncTombstone).toMatchObject([
      { userId: "u1", collection: "contact", rowId: "c1" },
    ]);
  });

  it("funciona dentro de la transacción del push móvil", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "Ana")] });

    const result = await deleteContact({ db: fake.tx, userId: "u1" }, "c1");

    expect(result.success).toBe(true);
    expect(fake.rows.contact).toEqual([]);
    expect(fake.rows.syncTombstone).toHaveLength(1);
  });

  it("un contacto de otro usuario es como si no existiera", async () => {
    const fake = createFakeDb({
      contact: [contact("ajeno", "Ana", { userId: "u2" })],
      paymentPlan: [plan("p-ajeno", "ajeno", { userId: "u2" })],
    });

    expect(await deleteContact(web(fake), "ajeno")).toEqual({
      success: false,
      error: NOT_FOUND,
    });
    expect(fake.rows.contact).toHaveLength(1);
    expect(row(fake, "paymentPlan", "p-ajeno")).toMatchObject({ contactId: "ajeno" });
  });

  it("si aparece una deuda justo antes del borrado, se deshace todo", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "Ana")],
      paymentPlan: [plan("p1", "c1")],
    });
    // Carrera: otra petición crea la deuda tras el recuento (el bloqueo de
    // la fila no frena inserciones con FK) y el DELETE choca con la FK.
    fake.hooks.beforeWrite = (operation) => {
      if (operation === "contact.delete") fake.rows.debt.push(debt("d-nueva", "c1"));
    };

    expect(await deleteContact(web(fake), "c1")).toEqual({
      success: false,
      error: hasDebts("deudas registradas"),
    });
    expect(fake.rows.contact).toHaveLength(1);
    expect(row(fake, "paymentPlan", "p1")).toMatchObject({ contactId: "c1" });
    expect(fake.rows.syncTombstone).toEqual([]);
  });
});

describe("mergeContacts", () => {
  it("pasa deudas y planes al destino, borra el origen y anota su lápida", async () => {
    const fake = createFakeDb({
      contact: [contact("origen", "ana"), contact("destino", "Ana")],
      debt: [debt("d1", "origen"), debt("d-destino", "destino")],
      paymentPlan: [
        plan("p-propio", "origen"),
        // Cuelga de una deuda del origen y no tiene contacto propio.
        plan("p-de-deuda", null, { debtId: "d1" }),
        plan("p-destino", "destino"),
      ],
    });
    const before = {
      debt: row(fake, "debt", "d1")!.updatedAt,
      plan: row(fake, "paymentPlan", "p-propio")!.updatedAt,
    };

    const result = await mergeContacts(web(fake), {
      sourceId: "origen",
      targetId: "destino",
    });

    expect(result).toEqual({
      success: true,
      // Solo cuenta lo que cambia de contacto: el plan que cuelga de la deuda
      // no tiene contacto propio y no se toca.
      data: { id: "destino", sourceId: "origen", movedDebts: 1, movedPlans: 1 },
    });
    // Lo movido lleva `updatedAt` nuevo: sin él el pull móvil no lo entrega.
    expect(row(fake, "debt", "d1")!.updatedAt).not.toEqual(before.debt);
    expect(row(fake, "paymentPlan", "p-propio")!.updatedAt).not.toEqual(
      before.plan
    );
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["destino"]);
    expect(row(fake, "debt", "d1")).toMatchObject({ contactId: "destino" });
    expect(row(fake, "paymentPlan", "p-propio")).toMatchObject({ contactId: "destino" });
    // Sigue sin contacto propio: lo hereda de su deuda, que ya es del destino.
    expect(row(fake, "paymentPlan", "p-de-deuda")).toMatchObject({
      contactId: null,
      debtId: "d1",
    });
    expect(fake.rows.syncTombstone).toMatchObject([
      { userId: "u1", collection: "contact", rowId: "origen" },
    ]);
    // Todo movido antes de borrar: la FK Restrict de las deudas no salta.
    expect(fake.writes).toEqual([
      "contact.updateMany", // bloqueo del destino…
      "contact.updateMany", // …y del origen (ids ordenados)
      "debt.updateMany",
      "paymentPlan.updateMany",
      "invoice.updateMany",
      "contact.update",
      "contact.delete",
      "syncTombstone.create",
    ]);
  });

  it("el destino conserva sus datos y solo hereda los que le faltan", async () => {
    const fake = createFakeDb({
      contact: [
        contact("origen", "ana", { phone: "222", note: "vecina del 4.º" }),
        contact("destino", "Ana", { phone: "111" }),
      ],
    });

    await mergeContacts(web(fake), { sourceId: "origen", targetId: "destino" });

    expect(row(fake, "contact", "destino")).toMatchObject({
      name: "Ana",
      phone: "111",
      note: "vecina del 4.º",
    });
  });

  it("con teléfono y nota en los dos: manda el teléfono del destino y se juntan las notas", async () => {
    const fake = createFakeDb({
      contact: [
        contact("origen", "ana", { phone: "222", note: "otra" }),
        contact("destino", "Ana", { phone: "111", note: "propia" }),
      ],
    });

    await mergeContacts(web(fake), { sourceId: "origen", targetId: "destino" });

    expect(row(fake, "contact", "destino")).toMatchObject({
      phone: "111",
      note: "propia · otra",
    });
  });

  it("rechaza fusionar un contacto consigo mismo", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "Ana")] });

    expect(
      await mergeContacts(web(fake), { sourceId: "c1", targetId: "c1" })
    ).toEqual({ success: false, error: "Elige dos contactos distintos" });
    expect(fake.rows.contact).toHaveLength(1);
  });

  it("rechaza un origen o un destino de otro usuario sin mover nada", async () => {
    const fake = createFakeDb({
      contact: [contact("mio", "Ana"), contact("ajeno", "Ana", { userId: "u2" })],
      debt: [debt("d-mia", "mio"), debt("d-ajena", "ajeno", { userId: "u2" })],
    });

    for (const input of [
      { sourceId: "ajeno", targetId: "mio" },
      { sourceId: "mio", targetId: "ajeno" },
    ]) {
      expect(await mergeContacts(web(fake), input)).toEqual({
        success: false,
        error: NOT_FOUND,
      });
    }
    // Por la web el rechazo deshace también el bloqueo ya tomado.
    expect(fake.writes).toEqual([]);
    expect(fake.rows.contact).toHaveLength(2);
    expect(row(fake, "debt", "d-mia")).toMatchObject({ contactId: "mio" });
    expect(row(fake, "debt", "d-ajena")).toMatchObject({ contactId: "ajeno" });
  });

  it("un fallo a mitad no deja nada movido", async () => {
    const fake = createFakeDb({
      contact: [contact("origen", "ana"), contact("destino", "Ana")],
      debt: [debt("d1", "origen")],
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    fake.hooks.beforeWrite = (operation) => {
      if (operation === "contact.delete") throw new Error("conexión perdida");
    };

    expect(
      await mergeContacts(web(fake), { sourceId: "origen", targetId: "destino" })
    ).toMatchObject({
      success: false,
      error: "No se pudieron fusionar los contactos",
    });
    expect(fake.rows.contact).toHaveLength(2);
    expect(row(fake, "debt", "d1")).toMatchObject({ contactId: "origen" });
    expect(fake.rows.syncTombstone).toEqual([]);
  });

  it("si al origen le aparece una deuda mientras se fusiona, pide reintentar", async () => {
    const fake = createFakeDb({
      contact: [contact("origen", "ana"), contact("destino", "Ana")],
    });
    // Carrera: la deuda entra después de mover las que había.
    fake.hooks.beforeWrite = (operation) => {
      if (operation === "contact.delete") {
        fake.rows.debt.push(debt("d-nueva", "origen"));
      }
    };

    expect(
      await mergeContacts(web(fake), { sourceId: "origen", targetId: "destino" })
    ).toEqual({
      success: false,
      error: "El contacto cambió mientras se fusionaba; inténtalo de nuevo",
    });
    expect(fake.rows.contact).toHaveLength(2);
  });
});

describe("contactIdForName", () => {
  // Siempre dentro de una transacción (la de createDebt / createPlan).
  const tx = (fake: FakeDb) =>
    fake.tx as Parameters<typeof contactIdForName>[0];

  it("sin id de cliente (web) reutiliza el contacto que ya se llama así", async () => {
    const fake = createFakeDb({
      contact: [contact("c1", "José Pérez"), contact("ajeno", "Otro", { userId: "u2" })],
    });

    expect(await contactIdForName(tx(fake), "u1", "  jose   perez")).toBe("c1");
    expect(fake.writes).toEqual([]);
  });

  it("sin id de cliente crea el contacto si el nombre es nuevo", async () => {
    const fake = createFakeDb({
      // El de otro usuario no se reutiliza.
      contact: [contact("ajeno", "Ana", { userId: "u2" })],
    });

    const id = await contactIdForName(tx(fake), "u1", "Ana");

    expect(id).not.toBe("ajeno");
    expect(row(fake, "contact", id)).toMatchObject({ name: "Ana", userId: "u1" });
  });

  it("con id de cliente (móvil) crea SIEMPRE con ese id, aunque el nombre exista", async () => {
    const fake = createFakeDb({ contact: [contact("c1", "Ana")] });

    expect(await contactIdForName(tx(fake), "u1", "Ana", "movil-ana-0001")).toBe(
      "movil-ana-0001"
    );
    expect(fake.rows.contact.map((c) => c.id)).toEqual(["c1", "movil-ana-0001"]);
  });
});
