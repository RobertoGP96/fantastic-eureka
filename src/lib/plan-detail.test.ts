import { describe, expect, it } from "vitest";
import {
  endDateLabel,
  planEndReason,
  totalInstallments,
  upcomingSchedule,
} from "./plan-detail";

/** Fecha local a mediodía, como las guarda la app. */
const day = (year: number, month: number, date: number) =>
  new Date(year, month - 1, date, 12, 0);

const iso = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

describe("upcomingSchedule", () => {
  const monthly = {
    active: true,
    frequency: "MONTHLY",
    dayOfMonth: 15,
    endAt: null,
    amountMinor: 1000,
    pending: { dueAt: day(2026, 12, 15), amountMinor: 1000 },
    debtRemainingMinor: null,
  };

  it("proyecta las fechas DESPUÉS de la cuota pendiente con la cuota del plan", () => {
    const rows = upcomingSchedule(monthly, 3);
    expect(rows.map((row) => iso(row.dueAt))).toEqual([
      "2027-1-15",
      "2027-2-15",
      "2027-3-15",
    ]);
    expect(rows.every((row) => row.amountMinor === 1000)).toBe(true);
  });

  it("respeta el día objetivo tras un mes corto (31 → 28 feb → 31 mar)", () => {
    const rows = upcomingSchedule(
      {
        ...monthly,
        dayOfMonth: 31,
        pending: { dueAt: day(2027, 1, 31), amountMinor: 1000 },
      },
      2
    );
    expect(rows.map((row) => iso(row.dueAt))).toEqual([
      "2027-2-28",
      "2027-3-31",
    ]);
  });

  it("se detiene en la fecha de fin (inclusive)", () => {
    const rows = upcomingSchedule(
      { ...monthly, endAt: day(2027, 2, 15) },
      3
    );
    expect(rows.map((row) => iso(row.dueAt))).toEqual([
      "2027-1-15",
      "2027-2-15",
    ]);
  });

  it("semanal: de siete en siete días", () => {
    const rows = upcomingSchedule(
      { ...monthly, frequency: "WEEKLY", dayOfMonth: null },
      2
    );
    expect(rows.map((row) => iso(row.dueAt))).toEqual([
      "2026-12-22",
      "2026-12-29",
    ]);
  });

  it("vacío si está finalizada, no tiene cuota pendiente o es de frecuencia única", () => {
    expect(upcomingSchedule({ ...monthly, active: false }, 3)).toEqual([]);
    expect(upcomingSchedule({ ...monthly, pending: null }, 3)).toEqual([]);
    expect(upcomingSchedule({ ...monthly, frequency: "ONCE" }, 3)).toEqual([]);
  });

  it("plan de deuda: reparte lo que queda tras la cuota pendiente y recorta la última", () => {
    // Deuda con 2 400 pendientes y cuota de 1 000: tras la pendiente quedan
    // 1 400 → una cuota de 1 000 y otra de 400.
    const rows = upcomingSchedule({ ...monthly, debtRemainingMinor: 2400 }, 3);
    expect(rows.map((row) => row.amountMinor)).toEqual([1000, 400]);
    expect(rows.map((row) => iso(row.dueAt))).toEqual([
      "2027-1-15",
      "2027-2-15",
    ]);
  });

  it("plan de deuda: sin nada más que cobrar tras la pendiente no hay fechas", () => {
    expect(
      upcomingSchedule({ ...monthly, debtRemainingMinor: 1000 }, 3)
    ).toEqual([]);
    // Un abono libre dejó la deuda por debajo de la cuota pendiente.
    expect(
      upcomingSchedule({ ...monthly, debtRemainingMinor: 300 }, 3)
    ).toEqual([]);
  });
});

describe("totalInstallments", () => {
  const base = {
    frequency: "MONTHLY",
    dayOfMonth: 15,
    endAt: day(2027, 12, 15),
    firstDueAt: day(2027, 1, 15),
    hasDebt: false,
  };

  it("cuenta la primera cuota y las que caben hasta la fecha de fin", () => {
    expect(totalInstallments(base)).toBe(12);
  });

  it("la fecha de fin cuenta hasta el final de su día", () => {
    // Fin el 14: la cuota del 15 de diciembre ya no entra.
    expect(totalInstallments({ ...base, endAt: day(2027, 12, 14) })).toBe(11);
  });

  it("quincenal y semanal", () => {
    expect(
      totalInstallments({
        ...base,
        frequency: "BIWEEKLY",
        dayOfMonth: null,
        firstDueAt: day(2027, 1, 1),
        endAt: day(2027, 1, 29),
      })
    ).toBe(3);
    expect(
      totalInstallments({
        ...base,
        frequency: "WEEKLY",
        dayOfMonth: null,
        firstDueAt: day(2027, 1, 1),
        endAt: day(2027, 1, 29),
      })
    ).toBe(5);
  });

  it("frecuencia única con fecha de fin: una sola cuota", () => {
    expect(totalInstallments({ ...base, frequency: "ONCE" })).toBe(1);
  });

  it("null si no se puede saber: sin fin, sin cuotas o plan de deuda", () => {
    expect(totalInstallments({ ...base, endAt: null })).toBeNull();
    expect(totalInstallments({ ...base, firstDueAt: null })).toBeNull();
    expect(totalInstallments({ ...base, hasDebt: true })).toBeNull();
  });

  it("null si el calendario es desmedido", () => {
    expect(
      totalInstallments({
        ...base,
        frequency: "WEEKLY",
        dayOfMonth: null,
        endAt: day(2060, 1, 1),
      })
    ).toBeNull();
  });
});

describe("planEndReason", () => {
  const ended = {
    active: false,
    frequency: "MONTHLY",
    dayOfMonth: 15,
    endAt: null,
    lastDueAt: day(2026, 12, 15),
    debtStatus: null,
  };

  it("null mientras sigue activa", () => {
    expect(planEndReason({ ...ended, active: true })).toBeNull();
  });

  it("la deuda quedó saldada", () => {
    expect(planEndReason({ ...ended, debtStatus: "PAID" })).toBe("debtSettled");
    // Manda sobre lo demás: un plan único de una deuda saldada.
    expect(
      planEndReason({ ...ended, frequency: "ONCE", debtStatus: "PAID" })
    ).toBe("debtSettled");
  });

  it("frecuencia única", () => {
    expect(
      planEndReason({ ...ended, frequency: "ONCE", dayOfMonth: null })
    ).toBe("once");
  });

  it("llegó a su fecha de fin: tras la última cuota ya no cabe otra", () => {
    expect(planEndReason({ ...ended, endAt: day(2026, 12, 31) })).toBe(
      "endDate"
    );
    // La última cuota cae justo el día del fin.
    expect(planEndReason({ ...ended, endAt: day(2026, 12, 15) })).toBe(
      "endDate"
    );
  });

  it("a mano: plan sin deuda al que aún le cabían cuotas, o sin fin", () => {
    expect(planEndReason({ ...ended, endAt: day(2027, 6, 15) })).toBe("manual");
    expect(planEndReason(ended)).toBe("manual");
  });

  it("null si no se puede saber: plan de una deuda que hoy está abierta", () => {
    // Pudo finalizarse a mano o al saldarse una deuda que luego se reabrió.
    expect(planEndReason({ ...ended, debtStatus: "OPEN" })).toBeNull();
    expect(planEndReason({ ...ended, debtStatus: "CANCELLED" })).toBeNull();
    // Lo que sí se deduce sigue valiendo aunque cuelgue de una deuda.
    expect(
      planEndReason({ ...ended, frequency: "ONCE", debtStatus: "OPEN" })
    ).toBe("once");
    expect(
      planEndReason({
        ...ended,
        endAt: day(2026, 12, 31),
        debtStatus: "OPEN",
      })
    ).toBe("endDate");
  });
});

describe("endDateLabel", () => {
  const now = day(2026, 12, 16);

  it("«Termina» si está activa y la fecha no ha pasado", () => {
    expect(endDateLabel({ active: true, endAt: day(2027, 3, 1) }, now)).toBe(
      "Termina"
    );
    expect(endDateLabel({ active: true, endAt: now }, now)).toBe("Termina");
  });

  it("«Terminó» solo con la fecha ya pasada", () => {
    expect(endDateLabel({ active: true, endAt: day(2026, 12, 15) }, now)).toBe(
      "Terminó"
    );
    expect(endDateLabel({ active: false, endAt: day(2026, 12, 15) }, now)).toBe(
      "Terminó"
    );
  });

  it("«Fin previsto» si dejó de generar cuotas con la fecha aún por llegar", () => {
    // Finalizada a mano, por deuda saldada o porque la siguiente cuota ya no
    // cabía antes del fin: en los tres casos la fecha sigue en el futuro.
    expect(endDateLabel({ active: false, endAt: day(2027, 3, 1) }, now)).toBe(
      "Fin previsto"
    );
    expect(endDateLabel({ active: false, endAt: day(2026, 12, 31) }, now)).toBe(
      "Fin previsto"
    );
  });
});
