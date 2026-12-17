// Lógica pura de las vistas de contactos (sin Prisma ni React; tests en
// contact-view.test.ts): filtro y orden de la lista, próxima cuota por
// contacto, nombres repetidos, búsqueda por las cifras del teléfono y los
// enlaces rápidos (llamar / WhatsApp).
//
// La identidad y la búsqueda por texto siguen en src/lib/contacts-core.ts;
// aquí va lo que solo usan estas dos pantallas.

import { filterContacts, normalizeContactName } from "@/lib/contacts-core";

// ── Filtro de la lista ───────────────────────────────────────────────────────

export type ContactFilter = "todos" | "cobrar" | "pagar";

/** `?ver=cobrar|pagar`; cualquier otra cosa (o nada) es «Todos». */
export function parseContactFilter(
  ver: string | string[] | undefined
): ContactFilter {
  return ver === "cobrar" || ver === "pagar" ? ver : "todos";
}

// ── Mensualidades por contacto ───────────────────────────────────────────────

export interface ContactPlanLike {
  contactId: string | null;
  /** Deuda de la que cuelga el plan: su contacto es el efectivo del plan. */
  debt: { contactId: string } | null;
  /** Fecha de su próxima cuota pendiente (null si no tiene ninguna). */
  nextDueAt: Date | null;
}

export interface ContactPlanSummary {
  activePlans: number;
  /** La cuota pendiente más cercana entre todas sus mensualidades. */
  nextDueAt: Date | null;
}

/**
 * Mensualidades ACTIVAS agrupadas por su contacto efectivo (el del plan o,
 * si cuelga de una deuda, el de la deuda). Un plan sin contacto no cuenta
 * para nadie. La entrada son solo planes activos: la consulta ya los filtra.
 */
export function contactPlanSummary(
  plans: readonly ContactPlanLike[]
): Map<string, ContactPlanSummary> {
  const byContact = new Map<string, ContactPlanSummary>();
  for (const plan of plans) {
    const contactId = plan.contactId ?? plan.debt?.contactId ?? null;
    if (!contactId) continue;
    const entry = byContact.get(contactId) ?? {
      activePlans: 0,
      nextDueAt: null,
    };
    entry.activePlans += 1;
    if (
      plan.nextDueAt &&
      (!entry.nextDueAt || plan.nextDueAt.getTime() < entry.nextDueAt.getTime())
    ) {
      entry.nextDueAt = plan.nextDueAt;
    }
    byContact.set(contactId, entry);
  }
  return byContact;
}

// ── Orden de la lista ────────────────────────────────────────────────────────

export interface ContactUrgency {
  name: string;
  /** ¿Tiene saldo pendiente en alguna dirección? */
  hasBalance: boolean;
  /**
   * El mayor pendiente, en unidades menores. Las monedas no se convierten
   * entre sí: solo desempata entre contactos con el mismo vencimiento.
   */
  largestPendingMinor: number;
  nextDueAt: Date | null;
}

/**
 * Orden de la lista: primero quien tiene algo pendiente o por vencer (la
 * cuota más cercana antes — las vencidas son fechas pasadas y quedan
 * arriba —, luego quien no tiene cuota, por mayor pendiente); el resto,
 * alfabético.
 */
export function compareContactsByUrgency(
  a: ContactUrgency,
  b: ContactUrgency
): number {
  const aPending = a.hasBalance || a.nextDueAt !== null;
  const bPending = b.hasBalance || b.nextDueAt !== null;
  if (aPending !== bPending) return aPending ? -1 : 1;

  if (aPending) {
    if (a.nextDueAt && b.nextDueAt) {
      const diff = a.nextDueAt.getTime() - b.nextDueAt.getTime();
      if (diff !== 0) return diff;
    } else if (a.nextDueAt !== b.nextDueAt) {
      return a.nextDueAt ? -1 : 1;
    }
    const diff = b.largestPendingMinor - a.largestPendingMinor;
    if (diff !== 0) return diff;
  }
  return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
}

// ── Nombres repetidos ────────────────────────────────────────────────────────

export interface DuplicateName {
  /** El primer contacto del grupo: su ficha es la que abre «Revisar». */
  id: string;
  name: string;
  /** Cuántos contactos comparten ese nombre (≥ 2). */
  count: number;
}

/**
 * Contactos que comparten nombre comparable (`normalizeContactName`), en
 * orden de aparición. La web no deja crearlos, pero existen: los antiguos
 * (cada deuda creaba su contacto) y los que entran desde el teléfono, que
 * nunca se deduplican. Se arreglan con «Fusionar».
 */
export function duplicateNames(
  contacts: readonly { id: string; name: string }[]
): DuplicateName[] {
  const groups = new Map<string, DuplicateName>();
  for (const contact of contacts) {
    const key = normalizeContactName(contact.name);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { id: contact.id, name: contact.name, count: 1 });
  }
  return [...groups.values()].filter((group) => group.count > 1);
}

// ── Teléfono ─────────────────────────────────────────────────────────────────

/** Solo los dígitos de un teléfono («+53 5 555-12 34» → «5355551234»). */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/** Enlace para llamar, o null si el teléfono no tiene ninguna cifra. */
export function telHref(phone: string): string | null {
  const digits = phoneDigits(phone);
  if (!digits) return null;
  // Solo se conserva un «+» inicial (prefijo internacional).
  return `tel:${phone.trim().startsWith("+") ? "+" : ""}${digits}`;
}

/**
 * Chat de WhatsApp con ese número, o null si no se puede construir. wa.me
 * solo admite cifras CON el prefijo del país, así que solo se ofrece cuando
 * el teléfono está guardado con «+»: un número local («5 555 0101») abriría
 * el chat de otra persona.
 */
export function whatsappHref(phone: string): string | null {
  const digits = phoneDigits(phone);
  if (!digits || !phone.trim().startsWith("+")) return null;
  return `https://wa.me/${digits}`;
}

/**
 * Búsqueda de la lista: la de siempre (`filterContacts`: nombre sin acentos
 * o teléfono sin espacios) y, además, un teléfono se encuentra tecleando
 * solo sus cifras aunque esté guardado con guiones, paréntesis o prefijo
 * («555-12-34» con «5551234», «+53 5 555 1234» con «555-1234»). Lo segundo
 * solo si lo tecleado PARECE un teléfono: «ana 2» no debe casar por el 2.
 */
export function searchContacts<
  T extends { id: string; name: string; phone?: string | null },
>(contacts: readonly T[], query: string): T[] {
  const byText = filterContacts(contacts, query);
  const wanted = query.trim();
  const digits = phoneDigits(wanted);
  if (!digits || !/^[\d\s()+.-]+$/.test(wanted)) return byText;

  const found = new Set(byText.map((contact) => contact.id));
  return [
    ...byText,
    ...contacts.filter(
      (contact) =>
        !found.has(contact.id) &&
        !!contact.phone &&
        phoneDigits(contact.phone).includes(digits)
    ),
  ];
}
