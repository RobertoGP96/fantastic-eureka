// Lógica pura de mensualidades (planes de cuotas): equivalencia mensual entre
// frecuencias, urgencia de vencimiento, compromiso por moneda, contacto
// efectivo de un plan y destino de sus cuotas.
// Sin Prisma ni React — se testea en plans-core.test.ts.

import type { Frequency, PlanKind } from "@/lib/domain";

/** Repeticiones al año de cada frecuencia. ONCE no es recurrente. */
const PER_YEAR: Record<Frequency, number> = {
  ONCE: 0,
  WEEKLY: 52,
  BIWEEKLY: 26,
  MONTHLY: 12,
};

/**
 * Equivalente mensual de una cuota: permite sumar en una sola cifra
 * mensualidades de distinta frecuencia. Las de frecuencia única no son un
 * compromiso recurrente, así que aportan 0.
 */
export function monthlyEquivalentMinor(
  amountMinor: number,
  frequency: string
): number {
  const perYear = PER_YEAR[frequency as Frequency] ?? 0;
  if (perYear === 0) return 0;
  return Math.round((amountMinor * perYear) / 12);
}

export type DueTone = "danger" | "warn" | "neutral";

/**
 * Tono del badge de vencimiento (vencida → danger, hoy/mañana → warn).
 * Centraliza el ternario que antes se repetía en cada vista.
 */
export function dueTone(days: number): DueTone {
  if (days < 0) return "danger";
  if (days <= 1) return "warn";
  return "neutral";
}

export interface InstallmentLike {
  dueAt: Date;
  status: string;
}

/** Cuota pendiente más próxima, o null si no queda ninguna. */
export function nextPending<T extends InstallmentLike>(
  installments: readonly T[]
): T | null {
  let best: T | null = null;
  for (const inst of installments) {
    if (inst.status !== "PENDING") continue;
    if (!best || inst.dueAt.getTime() < best.dueAt.getTime()) best = inst;
  }
  return best;
}

export interface PlanLike {
  active: boolean;
  amountMinor: number;
  frequency: string;
  currencyId: string;
}

/**
 * Compromiso mensual por moneda: suma el equivalente mensual de los planes
 * activos y recurrentes, de mayor a menor importe.
 */
export function monthlyCommitmentByCurrency(
  plans: readonly PlanLike[]
): { currencyId: string; amountMinor: number }[] {
  const totals = new Map<string, number>();
  for (const plan of plans) {
    if (!plan.active) continue;
    const monthly = monthlyEquivalentMinor(plan.amountMinor, plan.frequency);
    if (monthly === 0) continue;
    totals.set(plan.currencyId, (totals.get(plan.currencyId) ?? 0) + monthly);
  }
  return [...totals.entries()]
    .map(([currencyId, amountMinor]) => ({ currencyId, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

export interface UrgencySortable {
  nextDueAt: Date | null;
  description: string;
}

/**
 * Orden de la lista de mensualidades: primero las de vencimiento más
 * cercano (las vencidas quedan arriba por ser fechas pasadas), al final las
 * que ya no tienen cuota pendiente. Desempata por descripción.
 */
export function comparePlansByUrgency(
  a: UrgencySortable,
  b: UrgencySortable
): number {
  if (a.nextDueAt && b.nextDueAt) {
    const diff = a.nextDueAt.getTime() - b.nextDueAt.getTime();
    if (diff !== 0) return diff;
  } else if (a.nextDueAt !== b.nextDueAt) {
    return a.nextDueAt ? -1 : 1;
  }
  return a.description.localeCompare(b.description, "es");
}

/**
 * Nombre del contacto de un plan: el suyo o, si cuelga de una deuda, el de
 * esa deuda (un plan de deuda puede no llevar contacto propio). null = «Sin
 * contacto».
 */
export function planContactName(plan: {
  contact?: { name: string } | null;
  debt?: { contact: { name: string } } | null;
}): string | null {
  return plan.contact?.name ?? plan.debt?.contact.name ?? null;
}

/** Id del contacto efectivo de un plan, con la misma regla que el nombre. */
export function planContactId(plan: {
  contactId?: string | null;
  debt?: { contactId: string } | null;
}): string | null {
  return plan.contactId ?? plan.debt?.contactId ?? null;
}

/** Destino de una cuota: la deuda si el plan cuelga de una, si no la mensualidad. */
export function installmentHref(plan: {
  id: string;
  debtId: string | null;
}): string {
  return plan.debtId ? `/deudas/${plan.debtId}` : `/mensualidades/${plan.id}`;
}

/**
 * Próximos planes por urgencia: filtra por tipo (null = todos), descarta los
 * que no tienen cuota pendiente, ordena con comparePlansByUrgency y recorta.
 * No muta la lista recibida (suele venir de un loader con cache()).
 */
export function upcomingPlans<T extends UrgencySortable & { kind: string }>(
  plans: readonly T[],
  kind: PlanKind | null,
  limit: number
): T[] {
  return plans
    .filter(
      (plan) => plan.nextDueAt !== null && (kind === null || plan.kind === kind)
    )
    .sort(comparePlansByUrgency)
    .slice(0, Math.max(0, limit));
}
