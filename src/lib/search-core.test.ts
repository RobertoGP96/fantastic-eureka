import { describe, expect, it } from "vitest";
import {
  accentVariants,
  matchesTokens,
  matchPages,
  rankMatches,
  searchTokens,
  tokenAmountMinor,
} from "./search-core";

describe("searchTokens", () => {
  it("quita acentos, mayúsculas, espacios y repetidas", () => {
    expect(searchTokens("  Camión   ROJO camion ")).toEqual(["camion", "rojo"]);
  });

  it("junta un monto escrito con separador de miles", () => {
    expect(searchTokens("4 750")).toEqual(["4750"]);
    expect(searchTokens("renta 1 250 000")).toEqual(["renta", "1250000"]);
    expect(searchTokens("piso 4 7500")).toEqual(["piso", "4", "7500"]);
  });
});

describe("tokenAmountMinor", () => {
  it("convierte a unidades menores según los decimales", () => {
    expect(tokenAmountMinor("4750", 2)).toBe(475000);
    expect(tokenAmountMinor("12,5", 2)).toBe(1250);
    expect(tokenAmountMinor("4750", 0)).toBe(4750);
  });

  it("no redondea ni acepta lo que no cabe o no es un monto", () => {
    expect(tokenAmountMinor("10.555", 2)).toBeNull();
    expect(tokenAmountMinor("0", 2)).toBeNull();
    expect(tokenAmountMinor("99999999999", 2)).toBeNull();
    expect(tokenAmountMinor("+53", 2)).toBeNull();
    expect(tokenAmountMinor("renta", 2)).toBeNull();
  });
});

describe("matchesTokens", () => {
  it("exige todas las palabras, cada una en cualquier campo", () => {
    const row = { text: ["José Pérez", "Préstamo", null] };
    expect(matchesTokens(["perez", "prestamo"], row)).toBe(true);
    expect(matchesTokens(["perez", "coche"], row)).toBe(false);
  });

  it("no casa a caballo entre dos campos", () => {
    expect(matchesTokens(["ab"], { text: ["a", "b"] })).toBe(false);
  });

  it("busca en el teléfono sin sus separadores y en el monto exacto", () => {
    expect(
      matchesTokens(["5551234"], { text: [], phone: "+53 555-1234" })
    ).toBe(true);
    const amount = { minor: 475000, decimalPlaces: 2 };
    expect(matchesTokens(["4750"], { text: [], amount })).toBe(true);
    expect(matchesTokens(["475"], { text: [], amount })).toBe(false);
  });
});

describe("matchesTokens: números y referencias (`code`)", () => {
  const matches = (query: string, code: string | null) =>
    matchesTokens(searchTokens(query), { text: [], code });

  it("casan con sus separadores, sin ellos o con otros", () => {
    for (const query of ["F-2026/14", "f202614", "f 2026 14", "2026"]) {
      expect(matches(query, "F-2026/14")).toBe(true);
    }
    expect(matches("f-2027", "F-2026/14")).toBe(false);
  });

  it("casa una referencia escrita en grupos de tres cifras", () => {
    expect(matches("123 456 789", "TR 123 456 789")).toBe(true);
    expect(matches("123456789", "TR 123 456 789")).toBe(true);
  });

  it("sin código no casa con nada", () => {
    expect(matches("14", null)).toBe(false);
  });
});

describe("rankMatches", () => {
  const names = (query: string, items: string[]) =>
    rankMatches(items, query, (title) => ({ title, text: [title] }));

  it("primero los que empiezan por lo escrito y luego por palabra", () => {
    expect(names("ban", ["Urbano", "Mi banco", "Banco"])).toEqual([
      "Banco",
      "Mi banco",
      "Urbano",
    ]);
  });

  it("conserva el orden de entrada a igualdad y vacío no trae nada", () => {
    expect(names("caja", ["Caja B", "Caja A"])).toEqual(["Caja B", "Caja A"]);
    expect(names("  ", ["Caja B"])).toEqual([]);
  });
});

describe("accentVariants", () => {
  it("incluye la palabra, cada tilde posible y la ñ", () => {
    expect(accentVariants("camion")).toContain("camion");
    expect(accentVariants("camion")).toContain("camión");
    expect(accentVariants("pena")).toContain("peña");
    expect(accentVariants("companias")).toContain("compañías");
    expect(accentVariants("pinguino")).toContain("pingüino");
  });

  it("está acotada aunque la palabra sea larguísima", () => {
    expect(accentVariants("an".repeat(40)).length).toBeLessThanOrEqual(60);
  });
});

describe("matchPages", () => {
  const hrefs = (query: string) => matchPages(query).map((page) => page.href);

  it("casa por el comienzo del nombre o de un sinónimo, sin acentos", () => {
    expect(hrefs("categorias")).toEqual(["/categorias"]);
    expect(hrefs("arqueo")).toEqual(["/conteo"]);
    expect(hrefs("cuentas")).toEqual(["/cuentas", "/cuentas/archivadas"]);
    expect(hrefs("por pagar")).toEqual(["/deudas", "/facturas"]);
    expect(hrefs("recibo")).toEqual(["/facturas", "/comprobantes"]);
  });

  it("una palabra suelta del nombre o una sola letra no bastan", () => {
    expect(hrefs("efectivo")).toEqual([]);
    expect(hrefs("c")).toEqual([]);
  });
});
