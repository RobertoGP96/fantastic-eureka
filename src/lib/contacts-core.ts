// Lógica pura de contactos: nombre comparable (para detectar duplicados; la
// BD no tiene unicidad por nombre) y resumen por contacto a partir de sus
// deudas y mensualidades, agregando en memoria lo que traen unas consultas
// fijas — nunca una consulta por contacto.
// Sin Prisma ni React — se testea en contacts-core.test.ts.

import { pendingByCurrency } from "@/lib/debts-core";
import { normalizeText } from "@/lib/format";

// Marcador de uso privado para salvar la «ñ» de normalizeText, que quita TODOS
// los diacríticos: en español es una letra distinta y «Peña» no es «Pena».
const ENYE = "";

/**
 * Nombre comparable: normalizeText (format.ts) + espacios colapsados + trim.
 * Ignora mayúsculas y acentos, pero conserva la «ñ».
 */
export function normalizeContactName(name: string): string {
  return normalizeText(name.normalize("NFC").replace(/ñ/gi, ENYE))
    .replaceAll(ENYE, "ñ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ContactDebtInput {
  contactId: string;
  direction: string;
  status: string;
  currencyId: string;
  totalMinor: number;
  paidMinor: number;
  createdAt: Date;
  lastPaidAt: Date | null;
}

export interface ContactPlanInput {
  /** Contacto efectivo: el del plan o el de su deuda. */
  contactId: string | null;
  kind: string;
  active: boolean;
  amountMinor: number;
  frequency: string;
  currencyId: string;
  nextDueAt: Date | null;
  createdAt: Date;
}

export interface ContactSummary {
  openDebts: number;
  closedDebts: number;
  activePlans: number;
  /** Pendiente de deudas ABIERTAS por moneda, de mayor a menor. */
  receivable: { currencyId: string; amountMinor: number }[];
  payable: { currencyId: string; amountMinor: number }[];
  nextDueAt: Date | null;
  lastActivityAt: Date | null;
}

/** Resumen de un contacto sin deudas ni mensualidades (objeto NUEVO cada vez). */
export function emptyContactSummary(): ContactSummary {
  return {
    openDebts: 0,
    closedDebts: 0,
    activePlans: 0,
    receivable: [],
    payable: [],
    nextDueAt: null,
    lastActivityAt: null,
  };
}

const later = (current: Date | null, candidate: Date | null): Date | null =>
  candidate && (!current || candidate.getTime() > current.getTime())
    ? candidate
    : current;

const earlier = (current: Date | null, candidate: Date | null): Date | null =>
  candidate && (!current || candidate.getTime() < current.getTime())
    ? candidate
    : current;

/**
 * Resumen por contacto. Solo aparecen los contactos con alguna deuda o
 * mensualidad; para el resto, quien pinta usa `emptyContactSummary()`.
 *
 *  · `receivable`/`payable`: pendiente (total − abonado) de las deudas
 *    ABIERTAS; una saldada o cancelada ya no se cobra ni se paga.
 *  · `closedDebts`: todo lo que no está abierto (saldadas y canceladas).
 *  · `activePlans` y `nextDueAt` (el vencimiento más cercano) salen solo de
 *    los planes activos; un plan sin contacto efectivo se ignora.
 *  · `lastActivityAt`: lo más reciente entre el alta de sus deudas, su último
 *    abono y el alta de sus planes (activos o no).
 */
export function summarizeContacts(
  debts: readonly ContactDebtInput[],
  plans: readonly ContactPlanInput[]
): Map<string, ContactSummary> {
  const summaries = new Map<string, ContactSummary>();
  const summaryOf = (contactId: string): ContactSummary => {
    let summary = summaries.get(contactId);
    if (!summary) {
      summary = emptyContactSummary();
      summaries.set(contactId, summary);
    }
    return summary;
  };

  // Deudas abiertas de cada contacto, para agruparlas por moneda al final con
  // la misma regla que el resto de vistas (pendingByCurrency).
  const openByContact = new Map<
    string,
    { direction: string; currencyId: string; remainingMinor: number }[]
  >();

  for (const debt of debts) {
    const summary = summaryOf(debt.contactId);
    summary.lastActivityAt = later(
      later(summary.lastActivityAt, debt.createdAt),
      debt.lastPaidAt
    );

    if (debt.status !== "OPEN") {
      summary.closedDebts += 1;
      continue;
    }
    summary.openDebts += 1;
    const open = openByContact.get(debt.contactId) ?? [];
    open.push({
      direction: debt.direction,
      currencyId: debt.currencyId,
      remainingMinor: debt.totalMinor - debt.paidMinor,
    });
    openByContact.set(debt.contactId, open);
  }

  for (const [contactId, open] of openByContact) {
    const summary = summaryOf(contactId);
    summary.receivable = pendingByCurrency(open, "RECEIVABLE");
    summary.payable = pendingByCurrency(open, "PAYABLE");
  }

  for (const plan of plans) {
    if (!plan.contactId) continue;
    const summary = summaryOf(plan.contactId);
    summary.lastActivityAt = later(summary.lastActivityAt, plan.createdAt);
    if (!plan.active) continue;
    summary.activePlans += 1;
    summary.nextDueAt = earlier(summary.nextDueAt, plan.nextDueAt);
  }

  return summaries;
}

/**
 * Grupos (≥ 2 ids) de contactos cuyo nombre normalizado coincide: mismo
 * nombre salvo mayúsculas, acentos o espacios. Los grupos salen en el orden
 * en que aparece su primer contacto y los ids en el orden recibido.
 */
export function duplicateNameGroups(
  contacts: readonly { id: string; name: string }[]
): string[][] {
  const byName = new Map<string, string[]>();
  for (const contact of contacts) {
    const key = normalizeContactName(contact.name);
    const ids = byName.get(key);
    if (ids) ids.push(contact.id);
    else byName.set(key, [contact.id]);
  }
  return [...byName.values()].filter((ids) => ids.length >= 2);
}
