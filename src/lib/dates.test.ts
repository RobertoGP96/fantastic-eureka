import { describe, expect, it } from "vitest";
import {
  daysUntil,
  dueLabel,
  endOfLocalDay,
  isOverdue,
  nextDueDate,
  projectDueDates,
  toLocalDateISO,
} from "@/lib/dates";

describe("toLocalDateISO", () => {
  it("usa la fecha LOCAL, no la UTC", () => {
    // 23:30 local: al oeste de Greenwich toISOString() ya da el día
    // siguiente; la fecha del formulario debe seguir siendo la de hoy.
    expect(toLocalDateISO(new Date(2026, 10, 12, 23, 30))).toBe("2026-11-12");
    expect(toLocalDateISO(new Date(2026, 0, 5, 0, 5))).toBe("2026-01-05");
  });
});

describe("endOfLocalDay", () => {
  it("lleva la fecha al último instante de su día sin mutarla", () => {
    const noon = new Date(2026, 5, 15, 12, 0, 0);
    expect(endOfLocalDay(noon)).toEqual(new Date(2026, 5, 15, 23, 59, 59, 999));
    expect(noon.getHours()).toBe(12);
  });
});

describe("nextDueDate", () => {
  it("ONCE no genera siguiente", () => {
    expect(nextDueDate(new Date(2026, 0, 15), "ONCE")).toBeNull();
  });

  it("WEEKLY suma 7 días", () => {
    expect(nextDueDate(new Date(2026, 0, 28), "WEEKLY")).toEqual(
      new Date(2026, 1, 4)
    );
  });

  it("BIWEEKLY suma 14 días", () => {
    expect(nextDueDate(new Date(2026, 11, 25), "BIWEEKLY")).toEqual(
      new Date(2027, 0, 8)
    );
  });

  it("MONTHLY mantiene el día del mes", () => {
    expect(nextDueDate(new Date(2026, 2, 15), "MONTHLY", 15)).toEqual(
      new Date(2026, 3, 15)
    );
  });

  it("MONTHLY con día 31 hace clamp en meses cortos", () => {
    // 31 ene → 28 feb (2026 no es bisiesto)
    expect(nextDueDate(new Date(2026, 0, 31), "MONTHLY", 31)).toEqual(
      new Date(2026, 1, 28)
    );
  });

  it("MONTHLY recupera el día 31 tras el clamp", () => {
    // 28 feb (plan con día 31) → 31 mar
    expect(nextDueDate(new Date(2026, 1, 28), "MONTHLY", 31)).toEqual(
      new Date(2026, 2, 31)
    );
  });

  it("MONTHLY cruza de diciembre a enero", () => {
    expect(nextDueDate(new Date(2026, 11, 10), "MONTHLY", 10)).toEqual(
      new Date(2027, 0, 10)
    );
  });
});

describe("projectDueDates", () => {
  // Las cuotas se guardan a mediodía local (ver los formularios).
  const noon = (year: number, monthIndex: number, day: number) =>
    new Date(year, monthIndex, day, 12, 0, 0);

  it("ONCE no proyecta nada", () => {
    expect(projectDueDates(noon(2026, 0, 15), "ONCE", null, { max: 5 })).toEqual(
      []
    );
  });

  it("una frecuencia desconocida no proyecta nada", () => {
    expect(
      projectDueDates(noon(2026, 0, 15), "YEARLY", null, { max: 5 })
    ).toEqual([]);
  });

  it("excluye `from` y encadena de 7 en 7 días (WEEKLY)", () => {
    expect(
      projectDueDates(noon(2026, 0, 28), "WEEKLY", null, { max: 3 })
    ).toEqual([noon(2026, 1, 4), noon(2026, 1, 11), noon(2026, 1, 18)]);
  });

  it("encadena de 14 en 14 días cruzando de año (BIWEEKLY)", () => {
    expect(
      projectDueDates(noon(2026, 11, 11), "BIWEEKLY", null, { max: 2 })
    ).toEqual([noon(2026, 11, 25), noon(2027, 0, 8)]);
  });

  it("MONTHLY mantiene el día del mes y cruza de diciembre a enero", () => {
    expect(
      projectDueDates(noon(2026, 10, 15), "MONTHLY", 15, { max: 3 })
    ).toEqual([noon(2026, 11, 15), noon(2027, 0, 15), noon(2027, 1, 15)]);
  });

  it("MONTHLY con día 31 hace clamp y RECUPERA el 31 después", () => {
    // 31 ene → 28 feb → 31 mar → 30 abr → 31 may (2026 no es bisiesto).
    expect(
      projectDueDates(noon(2026, 0, 31), "MONTHLY", 31, { max: 4 })
    ).toEqual([
      noon(2026, 1, 28),
      noon(2026, 2, 31),
      noon(2026, 3, 30),
      noon(2026, 4, 31),
    ]);
  });

  it("MONTHLY con día 31 llega al 29 de febrero en año bisiesto", () => {
    expect(
      projectDueDates(noon(2028, 0, 31), "MONTHLY", 31, { max: 2 })
    ).toEqual([noon(2028, 1, 29), noon(2028, 2, 31)]);
  });

  it("MONTHLY sin día objetivo se queda en el día recortado (como nextDueDate)", () => {
    expect(
      projectDueDates(noon(2026, 0, 31), "MONTHLY", null, { max: 2 })
    ).toEqual([noon(2026, 1, 28), noon(2026, 2, 28)]);
  });

  it("coincide con encadenar nextDueDate a mano", () => {
    const from = noon(2026, 0, 30);
    const first = nextDueDate(from, "MONTHLY", 30)!;
    const second = nextDueDate(first, "MONTHLY", 30)!;
    const third = nextDueDate(second, "MONTHLY", 30)!;
    expect(projectDueDates(from, "MONTHLY", 30, { max: 3 })).toEqual([
      first,
      second,
      third,
    ]);
  });

  it("respeta `max`", () => {
    expect(
      projectDueDates(noon(2026, 0, 1), "WEEKLY", null, { max: 1 })
    ).toEqual([noon(2026, 0, 8)]);
    expect(
      projectDueDates(noon(2026, 0, 1), "MONTHLY", 1, { max: 12 })
    ).toHaveLength(12);
  });

  it("con `max` 0 o negativo no proyecta nada", () => {
    expect(projectDueDates(noon(2026, 0, 1), "WEEKLY", null, { max: 0 })).toEqual(
      []
    );
    expect(
      projectDueDates(noon(2026, 0, 1), "WEEKLY", null, { max: -2 })
    ).toEqual([]);
  });

  it("`until` es inclusivo por día local, no por instante", () => {
    // La cuota cae a mediodía y el fin se guardó a las 00:00 de ESE día:
    // por instante quedaría fuera, por día entra (regla de advancePlan).
    const until = new Date(2026, 2, 15, 0, 0, 0);
    expect(
      projectDueDates(noon(2026, 0, 15), "MONTHLY", 15, { until, max: 10 })
    ).toEqual([noon(2026, 1, 15), noon(2026, 2, 15)]);
  });

  it("`until` deja fuera la cuota del día siguiente", () => {
    const until = new Date(2026, 2, 14, 23, 59, 59);
    expect(
      projectDueDates(noon(2026, 0, 15), "MONTHLY", 15, { until, max: 10 })
    ).toEqual([noon(2026, 1, 15)]);
  });

  it("`until` anterior a la primera cuota no proyecta nada", () => {
    expect(
      projectDueDates(noon(2026, 0, 15), "WEEKLY", null, {
        until: noon(2026, 0, 20),
        max: 10,
      })
    ).toEqual([]);
  });

  it("se detiene en lo que llegue antes: `max` o `until`", () => {
    const until = noon(2026, 11, 31);
    expect(
      projectDueDates(noon(2026, 0, 1), "WEEKLY", null, { until, max: 2 })
    ).toHaveLength(2);
    // Con `until`, un tope no finito no cuelga: manda la fecha de fin.
    expect(
      projectDueDates(noon(2026, 0, 1), "WEEKLY", null, {
        until: noon(2026, 0, 22),
        max: Infinity,
      })
    ).toEqual([noon(2026, 0, 8), noon(2026, 0, 15), noon(2026, 0, 22)]);
  });

  it("`until` null equivale a no tener fin", () => {
    expect(
      projectDueDates(noon(2026, 0, 1), "WEEKLY", null, { until: null, max: 3 })
    ).toHaveLength(3);
  });

  it("sin fin y con tope no finito no proyecta nada (no se cuelga)", () => {
    expect(
      projectDueDates(noon(2026, 0, 1), "WEEKLY", null, { max: Infinity })
    ).toEqual([]);
  });

  it("no muta `from` ni comparte instancias con él", () => {
    const from = noon(2026, 0, 28);
    const dates = projectDueDates(from, "WEEKLY", null, { max: 2 });
    expect(from).toEqual(noon(2026, 0, 28));
    expect(dates[0]).not.toBe(from);
  });
});

describe("daysUntil / isOverdue / dueLabel", () => {
  const now = new Date(2026, 6, 7, 15, 30);

  it("calcula días con fechas locales, ignorando la hora", () => {
    expect(daysUntil(new Date(2026, 6, 7, 1, 0), now)).toBe(0);
    expect(daysUntil(new Date(2026, 6, 8, 23, 0), now)).toBe(1);
    expect(daysUntil(new Date(2026, 6, 4), now)).toBe(-3);
  });

  it("marca vencidas solo las de días anteriores", () => {
    expect(isOverdue(new Date(2026, 6, 6), now)).toBe(true);
    expect(isOverdue(new Date(2026, 6, 7, 0, 0), now)).toBe(false);
  });

  it("genera etiquetas humanas", () => {
    expect(dueLabel(new Date(2026, 6, 4), now)).toBe("Vencida hace 3 días");
    expect(dueLabel(new Date(2026, 6, 6), now)).toBe("Vencida ayer");
    expect(dueLabel(new Date(2026, 6, 7), now)).toBe("Vence hoy");
    expect(dueLabel(new Date(2026, 6, 8), now)).toBe("Vence mañana");
    expect(dueLabel(new Date(2026, 6, 12), now)).toBe("En 5 días");
  });
});
