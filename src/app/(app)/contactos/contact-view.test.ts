import { describe, expect, it } from "vitest";
import {
  compareContactsByUrgency,
  contactPlanSummary,
  duplicateNames,
  parseContactFilter,
  phoneDigits,
  searchContacts,
  telHref,
  whatsappHref,
  type ContactUrgency,
} from "./contact-view";

const day = (n: number) => new Date(2026, 11, n, 12);

describe("parseContactFilter", () => {
  it("solo reconoce cobrar y pagar; lo demás es «todos»", () => {
    expect(parseContactFilter("cobrar")).toBe("cobrar");
    expect(parseContactFilter("pagar")).toBe("pagar");
    expect(parseContactFilter(undefined)).toBe("todos");
    expect(parseContactFilter("otra-cosa")).toBe("todos");
    expect(parseContactFilter(["cobrar", "pagar"])).toBe("todos");
  });
});

describe("contactPlanSummary", () => {
  it("cuenta los planes de cada contacto y se queda con la cuota más cercana", () => {
    const summary = contactPlanSummary([
      { contactId: "ana", debt: null, nextDueAt: day(20) },
      { contactId: "ana", debt: null, nextDueAt: day(5) },
      { contactId: "ana", debt: null, nextDueAt: null },
      { contactId: "berta", debt: null, nextDueAt: null },
    ]);

    expect(summary.get("ana")).toEqual({ activePlans: 3, nextDueAt: day(5) });
    expect(summary.get("berta")).toEqual({ activePlans: 1, nextDueAt: null });
  });

  it("incluye al contacto al que solo se llega por la deuda del plan", () => {
    const summary = contactPlanSummary([
      { contactId: null, debt: { contactId: "ana" }, nextDueAt: day(9) },
    ]);

    expect(summary.get("ana")).toEqual({ activePlans: 1, nextDueAt: day(9) });
  });

  it("un plan sin contacto no cuenta para nadie", () => {
    expect(
      contactPlanSummary([{ contactId: null, debt: null, nextDueAt: day(1) }])
        .size
    ).toBe(0);
  });
});

describe("compareContactsByUrgency", () => {
  const row = (name: string, over: Partial<ContactUrgency> = {}): ContactUrgency => ({
    name,
    hasBalance: false,
    largestPendingMinor: 0,
    nextDueAt: null,
    ...over,
  });
  const order = (rows: ContactUrgency[]) =>
    [...rows].sort(compareContactsByUrgency).map((r) => r.name);

  it("quien tiene algo pendiente va antes que quien no, y el resto alfabético", () => {
    expect(
      order([
        row("Zoe"),
        row("ángel"),
        row("Berta", { hasBalance: true, largestPendingMinor: 100 }),
      ])
    ).toEqual(["Berta", "ángel", "Zoe"]);
  });

  it("la cuota más cercana primero; una vencida queda arriba del todo", () => {
    expect(
      order([
        row("En 10 días", { nextDueAt: day(26) }),
        row("Vencida", { nextDueAt: day(1) }),
        row("Mañana", { nextDueAt: day(17) }),
      ])
    ).toEqual(["Vencida", "Mañana", "En 10 días"]);
  });

  it("con cuota por vencer va antes que con saldo pero sin cuota", () => {
    expect(
      order([
        row("Solo saldo", { hasBalance: true, largestPendingMinor: 999_999 }),
        row("Con cuota", { nextDueAt: day(30) }),
      ])
    ).toEqual(["Con cuota", "Solo saldo"]);
  });

  it("a igual vencimiento (o sin él) desempata el mayor pendiente y luego el nombre", () => {
    expect(
      order([
        row("Carla", { hasBalance: true, largestPendingMinor: 500 }),
        row("Ana", { hasBalance: true, largestPendingMinor: 500 }),
        row("Berta", { hasBalance: true, largestPendingMinor: 2_000 }),
      ])
    ).toEqual(["Berta", "Ana", "Carla"]);
  });
});

describe("duplicateNames", () => {
  const c = (id: string, name: string) => ({ id, name });

  it("sin nombres repetidos no hay nada que avisar", () => {
    expect(duplicateNames([c("1", "Ana"), c("2", "Berta")])).toEqual([]);
  });

  it("agrupa por nombre comparable (mayúsculas, acentos y espacios)", () => {
    expect(
      duplicateNames([c("1", "José Pérez"), c("2", "Ana"), c("3", " jose  perez ")])
    ).toEqual([{ id: "1", name: "José Pérez", count: 2 }]);
  });

  it("la «ñ» distingue: «Peña» y «Pena» no son duplicados", () => {
    expect(duplicateNames([c("1", "Peña"), c("2", "Pena")])).toEqual([]);
  });

  it("devuelve los grupos en orden de aparición, con su recuento", () => {
    expect(
      duplicateNames([
        c("1", "Berta"),
        c("2", "Ana"),
        c("3", "ana"),
        c("4", "BERTA"),
        c("5", "Aná"),
      ])
    ).toEqual([
      { id: "1", name: "Berta", count: 2 },
      { id: "2", name: "Ana", count: 3 },
    ]);
  });
});

describe("enlaces del teléfono", () => {
  it("phoneDigits deja solo las cifras", () => {
    expect(phoneDigits("+53 5 555-12 34")).toBe("5355551234");
    expect(phoneDigits("sin número")).toBe("");
  });

  it("telHref conserva solo un «+» inicial", () => {
    expect(telHref(" +53 5 555 0101 ")).toBe("tel:+5355550101");
    expect(telHref("(5) 555-0101")).toBe("tel:55550101");
    expect(telHref("5+55")).toBe("tel:555");
  });

  it("sin ninguna cifra no hay enlace (nada de «tel:» vacío)", () => {
    expect(telHref("pregunta a su hermana")).toBeNull();
    expect(whatsappHref("—")).toBeNull();
  });

  it("WhatsApp solo con prefijo internacional: wa.me lo exige", () => {
    expect(whatsappHref("+53 5 555 0101")).toBe("https://wa.me/5355550101");
    expect(whatsappHref("5 555 0101")).toBeNull();
  });
});

describe("searchContacts", () => {
  const contacts = [
    { id: "1", name: "Ana Pérez", phone: "+53 5 555 1234" },
    { id: "2", name: "Berta", phone: "555-12-34" },
    { id: "3", name: "Carlos 2", phone: null },
  ];
  const ids = (query: string) => searchContacts(contacts, query).map((c) => c.id);

  it("sin texto devuelve todos, en su orden", () => {
    expect(ids("  ")).toEqual(["1", "2", "3"]);
  });

  it("por nombre sigue buscando sin acentos ni mayúsculas", () => {
    expect(ids("perez")).toEqual(["1"]);
  });

  it("por teléfono, tal cual o solo con sus cifras", () => {
    expect(ids("5551234")).toEqual(["1", "2"]);
    expect(ids("555-1234")).toEqual(["1", "2"]);
    expect(ids("+53")).toEqual(["1"]);
  });

  it("un texto con letras no casa por las cifras que lleve", () => {
    expect(ids("carlos 2")).toEqual(["3"]);
    // «1234» son cifras del teléfono de Berta, pero guardado con guiones no
    // casa por texto, y con letras delante no se mira por cifras.
    expect(ids("berta 1234")).toEqual([]);
  });

  it("no repite a quien ya casaba por el texto", () => {
    expect(ids("555")).toEqual(["1", "2"]);
  });
});
