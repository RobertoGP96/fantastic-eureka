import { describe, expect, it } from "vitest";
import {
  emptyContactSummary,
  summarizeContacts,
  type ContactSummary,
} from "@/lib/contacts-core";
import {
  buildContactRows,
  compareContactsByUrgency,
  contactMatchesQuery,
  contactSubtitle,
  contactSummaryLine,
  contactTone,
  duplicateNames,
  filterContactRows,
  parseContactFilter,
  phoneDigits,
  telHref,
  whatsappHref,
} from "./contact-view";

const NOW = new Date(2026, 11, 16, 9, 0);
const inDays = (days: number) => new Date(2026, 11, 16 + days, 12, 0);

const CUP = { code: "CUP", decimalPlaces: 0 };
const USD = { code: "USD", decimalPlaces: 2 };
const CURRENCIES = new Map([
  ["cup", CUP],
  ["usd", USD],
]);

const summary = (overrides: Partial<ContactSummary> = {}): ContactSummary => ({
  ...emptyContactSummary(),
  ...overrides,
});

describe("parseContactFilter", () => {
  it("solo acepta cobrar y pagar; lo demás es «todos»", () => {
    expect(parseContactFilter("cobrar")).toBe("cobrar");
    expect(parseContactFilter("pagar")).toBe("pagar");
    expect(parseContactFilter(undefined)).toBe("todos");
    expect(parseContactFilter("otra")).toBe("todos");
    expect(parseContactFilter(["cobrar", "pagar"])).toBe("todos");
  });
});

describe("contactSummaryLine", () => {
  it("cuenta deudas abiertas y mensualidades, en singular y plural", () => {
    expect(contactSummaryLine({ openDebts: 1, activePlans: 0 })).toBe(
      "1 deuda abierta"
    );
    expect(contactSummaryLine({ openDebts: 2, activePlans: 1 })).toBe(
      "2 deudas abiertas · 1 mensualidad"
    );
    expect(contactSummaryLine({ openDebts: 0, activePlans: 3 })).toBe(
      "3 mensualidades"
    );
  });

  it("sin nada abierto lo dice", () => {
    expect(contactSummaryLine({ openDebts: 0, activePlans: 0 })).toBe(
      "Sin nada pendiente"
    );
  });
});

describe("contactTone", () => {
  const some = [{ currencyId: "cup", amountMinor: 100 }];

  it("verde si me debe, acento si le debo, neutro si nada", () => {
    expect(contactTone({ receivable: some, payable: [] })).toBe("ok");
    expect(contactTone({ receivable: [], payable: some })).toBe("accent");
    expect(contactTone({ receivable: [], payable: [] })).toBe("neutral");
  });

  it("con saldo en las dos direcciones manda lo que me debe", () => {
    expect(contactTone({ receivable: some, payable: some })).toBe("ok");
  });
});

describe("compareContactsByUrgency", () => {
  const sorted = (entries: { name: string; summary: ContactSummary }[]) =>
    [...entries].sort(compareContactsByUrgency).map((entry) => entry.name);

  it("quien tiene algo pendiente va antes que el resto", () => {
    expect(
      sorted([
        { name: "Ana", summary: summary() },
        {
          name: "Zoe",
          summary: summary({
            payable: [{ currencyId: "cup", amountMinor: 50 }],
          }),
        },
      ])
    ).toEqual(["Zoe", "Ana"]);
  });

  it("entre pendientes: cuota más cercana, luego mayor pendiente", () => {
    expect(
      sorted([
        {
          name: "Sin cuota, debe poco",
          summary: summary({
            receivable: [{ currencyId: "cup", amountMinor: 100 }],
          }),
        },
        {
          name: "Sin cuota, debe mucho",
          summary: summary({
            receivable: [{ currencyId: "cup", amountMinor: 9000 }],
          }),
        },
        { name: "Cuota en 10 días", summary: summary({ nextDueAt: inDays(10) }) },
        { name: "Cuota vencida", summary: summary({ nextDueAt: inDays(-3) }) },
      ])
    ).toEqual([
      "Cuota vencida",
      "Cuota en 10 días",
      "Sin cuota, debe mucho",
      "Sin cuota, debe poco",
    ]);
  });

  it("el resto va alfabético, sin distinguir mayúsculas ni acentos", () => {
    expect(
      sorted([
        { name: "pedro", summary: summary() },
        { name: "Álvaro", summary: summary() },
        { name: "Berta", summary: summary() },
      ])
    ).toEqual(["Álvaro", "Berta", "pedro"]);
  });
});

describe("buildContactRows", () => {
  const contacts = [
    { id: "ana", name: "Ana Pérez", phone: "+53 5 555 1234" },
    { id: "luis", name: "Luis Gómez", phone: null },
    { id: "marta", name: "Marta Ruiz", phone: null },
  ];
  // Luis: me debe en dos monedas y tiene una mensualidad que vence hoy.
  // Marta: le debo. Ana: nada.
  const summaries = summarizeContacts(
    [
      {
        contactId: "luis",
        direction: "RECEIVABLE",
        status: "OPEN",
        currencyId: "cup",
        totalMinor: 3000,
        paidMinor: 1000,
        createdAt: NOW,
        lastPaidAt: null,
      },
      {
        contactId: "luis",
        direction: "RECEIVABLE",
        status: "OPEN",
        currencyId: "usd",
        totalMinor: 2550,
        paidMinor: 0,
        createdAt: NOW,
        lastPaidAt: null,
      },
      {
        contactId: "marta",
        direction: "PAYABLE",
        status: "OPEN",
        currencyId: "cup",
        totalMinor: 500,
        paidMinor: 0,
        createdAt: NOW,
        lastPaidAt: null,
      },
      {
        contactId: "ana",
        direction: "RECEIVABLE",
        status: "PAID",
        currencyId: "cup",
        totalMinor: 100,
        paidMinor: 100,
        createdAt: NOW,
        lastPaidAt: NOW,
      },
    ],
    [
      {
        contactId: "luis",
        kind: "COLLECT",
        active: true,
        amountMinor: 1000,
        frequency: "MONTHLY",
        currencyId: "cup",
        nextDueAt: inDays(0),
        createdAt: NOW,
      },
    ]
  );
  const rows = buildContactRows(contacts, summaries, CURRENCIES, NOW);

  it("ordena por urgencia: cuota, pendiente y, al final, sin nada", () => {
    expect(rows.map((row) => row.id)).toEqual(["luis", "marta", "ana"]);
  });

  it("resuelve en el servidor todo el texto de la fila", () => {
    expect(rows[0]).toEqual({
      id: "luis",
      name: "Luis Gómez",
      phone: null,
      tone: "ok",
      summary: "2 deudas abiertas · 1 mensualidad",
      // De mayor a menor en unidades menores; cada moneda con su formato.
      receivable: ["25.50 USD", "2 000 CUP"],
      payable: [],
      due: { label: "Vence hoy", tone: "warn" },
    });
    expect(rows[1]).toMatchObject({
      tone: "accent",
      summary: "1 deuda abierta",
      receivable: [],
      payable: ["500 CUP"],
      due: null,
    });
  });

  it("una deuda saldada no deja nada pendiente", () => {
    expect(rows[2]).toMatchObject({
      id: "ana",
      phone: "+53 5 555 1234",
      tone: "neutral",
      summary: "Sin nada pendiente",
      receivable: [],
      payable: [],
      due: null,
    });
  });

  it("un contacto sin deudas ni planes sale con el resumen vacío", () => {
    const [row] = buildContactRows(
      [{ id: "nuevo", name: "Nuevo", phone: null }],
      new Map(),
      CURRENCIES,
      NOW
    );
    expect(row.summary).toBe("Sin nada pendiente");
    expect(row.tone).toBe("neutral");
  });

  it("filtra por dirección sin tocar el orden", () => {
    expect(filterContactRows(rows, "cobrar").map((row) => row.id)).toEqual([
      "luis",
    ]);
    expect(filterContactRows(rows, "pagar").map((row) => row.id)).toEqual([
      "marta",
    ]);
    expect(filterContactRows(rows, "todos")).toHaveLength(3);
  });
});

describe("contactMatchesQuery", () => {
  const ana = { name: "Ana María Pérez", phone: "+53 5 555-12 34" };

  it("una búsqueda vacía casa con todos", () => {
    expect(contactMatchesQuery(ana, "")).toBe(true);
    expect(contactMatchesQuery(ana, "   ")).toBe(true);
  });

  it("por nombre, sin mayúsculas ni acentos", () => {
    expect(contactMatchesQuery(ana, "perez")).toBe(true);
    expect(contactMatchesQuery(ana, "MARÍA")).toBe(true);
    expect(contactMatchesQuery(ana, "luis")).toBe(false);
  });

  it("por teléfono, tal cual o solo con sus cifras", () => {
    expect(contactMatchesQuery(ana, "555-12")).toBe(true);
    expect(contactMatchesQuery(ana, "5551234")).toBe(true);
    expect(contactMatchesQuery(ana, "53 5 555")).toBe(true);
    expect(contactMatchesQuery(ana, "999")).toBe(false);
  });

  it("un texto con letras no casa por las cifras que lleve", () => {
    expect(contactMatchesQuery(ana, "luis 5")).toBe(false);
  });

  it("sin teléfono solo cuenta el nombre", () => {
    expect(contactMatchesQuery({ name: "Luis", phone: null }, "555")).toBe(
      false
    );
  });
});

describe("enlaces del teléfono", () => {
  it("phoneDigits se queda solo con las cifras", () => {
    expect(phoneDigits("+53 5 555-12 34")).toBe("5355551234");
    expect(phoneDigits("sin número")).toBe("");
  });

  it("tel: conserva el + del prefijo internacional", () => {
    expect(telHref("+53 5 555-12 34")).toBe("tel:+5355551234");
    expect(telHref("5 555 1234")).toBe("tel:55551234");
  });

  it("wa.me lleva solo cifras", () => {
    expect(whatsappHref("+53 5 555-12 34")).toBe("https://wa.me/5355551234");
  });

  it("sin ninguna cifra no hay enlace", () => {
    expect(telHref("pendiente")).toBeNull();
    expect(whatsappHref("pendiente")).toBeNull();
  });
});

describe("contactSubtitle", () => {
  it("une teléfono y nota", () => {
    expect(contactSubtitle("+53 5 555 1234", "Vecino")).toBe(
      "+53 5 555 1234 · Vecino"
    );
    expect(contactSubtitle(null, "Vecino")).toBe("Vecino");
    expect(contactSubtitle("555", null)).toBe("555");
  });

  it("sin ninguno de los dos no hay subtítulo", () => {
    expect(contactSubtitle(null, null)).toBeNull();
    expect(contactSubtitle("  ", "  ")).toBeNull();
  });

  it("recorta una nota larga con puntos suspensivos", () => {
    const subtitle = contactSubtitle(null, "palabra ".repeat(25));
    expect(subtitle).not.toBeNull();
    expect(subtitle!.endsWith("…")).toBe(true);
    expect(Array.from(subtitle!).length).toBeLessThanOrEqual(91);
  });
});

describe("duplicateNames", () => {
  it("da el primer contacto de cada grupo y cuántos comparten nombre", () => {
    const contacts = [
      { id: "a", name: "Juan Pérez" },
      { id: "b", name: "juan perez" },
      { id: "c", name: "Ana" },
    ];
    expect(duplicateNames([["a", "b"]], contacts)).toEqual([
      { id: "a", name: "Juan Pérez", count: 2 },
    ]);
    expect(duplicateNames([], contacts)).toEqual([]);
  });
});
