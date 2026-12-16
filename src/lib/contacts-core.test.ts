import { describe, expect, it } from "vitest";
import {
  duplicateNameGroups,
  emptyContactSummary,
  normalizeContactName,
  summarizeContacts,
  type ContactDebtInput,
  type ContactPlanInput,
} from "./contacts-core";
import { planContactId } from "./plans-core";

const debt = (over: Partial<ContactDebtInput> = {}): ContactDebtInput => ({
  contactId: "ana",
  direction: "RECEIVABLE",
  status: "OPEN",
  currencyId: "cup",
  totalMinor: 3_000,
  paidMinor: 0,
  createdAt: new Date(2026, 0, 10),
  lastPaidAt: null,
  ...over,
});

const plan = (over: Partial<ContactPlanInput> = {}): ContactPlanInput => ({
  contactId: "ana",
  kind: "PAY",
  active: true,
  amountMinor: 1_000,
  frequency: "MONTHLY",
  currencyId: "cup",
  nextDueAt: new Date(2026, 1, 15),
  createdAt: new Date(2026, 0, 5),
  ...over,
});

describe("normalizeContactName", () => {
  it("quita mayúsculas y acentos", () => {
    expect(normalizeContactName("José Pérez")).toBe("jose perez");
    expect(normalizeContactName("JOSE PEREZ")).toBe("jose perez");
  });

  it("recorta y colapsa los espacios (tabuladores y saltos incluidos)", () => {
    expect(normalizeContactName("  José   Pérez  ")).toBe("jose perez");
    expect(normalizeContactName("José\t\nPérez")).toBe("jose perez");
  });

  it("un nombre en blanco queda vacío", () => {
    expect(normalizeContactName("   ")).toBe("");
    expect(normalizeContactName("")).toBe("");
  });

  it("iguala la forma compuesta y la descompuesta del mismo nombre", () => {
    expect(normalizeContactName("Pérez".normalize("NFD"))).toBe(
      normalizeContactName("Pérez".normalize("NFC"))
    );
  });

  it("conserva la «ñ»: «Peña» y «Pena» son nombres distintos", () => {
    expect(normalizeContactName("Peña")).toBe("peña");
    expect(normalizeContactName("PEÑA")).toBe("peña");
    expect(normalizeContactName("Peña".normalize("NFD"))).toBe("peña");
    expect(normalizeContactName("Peña")).not.toBe(normalizeContactName("Pena"));
    expect(duplicateNameGroups([
      { id: "a", name: "Peña" },
      { id: "b", name: "Pena" },
    ])).toEqual([]);
  });
});

describe("emptyContactSummary", () => {
  it("devuelve todo a cero", () => {
    expect(emptyContactSummary()).toEqual({
      openDebts: 0,
      closedDebts: 0,
      activePlans: 0,
      receivable: [],
      payable: [],
      nextDueAt: null,
      lastActivityAt: null,
    });
  });

  it("entrega un objeto nuevo cada vez (se puede mutar sin contaminar)", () => {
    const first = emptyContactSummary();
    first.openDebts = 9;
    first.receivable.push({ currencyId: "cup", amountMinor: 1 });
    expect(emptyContactSummary()).toEqual({
      openDebts: 0,
      closedDebts: 0,
      activePlans: 0,
      receivable: [],
      payable: [],
      nextDueAt: null,
      lastActivityAt: null,
    });
  });
});

describe("summarizeContacts", () => {
  it("sin deudas ni planes no hay ningún contacto", () => {
    expect(summarizeContacts([], []).size).toBe(0);
  });

  it("solo incluye contactos con algo", () => {
    const summaries = summarizeContacts(
      [debt({ contactId: "ana" })],
      [plan({ contactId: "beto" })]
    );
    expect([...summaries.keys()].sort()).toEqual(["ana", "beto"]);
    expect(summaries.get("carla")).toBeUndefined();
  });

  it("suma el pendiente de las deudas abiertas por dirección y moneda", () => {
    const summary = summarizeContacts(
      [
        debt({ totalMinor: 3_000, paidMinor: 1_000 }),
        debt({ totalMinor: 500, paidMinor: 0 }),
        debt({ direction: "PAYABLE", totalMinor: 800, paidMinor: 300 }),
      ],
      []
    ).get("ana")!;
    expect(summary.openDebts).toBe(3);
    expect(summary.closedDebts).toBe(0);
    expect(summary.receivable).toEqual([{ currencyId: "cup", amountMinor: 2_500 }]);
    expect(summary.payable).toEqual([{ currencyId: "cup", amountMinor: 500 }]);
  });

  it("ordena las monedas de mayor a menor pendiente", () => {
    const summary = summarizeContacts(
      [
        debt({ currencyId: "usd", totalMinor: 300 }),
        debt({ currencyId: "cup", totalMinor: 90_000 }),
        debt({ currencyId: "mlc", totalMinor: 4_000 }),
        debt({ currencyId: "usd", totalMinor: 250, paidMinor: 50 }),
      ],
      []
    ).get("ana")!;
    expect(summary.receivable).toEqual([
      { currencyId: "cup", amountMinor: 90_000 },
      { currencyId: "mlc", amountMinor: 4_000 },
      { currencyId: "usd", amountMinor: 500 },
    ]);
    expect(summary.payable).toEqual([]);
  });

  it("las saldadas y canceladas cuentan como cerradas y no aportan pendiente", () => {
    const summary = summarizeContacts(
      [
        debt({ status: "PAID", totalMinor: 3_000, paidMinor: 3_000 }),
        // Cancelada con pendiente: ya no se cobra.
        debt({ status: "CANCELLED", totalMinor: 2_000, paidMinor: 500 }),
        debt({ status: "OPEN", totalMinor: 700 }),
      ],
      []
    ).get("ana")!;
    expect(summary.openDebts).toBe(1);
    expect(summary.closedDebts).toBe(2);
    expect(summary.receivable).toEqual([{ currencyId: "cup", amountMinor: 700 }]);
  });

  it("una abierta sin pendiente (o sobrepagada) cuenta como abierta pero no suma", () => {
    const summary = summarizeContacts(
      [
        debt({ totalMinor: 1_000, paidMinor: 1_000 }),
        debt({ totalMinor: 1_000, paidMinor: 1_400 }),
        debt({ currencyId: "usd", totalMinor: 200, paidMinor: 0 }),
      ],
      []
    ).get("ana")!;
    expect(summary.openDebts).toBe(3);
    // El sobrepago de −400 no resta de las demás.
    expect(summary.receivable).toEqual([{ currencyId: "usd", amountMinor: 200 }]);
  });

  it("separa los totales de cada contacto", () => {
    const summaries = summarizeContacts(
      [
        debt({ contactId: "ana", totalMinor: 1_000 }),
        debt({ contactId: "beto", totalMinor: 400, direction: "PAYABLE" }),
        debt({ contactId: "beto", status: "PAID" }),
      ],
      []
    );
    expect(summaries.get("ana")).toMatchObject({
      openDebts: 1,
      closedDebts: 0,
      receivable: [{ currencyId: "cup", amountMinor: 1_000 }],
      payable: [],
    });
    expect(summaries.get("beto")).toMatchObject({
      openDebts: 1,
      closedDebts: 1,
      receivable: [],
      payable: [{ currencyId: "cup", amountMinor: 400 }],
    });
  });

  it("cuenta solo los planes activos y toma su vencimiento más cercano", () => {
    const summary = summarizeContacts(
      [],
      [
        plan({ nextDueAt: new Date(2026, 2, 1) }),
        plan({ nextDueAt: new Date(2026, 1, 10) }),
        // Activo pero sin cuota pendiente: cuenta, no fija vencimiento.
        plan({ nextDueAt: null }),
        // Finalizado: ni cuenta ni adelanta el vencimiento.
        plan({ active: false, nextDueAt: new Date(2026, 0, 1) }),
      ]
    ).get("ana")!;
    expect(summary.activePlans).toBe(3);
    expect(summary.nextDueAt).toEqual(new Date(2026, 1, 10));
    expect(summary.openDebts).toBe(0);
  });

  it("sin planes activos con cuota el vencimiento queda en null", () => {
    const summaries = summarizeContacts(
      [debt()],
      [plan({ active: false }), plan({ contactId: "beto", nextDueAt: null })]
    );
    expect(summaries.get("ana")!.nextDueAt).toBeNull();
    expect(summaries.get("ana")!.activePlans).toBe(0);
    expect(summaries.get("beto")!.nextDueAt).toBeNull();
    expect(summaries.get("beto")!.activePlans).toBe(1);
  });

  it("ignora los planes sin contacto", () => {
    const summaries = summarizeContacts([], [plan({ contactId: null })]);
    expect(summaries.size).toBe(0);
  });

  it("incluye al contacto al que solo se llega por la deuda del plan", () => {
    // Plan de una deuda sin contacto propio: el contacto efectivo es el de
    // la deuda, y aquí esa deuda ni siquiera viene en la lista.
    const contactId = planContactId({
      contactId: null,
      debt: { contactId: "carla" },
    });
    const summaries = summarizeContacts(
      [],
      [plan({ contactId, nextDueAt: new Date(2026, 3, 1) })]
    );
    expect(summaries.get("carla")).toEqual({
      openDebts: 0,
      closedDebts: 0,
      activePlans: 1,
      receivable: [],
      payable: [],
      nextDueAt: new Date(2026, 3, 1),
      lastActivityAt: new Date(2026, 0, 5),
    });
  });

  it("la última actividad es lo más reciente entre alta de deuda, abono y alta de plan", () => {
    const base = { createdAt: new Date(2026, 0, 10), lastPaidAt: null };
    // Gana el último abono.
    expect(
      summarizeContacts(
        [debt({ ...base, lastPaidAt: new Date(2026, 4, 2) })],
        [plan({ createdAt: new Date(2026, 2, 1) })]
      ).get("ana")!.lastActivityAt
    ).toEqual(new Date(2026, 4, 2));
    // Gana el alta de una deuda posterior.
    expect(
      summarizeContacts(
        [
          debt({ ...base, lastPaidAt: new Date(2026, 1, 1) }),
          debt({ createdAt: new Date(2026, 5, 20) }),
        ],
        []
      ).get("ana")!.lastActivityAt
    ).toEqual(new Date(2026, 5, 20));
    // Gana el alta del plan, aunque ya esté finalizado.
    expect(
      summarizeContacts(
        [debt(base)],
        [plan({ active: false, createdAt: new Date(2026, 7, 7) })]
      ).get("ana")!.lastActivityAt
    ).toEqual(new Date(2026, 7, 7));
  });

  it("las deudas cerradas también cuentan como actividad", () => {
    expect(
      summarizeContacts(
        [
          debt({
            status: "PAID",
            createdAt: new Date(2025, 0, 1),
            lastPaidAt: new Date(2025, 6, 1),
          }),
        ],
        []
      ).get("ana")!.lastActivityAt
    ).toEqual(new Date(2025, 6, 1));
  });

  it("no muta las listas recibidas", () => {
    const debts = [debt(), debt({ status: "PAID" })];
    const plans = [plan()];
    const snapshot = JSON.stringify({ debts, plans });
    summarizeContacts(debts, plans);
    expect(JSON.stringify({ debts, plans })).toBe(snapshot);
  });
});

describe("duplicateNameGroups", () => {
  it("agrupa nombres que solo difieren en mayúsculas, acentos o espacios", () => {
    expect(
      duplicateNameGroups([
        { id: "1", name: "José Pérez" },
        { id: "2", name: "Ana" },
        { id: "3", name: "jose perez" },
        { id: "4", name: "  JOSÉ   PEREZ " },
      ])
    ).toEqual([["1", "3", "4"]]);
  });

  it("devuelve varios grupos en el orden de su primer contacto", () => {
    expect(
      duplicateNameGroups([
        { id: "b1", name: "Beto" },
        { id: "a1", name: "Ana" },
        { id: "a2", name: "ANA" },
        { id: "b2", name: "beto" },
        { id: "c1", name: "Carla" },
      ])
    ).toEqual([
      ["b1", "b2"],
      ["a1", "a2"],
    ]);
  });

  it("no agrupa nombres distintos aunque se parezcan", () => {
    expect(
      duplicateNameGroups([
        { id: "1", name: "Ana" },
        { id: "2", name: "Ana María" },
        { id: "3", name: "Anna" },
      ])
    ).toEqual([]);
  });

  it("sin contactos (o con uno solo) no hay grupos", () => {
    expect(duplicateNameGroups([])).toEqual([]);
    expect(duplicateNameGroups([{ id: "1", name: "Ana" }])).toEqual([]);
  });
});
