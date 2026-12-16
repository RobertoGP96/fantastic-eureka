import { describe, it, expect } from "vitest";
import {
  comparePlansByUrgency,
  dueTone,
  installmentHref,
  monthlyCommitmentByCurrency,
  monthlyEquivalentMinor,
  nextPending,
  planContactId,
  planContactName,
  upcomingPlans,
} from "./plans-core";

describe("monthlyEquivalentMinor", () => {
  it("deja igual la mensual", () => {
    expect(monthlyEquivalentMinor(475_000, "MONTHLY")).toBe(475_000);
  });

  it("anualiza semanal y quincenal", () => {
    // 1 000 × 52 / 12 = 4 333,33 → 4 333
    expect(monthlyEquivalentMinor(1_000, "WEEKLY")).toBe(4_333);
    // 1 000 × 26 / 12 = 2 166,66 → 2 167
    expect(monthlyEquivalentMinor(1_000, "BIWEEKLY")).toBe(2_167);
  });

  it("no cuenta las de frecuencia única ni las desconocidas", () => {
    expect(monthlyEquivalentMinor(9_000, "ONCE")).toBe(0);
    expect(monthlyEquivalentMinor(9_000, "RANDOM")).toBe(0);
  });
});

describe("dueTone", () => {
  it("marca vencidas, inminentes y futuras", () => {
    expect(dueTone(-3)).toBe("danger");
    expect(dueTone(0)).toBe("warn");
    expect(dueTone(1)).toBe("warn");
    expect(dueTone(2)).toBe("neutral");
  });
});

describe("nextPending", () => {
  const inst = (day: number, status: string) => ({
    dueAt: new Date(2026, 0, day),
    status,
  });

  it("devuelve la pendiente más próxima ignorando el resto", () => {
    const rows = [inst(20, "PENDING"), inst(5, "PAID"), inst(10, "PENDING")];
    expect(nextPending(rows)?.dueAt).toEqual(new Date(2026, 0, 10));
  });

  it("devuelve null si no queda ninguna pendiente", () => {
    expect(nextPending([inst(5, "PAID"), inst(9, "SKIPPED")])).toBeNull();
  });
});

describe("monthlyCommitmentByCurrency", () => {
  const plan = (
    amountMinor: number,
    frequency: string,
    currencyId: string,
    active = true
  ) => ({ amountMinor, frequency, currencyId, active });

  it("agrupa por moneda y ordena de mayor a menor", () => {
    expect(
      monthlyCommitmentByCurrency([
        plan(100_000, "MONTHLY", "cup"),
        plan(50_000, "MONTHLY", "cup"),
        plan(2_000, "MONTHLY", "usd"),
      ])
    ).toEqual([
      { currencyId: "cup", amountMinor: 150_000 },
      { currencyId: "usd", amountMinor: 2_000 },
    ]);
  });

  it("ignora planes inactivos y de frecuencia única", () => {
    expect(
      monthlyCommitmentByCurrency([
        plan(100_000, "MONTHLY", "cup", false),
        plan(80_000, "ONCE", "cup"),
      ])
    ).toEqual([]);
  });
});

describe("comparePlansByUrgency", () => {
  it("pone primero el vencimiento más cercano y al final los que no tienen", () => {
    const rows = [
      { description: "Netflix", nextDueAt: new Date(2026, 1, 10) },
      { description: "Sin cuotas", nextDueAt: null },
      { description: "Renta", nextDueAt: new Date(2026, 0, 3) },
    ];
    expect(
      [...rows].sort(comparePlansByUrgency).map((r) => r.description)
    ).toEqual(["Renta", "Netflix", "Sin cuotas"]);
  });

  it("desempata por descripción", () => {
    const due = new Date(2026, 0, 3);
    const rows = [
      { description: "Zumba", nextDueAt: due },
      { description: "Agua", nextDueAt: due },
    ];
    expect(
      [...rows].sort(comparePlansByUrgency).map((r) => r.description)
    ).toEqual(["Agua", "Zumba"]);
  });
});

describe("planContactName", () => {
  it("prefiere el contacto propio del plan", () => {
    expect(
      planContactName({
        contact: { name: "Ana" },
        debt: { contact: { name: "Beto" } },
      })
    ).toBe("Ana");
  });

  it("cae al contacto de la deuda si el plan no tiene uno", () => {
    expect(
      planContactName({ contact: null, debt: { contact: { name: "Beto" } } })
    ).toBe("Beto");
    expect(planContactName({ debt: { contact: { name: "Beto" } } })).toBe(
      "Beto"
    );
  });

  it("devuelve null sin contacto ni deuda", () => {
    expect(planContactName({ contact: null, debt: null })).toBeNull();
    expect(planContactName({})).toBeNull();
  });
});

describe("planContactId", () => {
  it("prefiere el contacto propio del plan", () => {
    expect(planContactId({ contactId: "c1", debt: { contactId: "c2" } })).toBe(
      "c1"
    );
  });

  it("cae al contacto de la deuda si el plan no tiene uno", () => {
    expect(planContactId({ contactId: null, debt: { contactId: "c2" } })).toBe(
      "c2"
    );
    expect(planContactId({ debt: { contactId: "c2" } })).toBe("c2");
  });

  it("devuelve null sin contacto ni deuda", () => {
    expect(planContactId({ contactId: null, debt: null })).toBeNull();
    expect(planContactId({})).toBeNull();
  });
});

describe("installmentHref", () => {
  it("lleva a la deuda cuando el plan cuelga de una", () => {
    expect(installmentHref({ id: "plan1", debtId: "deuda1" })).toBe(
      "/deudas/deuda1"
    );
  });

  it("lleva a la mensualidad cuando el plan es independiente", () => {
    expect(installmentHref({ id: "plan1", debtId: null })).toBe(
      "/mensualidades/plan1"
    );
  });
});

describe("upcomingPlans", () => {
  const plan = (description: string, kind: string, nextDueAt: Date | null) => ({
    description,
    kind,
    nextDueAt,
  });
  const plans = [
    plan("Netflix", "PAY", new Date(2026, 1, 10)),
    plan("Sin cuota", "PAY", null),
    plan("Alquiler que cobro", "COLLECT", new Date(2026, 0, 20)),
    plan("Renta", "PAY", new Date(2026, 0, 3)),
    plan("Gimnasio", "PAY", new Date(2026, 0, 3)),
  ];
  const names = (rows: { description: string }[]) =>
    rows.map((row) => row.description);

  it("sin filtro ordena todos por urgencia y descarta los que no tienen cuota", () => {
    expect(names(upcomingPlans(plans, null, 10))).toEqual([
      // Mismo vencimiento: desempata por descripción.
      "Gimnasio",
      "Renta",
      "Alquiler que cobro",
      "Netflix",
    ]);
  });

  it("filtra por tipo", () => {
    expect(names(upcomingPlans(plans, "PAY", 10))).toEqual([
      "Gimnasio",
      "Renta",
      "Netflix",
    ]);
    expect(names(upcomingPlans(plans, "COLLECT", 10))).toEqual([
      "Alquiler que cobro",
    ]);
  });

  it("recorta al límite DESPUÉS de ordenar", () => {
    expect(names(upcomingPlans(plans, null, 2))).toEqual(["Gimnasio", "Renta"]);
    expect(names(upcomingPlans(plans, "PAY", 1))).toEqual(["Gimnasio"]);
  });

  it("con límite 0 o negativo no devuelve nada", () => {
    expect(upcomingPlans(plans, null, 0)).toEqual([]);
    expect(upcomingPlans(plans, null, -3)).toEqual([]);
  });

  it("no muta la lista recibida y conserva las filas originales", () => {
    const before = names(plans);
    const result = upcomingPlans(plans, null, 10);
    expect(names(plans)).toEqual(before);
    expect(result[0]).toBe(plans[4]);
  });

  it("sin planes devuelve lista vacía", () => {
    expect(upcomingPlans([], null, 5)).toEqual([]);
  });
});
