// Lógica pura de deudas: avance del abonado, pendiente por moneda, monto
// propuesto de una cuota y orden por urgencia. Antes vivía repetida (con
// pequeñas diferencias) en cada vista que pinta una deuda.
// Sin Prisma ni React — se testea en debts-core.test.ts.

import type { DebtDirection } from "@/lib/domain";

/** Suma de montos en unidades menores (abonos de una deuda, p. ej.). */
export function sumAmounts(rows: readonly { amountMinor: number }[]): number {
  let total = 0;
  for (const row of rows) total += row.amountMinor;
  return total;
}

export interface DebtProgress {
  paidMinor: number;
  remainingMinor: number;
  pct: number;
}

/**
 * Avance de una deuda. pct = min(100, round(paid / max(1,total) * 100));
 * remaining = total − paid. El `max(1, …)` evita dividir entre cero y el tope
 * de 100 cubre un sobrepago (el pendiente sí puede salir negativo: quien lo
 * pinta decide qué hacer con él).
 */
export function debtProgress(
  totalMinor: number,
  paidMinor: number
): DebtProgress {
  return {
    paidMinor,
    remainingMinor: totalMinor - paidMinor,
    pct: Math.min(100, Math.round((paidMinor / Math.max(1, totalMinor)) * 100)),
  };
}

/**
 * Texto exacto que fijan los tests E2E: «Abonado X de Y (N%)». Los montos
 * llegan ya formateados (fmtMinor) para no atar este módulo a la moneda.
 */
export function abonadoLabel(paid: string, total: string, pct: number): string {
  return `Abonado ${paid} de ${total} (${pct}%)`;
}

/**
 * Pendiente por moneda de una dirección, de mayor a menor (omite ≤ 0).
 * Una deuda sin pendiente (o sobrepagada) no aporta: restaría del total de
 * las demás. Las monedas NO se suman entre sí; a igual importe se conserva el
 * orden de aparición.
 */
export function pendingByCurrency(
  debts: readonly {
    direction: string;
    currencyId: string;
    remainingMinor: number;
  }[],
  direction: DebtDirection
): { currencyId: string; amountMinor: number }[] {
  const totals = new Map<string, number>();
  for (const debt of debts) {
    if (debt.direction !== direction || debt.remainingMinor <= 0) continue;
    totals.set(
      debt.currencyId,
      (totals.get(debt.currencyId) ?? 0) + debt.remainingMinor
    );
  }
  return [...totals.entries()]
    .map(([currencyId, amountMinor]) => ({ currencyId, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

/**
 * Monto propuesto al saldar una cuota: nunca más que lo pendiente de la deuda.
 * `null` = el plan no cuelga de una deuda (se propone la cuota tal cual). Un
 * pendiente negativo cuenta como 0: sin el suelo se proponía un monto negativo.
 */
export function settleDefaultMinor(
  installmentMinor: number,
  debtRemainingMinor: number | null
): number {
  if (debtRemainingMinor === null) return installmentMinor;
  return Math.min(installmentMinor, Math.max(debtRemainingMinor, 0));
}

/**
 * Orden de deudas abiertas: vencimiento más cercano primero (sin cuota al
 * final), luego mayor pendiente, luego nombre. Las vencidas quedan arriba por
 * ser fechas pasadas.
 */
export function compareDebtsByUrgency(
  a: { nextDueAt: Date | null; remainingMinor: number; contactName: string },
  b: { nextDueAt: Date | null; remainingMinor: number; contactName: string }
): number {
  if (a.nextDueAt && b.nextDueAt) {
    const diff = a.nextDueAt.getTime() - b.nextDueAt.getTime();
    if (diff !== 0) return diff;
  } else if (a.nextDueAt !== b.nextDueAt) {
    return a.nextDueAt ? -1 : 1;
  }
  if (a.remainingMinor !== b.remainingMinor) {
    return b.remainingMinor - a.remainingMinor;
  }
  return a.contactName.localeCompare(b.contactName, "es");
}
