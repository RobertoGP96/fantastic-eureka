// Servicio de contactos: las personas de las deudas y las mensualidades.
//
// Un contacto nace por alta directa (`createContact`) o al vuelo desde el
// formulario de una deuda o de una mensualidad, que mandan solo el nombre
// (`contactIdForName`, que llaman createDebt y createPlan).
//
// La BD NO tiene unicidad por nombre: un índice único exigiría una migración
// que fallaría con los duplicados que ya existen y convertiría en rechazo
// definitivo las altas offline del móvil. Los duplicados se evitan aquí
// comparando el nombre «comparable» (`normalizeContactName`: sin mayúsculas,
// acentos ni espacios de más) y los que ya hay se arreglan con
// `mergeContacts`.
//
// Los servicios devuelven, además de lo que ve el cliente web, los ids que
// la action necesita para revalidar rutas; la action los recorta.

import { Prisma } from "@prisma/client";
import { normalizeContactName } from "@/lib/contacts-core";
import {
  contactSchema,
  idSchema,
  mergeContactsSchema,
  updateContactSchema,
  type ActionResult,
} from "@/lib/schemas";
import { recordTombstone } from "@/lib/sync/tombstones";
import {
  clientIdOrUndefined,
  inTx,
  type CreateOptions,
  type Db,
  type ServiceContext,
  unexpectedFailure,
} from "./context";

const DUPLICATE_NAME = "Ya existe un contacto con ese nombre";
const NOT_FOUND = "Contacto no encontrado";
const HAS_DEBTS =
  "Este contacto tiene deudas: elimínalas o fusiónalo con otro contacto";

/**
 * Contacto del usuario con el mismo nombre comparable, o null. Se compara en
 * memoria sobre sus contactos (solo id y nombre): Postgres no quita acentos
 * sin una extensión y son un puñado de filas por usuario. El orden por id es
 * solo para que, si ya hay duplicados, se elija siempre el mismo.
 */
async function findContactByName(
  db: Db,
  userId: string,
  name: string,
  exceptId?: string
): Promise<{ id: string } | null> {
  const wanted = normalizeContactName(name);
  const contacts = await db.contact.findMany({
    where: { userId },
    select: { id: true, name: true },
    orderBy: { id: "asc" },
  });
  return (
    contacts.find(
      (contact) =>
        contact.id !== exceptId &&
        normalizeContactName(contact.name) === wanted
    ) ?? null
  );
}

/**
 * Deudas y mensualidades que muestran a este contacto. Una mensualidad lo
 * muestra si es suya o si cuelga de una deuda suya (su contacto efectivo es
 * el de la deuda).
 */
async function relatedIds(
  db: Db,
  userId: string,
  contactId: string
): Promise<{ debtIds: string[]; planIds: string[] }> {
  const [debts, plans] = await Promise.all([
    db.debt.findMany({ where: { contactId, userId }, select: { id: true } }),
    db.paymentPlan.findMany({
      where: { userId, OR: [{ contactId }, { debt: { contactId } }] },
      select: { id: true },
    }),
  ]);
  return {
    debtIds: debts.map((debt) => debt.id),
    planIds: plans.map((plan) => plan.id),
  };
}

/**
 * Contacto para una deuda o mensualidad que llega con el NOMBRE en vez del id
 * («+ Nuevo contacto» de sus formularios). Se llama dentro de la transacción
 * que crea la deuda o el plan, para no dejar contactos huérfanos si falla.
 *
 * En la web (sin id de cliente) reutiliza el contacto cuyo nombre comparable
 * coincide: el formulario de deuda abre por defecto en «+ Nuevo contacto» y
 * volver a teclear a la misma persona creaba un duplicado por deuda.
 *
 * Con id de cliente (push móvil) crea SIEMPRE: la app Android ya guardó el
 * contacto en su base local con ese id y lo espera de vuelta en el pull con
 * el mismo. Reutilizar otro le dejaría un contacto huérfano y la deuda
 * apuntando a un id que el teléfono no conoce.
 */
export async function contactIdForName(
  tx: Prisma.TransactionClient,
  userId: string,
  name: string,
  clientId?: string
): Promise<string> {
  if (clientId === undefined) {
    const existing = await findContactByName(tx, userId, name);
    if (existing) return existing.id;
  }
  const created = await tx.contact.create({
    data: { id: clientIdOrUndefined(clientId), name, userId },
  });
  return created.id;
}

export async function createContact(
  { db, userId }: ServiceContext,
  input: unknown,
  options: CreateOptions = {}
): Promise<ActionResult<{ id: string }>> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }
  const { name, phone, note } = parsed.data;

  try {
    // Nombre repetido: solo se rechaza en la web. Con id de cliente (push
    // móvil) el contacto YA existe en el teléfono con ese id; rechazarlo lo
    // dejaría allí sin fila en el servidor y sus deudas no entrarían nunca.
    // Los duplicados que lleguen por esa vía se fusionan después.
    if (
      options.id === undefined &&
      (await findContactByName(db, userId, name))
    ) {
      return { success: false, error: DUPLICATE_NAME };
    }

    const contact = await db.contact.create({
      data: {
        id: clientIdOrUndefined(options.id),
        name,
        phone: phone || null,
        note: note || null,
        userId,
      },
    });
    return { success: true, data: { id: contact.id } };
  } catch (error) {
    return unexpectedFailure("createContact", error, "No se pudo crear el contacto");
  }
}

/**
 * REEMPLAZA nombre, teléfono y nota: un teléfono o una nota vacíos (o que no
 * vengan) quedan sin dato. Así el formulario los borra con solo vaciarlos.
 */
export async function updateContact(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string; debtIds: string[]; planIds: string[] }>> {
  const parsed = updateContactSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }
  const { id, name, phone, note } = parsed.data;

  try {
    const contact = await db.contact.findFirst({ where: { id, userId } });
    if (!contact) return { success: false, error: NOT_FOUND };

    // Solo si el nombre comparable CAMBIA: quien ya comparte nombre con otro
    // (duplicados anteriores a esta regla) debe poder corregir mayúsculas o
    // acentos y editar teléfono y nota sin fusionar antes.
    if (
      normalizeContactName(name) !== normalizeContactName(contact.name) &&
      (await findContactByName(db, userId, name, contact.id))
    ) {
      return { success: false, error: DUPLICATE_NAME };
    }

    await db.contact.update({
      where: { id: contact.id, userId },
      data: { name, phone: phone || null, note: note || null },
    });

    const related = await relatedIds(db, userId, contact.id);
    return { success: true, data: { id: contact.id, ...related } };
  } catch (error) {
    return unexpectedFailure("updateContact", error, "No se pudo actualizar el contacto");
  }
}

// Eliminar un contacto solo quita a la persona. Con deudas (abiertas o
// cerradas) no se puede: Debt.contactId es obligatorio (FK Restrict) y
// borrarlas aquí se llevaría su historial de abonos; quien quiera limpiar un
// duplicado lo fusiona. Sus mensualidades sí sobreviven, «Sin contacto».
export async function deleteContact(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string; planIds: string[] }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };

  try {
    const contact = await db.contact.findFirst({
      where: { id: parsed.data, userId },
      include: { _count: { select: { debts: true } } },
    });
    if (!contact) return { success: false, error: NOT_FOUND };
    if (contact._count.debts > 0) return { success: false, error: HAS_DEBTS };

    const planIds = await inTx(db, async (tx) => {
      const plans = await tx.paymentPlan.findMany({
        where: { contactId: contact.id, userId },
        select: { id: true },
      });
      // La FK ya pondría null al borrar (SET NULL), pero eso no mueve
      // `updatedAt` y el pull del móvil no entregaría el cambio. El update
      // explícito sí: los planes llegan sin contacto en el MISMO pull que la
      // lápida y el teléfono los aplica antes de borrar el contacto.
      await tx.paymentPlan.updateMany({
        where: { contactId: contact.id, userId },
        data: { contactId: null },
      });
      await tx.contact.delete({ where: { id: contact.id, userId } });
      await recordTombstone(tx, userId, "contact", contact.id);
      return plans.map((plan) => plan.id);
    });

    return { success: true, data: { id: contact.id, planIds } };
  } catch (error) {
    // Una deuda creada para este contacto entre la comprobación y el borrado.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return { success: false, error: HAS_DEBTS };
    }
    return unexpectedFailure("deleteContact", error, "No se pudo eliminar el contacto");
  }
}

/**
 * Fusiona `sourceId` DENTRO de `targetId`: las deudas y mensualidades del
 * origen pasan al destino y el origen se borra. Es la salida para los
 * duplicados por nombre y para «eliminar» un contacto que tiene deudas.
 *
 * `data.id` es el destino; `debtIds`/`planIds` son las deudas y mensualidades
 * que cambian de contacto (para revalidar sus vistas).
 */
export async function mergeContacts(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<{ id: string; debtIds: string[]; planIds: string[] }>> {
  const parsed = mergeContactsSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Datos inválidos" };
  const { sourceId, targetId } = parsed.data;
  if (sourceId === targetId) {
    return { success: false, error: "Elige dos contactos distintos" };
  }

  try {
    const [source, target] = await Promise.all([
      db.contact.findFirst({ where: { id: sourceId, userId } }),
      db.contact.findFirst({ where: { id: targetId, userId } }),
    ]);
    if (!source || !target) return { success: false, error: NOT_FOUND };

    const moved = await inTx(db, async (tx) => {
      // Antes de mover: después las deudas ya no apuntan al origen.
      const related = await relatedIds(tx, userId, source.id);

      // updateMany explícitos (mueven `updatedAt`): el móvil recibe deudas y
      // planes ya apuntando al destino antes de aplicar la lápida del origen.
      // Un plan que cuelga de una deuda del origen sigue bien aunque no tenga
      // contacto propio: su contacto efectivo es el de la deuda, que se mueve.
      await tx.debt.updateMany({
        where: { contactId: source.id, userId },
        data: { contactId: target.id },
      });
      await tx.paymentPlan.updateMany({
        where: { contactId: source.id, userId },
        data: { contactId: target.id },
      });

      // El destino conserva sus datos; del origen solo hereda lo que le falta.
      const inherited = {
        ...(!target.phone && source.phone ? { phone: source.phone } : {}),
        ...(!target.note && source.note ? { note: source.note } : {}),
      };
      if (Object.keys(inherited).length > 0) {
        await tx.contact.update({
          where: { id: target.id, userId },
          data: inherited,
        });
      }

      await tx.contact.delete({ where: { id: source.id, userId } });
      await recordTombstone(tx, userId, "contact", source.id);
      return related;
    });

    return { success: true, data: { id: target.id, ...moved } };
  } catch (error) {
    return unexpectedFailure("mergeContacts", error, "No se pudo fusionar el contacto");
  }
}
