// Lógica pura del detalle de una mensualidad: qué cuotas vienen después de la
// pendiente, cuántas tendrá el plan en total y por qué terminó. El plan solo
// materializa UNA cuota a la vez (la siguiente nace al saldar u omitir la
// actual), así que todo lo demás se proyecta con la misma regla que
// advancePlan. Sin Prisma ni React — se testea en plan-detail.test.ts.

import { daysUntil, projectDueDates } from "@/lib/dates";

/**
 * Tope al contar las cuotas de un plan con fecha de fin: una mensualidad
 * semanal de diez años son 520. Por encima no se pinta «N de M».
 */
const MAX_COUNTED = 600;

export interface ScheduledInstallment {
  dueAt: Date;
  amountMinor: number;
}

/**
 * Cuotas previstas DESPUÉS de la pendiente (como mucho `max`). Vacío si el
 * plan está finalizado, no tiene cuota pendiente o es de frecuencia única.
 *
 * En un plan de deuda el calendario se acaba cuando la deuda queda saldada:
 * se reparte lo que quedará pendiente tras la cuota actual y la última cuota
 * sale recortada, igual que la genera advancePlan.
 */
export function upcomingSchedule(
  plan: {
    active: boolean;
    frequency: string;
    dayOfMonth: number | null;
    endAt: Date | null;
    amountMinor: number;
    pending: ScheduledInstallment | null;
    /** Pendiente de la deuda si el plan cuelga de una; null si no. */
    debtRemainingMinor: number | null;
  },
  max: number
): ScheduledInstallment[] {
  if (!plan.active || !plan.pending) return [];

  const dates = projectDueDates(
    plan.pending.dueAt,
    plan.frequency,
    plan.dayOfMonth,
    { until: plan.endAt, max }
  );
  if (plan.debtRemainingMinor === null) {
    return dates.map((dueAt) => ({ dueAt, amountMinor: plan.amountMinor }));
  }

  const schedule: ScheduledInstallment[] = [];
  let left = plan.debtRemainingMinor - plan.pending.amountMinor;
  for (const dueAt of dates) {
    if (left <= 0) break;
    const amountMinor = Math.min(plan.amountMinor, left);
    schedule.push({ dueAt, amountMinor });
    left -= amountMinor;
  }
  return schedule;
}

/**
 * Total de cuotas del plan de principio a fin (la primera + las que caben
 * hasta la fecha de fin), o null si no se puede saber: sin fecha de fin, plan
 * de deuda (termina al saldarse, no en una fecha) o un calendario desmedido.
 * Se cuenta desde la PRIMERA cuota y no desde la pendiente para que el total
 * no cambie al finalizar la mensualidad antes de tiempo.
 */
export function totalInstallments(plan: {
  frequency: string;
  dayOfMonth: number | null;
  endAt: Date | null;
  firstDueAt: Date | null;
  hasDebt: boolean;
}): number | null {
  if (!plan.endAt || !plan.firstDueAt || plan.hasDebt) return null;
  const rest = projectDueDates(
    plan.firstDueAt,
    plan.frequency,
    plan.dayOfMonth,
    { until: plan.endAt, max: MAX_COUNTED }
  );
  return rest.length >= MAX_COUNTED ? null : 1 + rest.length;
}

export type PlanEndReason = "debtSettled" | "once" | "endDate" | "manual";

/**
 * Por qué terminó una mensualidad. No se guarda: se deduce de lo que la
 * desactiva en plan-service —
 *  · la deuda quedó saldada (closeDebtPlans / advancePlan);
 *  · era de frecuencia única y su cuota ya se resolvió;
 *  · tras su última cuota generada ya no cabe otra antes de la fecha de fin;
 *  · si nada de eso se cumple en un plan SIN deuda, la finalizó el usuario
 *    (deactivatePlan es lo único que queda).
 * null si sigue activa o si no se puede saber: un plan de una deuda que hoy
 * está abierta pudo finalizarse a mano o al saldarse una deuda que después se
 * reabrió (al eliminar un abono), y nada los distingue.
 */
export function planEndReason(plan: {
  active: boolean;
  frequency: string;
  dayOfMonth: number | null;
  endAt: Date | null;
  /** Vencimiento de la última cuota generada (PaymentPlan.nextDueAt). */
  lastDueAt: Date;
  /** Estado de la deuda si el plan cuelga de una; null si no. */
  debtStatus: string | null;
}): PlanEndReason | null {
  if (plan.active) return null;
  if (plan.debtStatus === "PAID") return "debtSettled";
  if (plan.frequency === "ONCE") return "once";
  if (plan.endAt) {
    const more = projectDueDates(
      plan.lastDueAt,
      plan.frequency,
      plan.dayOfMonth,
      { until: plan.endAt, max: 1 }
    );
    if (more.length === 0) return "endDate";
  }
  return plan.debtStatus === null ? "manual" : null;
}

/**
 * Rótulo del KPI de la fecha de fin. «Termina» solo vale mientras la fecha
 * está por llegar en un plan activo: antes se leía «Termina» también con la
 * fecha pasada o con la mensualidad ya finalizada. «Terminó» exige que la
 * fecha haya pasado de verdad: una mensualidad que deja de generar cuotas
 * porque la siguiente ya no cabe antes del fin (o que se finalizó a mano)
 * tiene todavía la fecha por delante, y ahí es solo la que estaba prevista.
 */
export function endDateLabel(
  plan: { active: boolean; endAt: Date },
  now: Date = new Date()
): "Termina" | "Terminó" | "Fin previsto" {
  if (daysUntil(plan.endAt, now) < 0) return "Terminó";
  return plan.active ? "Termina" : "Fin previsto";
}
