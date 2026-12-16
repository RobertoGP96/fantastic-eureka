// Lógica pura de las vistas de contactos: filas de la lista (texto, tono,
// orden, filtro y búsqueda) y enlaces rápidos del teléfono.
// Sin Prisma ni React — se testea en contact-view.test.ts. Lo que depende de
// «hoy» se resuelve AQUÍ, llamado desde la página de servidor: la lista es un
// componente cliente y en el navegador la zona horaria puede dar otro día.

import type { TileTone } from "@/components/icon-tile";
import {
  emptyContactSummary,
  type ContactSummary,
} from "@/lib/contacts-core";
import { daysUntil, dueLabel } from "@/lib/dates";
import { fmtMinor, normalizeText, type DisplayCurrency } from "@/lib/format";
import { dueTone, type DueTone } from "@/lib/plans-core";

export type ContactFilter = "todos" | "cobrar" | "pagar";

/** ?ver=cobrar|pagar; cualquier otra cosa (o nada) es «Todos». */
export function parseContactFilter(
  ver: string | string[] | undefined
): ContactFilter {
  return ver === "cobrar" || ver === "pagar" ? ver : "todos";
}

/** Fila de la lista: solo texto y datos planos, serializable al cliente. */
export interface ContactListRow {
  id: string;
  name: string;
  phone: string | null;
  /** ok = me debe · accent = le debo · neutral = nada pendiente. */
  tone: TileTone;
  /** «2 deudas abiertas · 1 mensualidad» o «Sin nada pendiente». */
  summary: string;
  /** Pendiente por moneda ya formateado («12 500 CUP»), de mayor a menor. */
  receivable: string[];
  payable: string[];
  /** Cuota pendiente más cercana de sus mensualidades activas. */
  due: { label: string; tone: DueTone } | null;
}

/** Qué tiene abierto un contacto, en una línea. */
export function contactSummaryLine(
  summary: Pick<ContactSummary, "openDebts" | "activePlans">
): string {
  const parts: string[] = [];
  if (summary.openDebts > 0) {
    parts.push(
      summary.openDebts === 1
        ? "1 deuda abierta"
        : `${summary.openDebts} deudas abiertas`
    );
  }
  if (summary.activePlans > 0) {
    parts.push(
      summary.activePlans === 1
        ? "1 mensualidad"
        : `${summary.activePlans} mensualidades`
    );
  }
  return parts.length > 0 ? parts.join(" · ") : "Sin nada pendiente";
}

/**
 * Tono del avatar: verde si me debe, acento si le debo, neutro si no hay
 * nada pendiente. Con saldo en las dos direcciones manda lo que me debe.
 */
export function contactTone(
  summary: Pick<ContactSummary, "receivable" | "payable">
): TileTone {
  if (summary.receivable.length > 0) return "ok";
  if (summary.payable.length > 0) return "accent";
  return "neutral";
}

interface UrgencyKey {
  name: string;
  summary: ContactSummary;
}

const hasPending = (summary: ContactSummary): boolean =>
  summary.receivable.length > 0 ||
  summary.payable.length > 0 ||
  summary.nextDueAt !== null;

// Las monedas no se convierten entre sí: la cifra mayor en unidades menores
// solo desempata entre contactos con el mismo vencimiento (o sin ninguno).
const largestPending = (summary: ContactSummary): number =>
  Math.max(
    0,
    ...summary.receivable.map((total) => total.amountMinor),
    ...summary.payable.map((total) => total.amountMinor)
  );

/**
 * Orden de la lista: primero quien tiene algo pendiente o por vencer (cuota
 * más cercana antes — las vencidas son fechas pasadas y quedan arriba —,
 * luego mayor pendiente); el resto, alfabético.
 */
export function compareContactsByUrgency(a: UrgencyKey, b: UrgencyKey): number {
  const aPending = hasPending(a.summary);
  const bPending = hasPending(b.summary);
  if (aPending !== bPending) return aPending ? -1 : 1;

  if (aPending) {
    const aDue = a.summary.nextDueAt;
    const bDue = b.summary.nextDueAt;
    if (aDue && bDue) {
      const diff = aDue.getTime() - bDue.getTime();
      if (diff !== 0) return diff;
    } else if (aDue !== bDue) {
      return aDue ? -1 : 1;
    }
    const diff = largestPending(b.summary) - largestPending(a.summary);
    if (diff !== 0) return diff;
  }
  return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
}

/**
 * Filas de la lista ya ordenadas. `summaries` viene de summarizeContacts
 * (solo trae a quien tiene algo) y `currencies` son las de sus deudas.
 */
export function buildContactRows(
  contacts: readonly { id: string; name: string; phone: string | null }[],
  summaries: ReadonlyMap<string, ContactSummary>,
  currencies: ReadonlyMap<string, DisplayCurrency>,
  now: Date = new Date()
): ContactListRow[] {
  const format = (totals: ContactSummary["receivable"]): string[] =>
    totals.flatMap((total) => {
      const currency = currencies.get(total.currencyId);
      return currency ? [fmtMinor(total.amountMinor, currency)] : [];
    });

  return contacts
    .map((contact) => ({
      contact,
      name: contact.name,
      summary: summaries.get(contact.id) ?? emptyContactSummary(),
    }))
    .sort(compareContactsByUrgency)
    .map(({ contact, summary }) => ({
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      tone: contactTone(summary),
      summary: contactSummaryLine(summary),
      receivable: format(summary.receivable),
      payable: format(summary.payable),
      due: summary.nextDueAt
        ? {
            label: dueLabel(summary.nextDueAt, now),
            tone: dueTone(daysUntil(summary.nextDueAt, now)),
          }
        : null,
    }));
}

/** «Me deben» = con algo por cobrar; «Les debo» = con algo por pagar. */
export function filterContactRows(
  rows: readonly ContactListRow[],
  filter: ContactFilter
): ContactListRow[] {
  if (filter === "cobrar") return rows.filter((row) => row.receivable.length > 0);
  if (filter === "pagar") return rows.filter((row) => row.payable.length > 0);
  return [...rows];
}

/** Solo los dígitos de un teléfono («+53 5 555-12 34» → «5355551234»). */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * Búsqueda de la lista: por nombre (sin mayúsculas ni acentos) o por
 * teléfono. Un teléfono se encuentra también tecleando solo sus cifras,
 * aunque esté guardado con espacios, guiones o prefijo.
 */
export function contactMatchesQuery(
  contact: { name: string; phone: string | null },
  query: string
): boolean {
  const wanted = normalizeText(query).trim();
  if (!wanted) return true;
  if (normalizeText(contact.name).includes(wanted)) return true;
  if (!contact.phone) return false;
  if (normalizeText(contact.phone).includes(wanted)) return true;

  // Solo si lo tecleado parece un teléfono: «ana 2» no debe casar por el 2.
  const digits = phoneDigits(wanted);
  return (
    digits.length > 0 &&
    /^[\d\s()+.-]+$/.test(wanted) &&
    phoneDigits(contact.phone).includes(digits)
  );
}

/** Enlace para llamar, o null si el teléfono no tiene ninguna cifra. */
export function telHref(phone: string): string | null {
  const digits = phoneDigits(phone);
  if (!digits) return null;
  return `tel:${phone.trim().startsWith("+") ? "+" : ""}${digits}`;
}

/**
 * Chat de WhatsApp con ese número (wa.me solo admite cifras, con el prefijo
 * del país y sin «+»), o null si el teléfono no tiene ninguna cifra.
 */
export function whatsappHref(phone: string): string | null {
  const digits = phoneDigits(phone);
  return digits ? `https://wa.me/${digits}` : null;
}

const NOTE_PREVIEW = 90;

/**
 * Subtítulo del detalle: teléfono y/o nota, con la nota recortada (entera va
 * en «Datos del contacto»). null si no hay ninguno de los dos.
 */
export function contactSubtitle(
  phone: string | null,
  note: string | null
): string | null {
  const text = note?.trim() ?? "";
  // Por puntos de código: cortar por unidades UTF-16 puede partir un emoji.
  const chars = Array.from(text);
  const preview =
    chars.length > NOTE_PREVIEW
      ? `${chars.slice(0, NOTE_PREVIEW).join("").trimEnd()}…`
      : text;
  const parts = [phone?.trim() ?? "", preview].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Nombres repetidos, para el aviso de duplicados de la lista. */
export function duplicateNames(
  groups: readonly (readonly string[])[],
  contacts: readonly { id: string; name: string }[]
): { id: string; name: string; count: number }[] {
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  return groups.flatMap((ids) => {
    const first = byId.get(ids[0]);
    return first ? [{ id: first.id, name: first.name, count: ids.length }] : [];
  });
}
