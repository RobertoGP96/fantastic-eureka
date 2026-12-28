import type { Frequency } from "@/lib/domain";

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Próxima fecha de vencimiento a partir de la cuota actual.
 * MONTHLY respeta dayOfMonth con clamp al último día del mes (31 → 28/29 feb),
 * por eso el día objetivo se guarda en el plan y no se deriva de la cuota.
 * Devuelve null para frecuencia ONCE.
 */
export function nextDueDate(
  current: Date,
  frequency: Frequency,
  dayOfMonth?: number | null
): Date | null {
  switch (frequency) {
    case "ONCE":
      return null;
    case "WEEKLY": {
      const next = new Date(current);
      next.setDate(next.getDate() + 7);
      return next;
    }
    case "BIWEEKLY": {
      const next = new Date(current);
      next.setDate(next.getDate() + 14);
      return next;
    }
    case "MONTHLY": {
      const month = current.getMonth() + 1;
      const targetYear = current.getFullYear() + Math.floor(month / 12);
      const targetMonth = month % 12;
      const day = Math.min(
        dayOfMonth ?? current.getDate(),
        daysInMonth(targetYear, targetMonth)
      );
      const next = new Date(current);
      // setFullYear fija año/mes/día de una vez: sin desbordes intermedios.
      next.setFullYear(targetYear, targetMonth, day);
      return next;
    }
  }
}

/**
 * Fecha LOCAL en formato `YYYY-MM-DD` (el de `<input type="date">`).
 * NO usar `toISOString().slice(0, 10)`: eso da la fecha UTC y, de noche en
 * zonas al oeste de Greenwich, ya es «mañana».
 */
export function toLocalDateISO(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Valor de un `<input type="date">` → mediodía local de ese día. */
export function dateInputToDate(value: string): Date | undefined {
  return value ? new Date(`${value}T12:00:00`) : undefined;
}

/** Último instante del día local de `date` (para límites inclusivos por día). */
export function endOfLocalDay(date: Date): Date {
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end;
}

/**
 * Próximas fechas de cuota a partir de `from` (excluida), con la misma regla
 * que `nextDueDate`/advancePlan; se detiene en `until` (inclusive por día) o
 * en `max`. Solo hay UNA cuota materializada por plan: esto proyecta las
 * siguientes sin escribir nada. ONCE (o una frecuencia desconocida) → `[]`.
 *
 * `dayOfMonth` es el día objetivo guardado en el plan: sin él, tras un clamp
 * de fin de mes (31 → 28 feb) las cuotas siguientes se quedarían en el 28.
 */
export function projectDueDates(
  from: Date,
  frequency: string,
  dayOfMonth: number | null,
  opts: { until?: Date | null; max: number }
): Date[] {
  // Mismo límite que advancePlan: `until` cuenta hasta el final de su día
  // local (las fechas se guardan a «mediodía local» y esa hora baila en UTC).
  const limit = opts.until ? endOfLocalDay(opts.until).getTime() : null;
  // Sin `until` solo `max` detiene el bucle: con un tope no finito una
  // mensualidad sin fecha de fin no terminaría nunca.
  if (limit === null && !Number.isFinite(opts.max)) return [];

  const dates: Date[] = [];
  let current = from;
  while (dates.length < opts.max) {
    const next = nextDueDate(current, frequency as Frequency, dayOfMonth);
    if (!next || (limit !== null && next.getTime() > limit)) break;
    dates.push(next);
    current = next;
  }
  return dates;
}

/** Días (con signo) desde hoy hasta dueAt comparando fechas locales. */
export function daysUntil(dueAt: Date, now: Date = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(dueAt.getFullYear(), dueAt.getMonth(), dueAt.getDate());
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export function isOverdue(dueAt: Date, now: Date = new Date()): boolean {
  return daysUntil(dueAt, now) < 0;
}

/** Etiqueta humana del vencimiento: "Vencida hace 3 días", "Hoy", "En 5 días". */
export function dueLabel(dueAt: Date, now: Date = new Date()): string {
  const days = daysUntil(dueAt, now);
  if (days < -1) return `Vencida hace ${-days} días`;
  if (days === -1) return "Vencida ayer";
  if (days === 0) return "Vence hoy";
  if (days === 1) return "Vence mañana";
  return `En ${days} días`;
}
