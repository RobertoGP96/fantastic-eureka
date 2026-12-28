import { describe, expect, it } from "vitest";
import {
  eltoqueRows,
  eltoqueUpdatedAt,
  parseEltoqueHistory,
  parseEltoqueRates,
  pickEltoqueCodes,
  previousDay,
} from "./eltoque-core";

// Formas de la especificación v2 (https://tasas.eltoque.com/static/swagger.json).
const tasa = (moneda: string, valor: unknown) => ({
  moneda,
  nombre: moneda,
  tipo: "divisa",
  valor,
  calculo: "mediana",
});
const RATES = {
  fecha: "2026-12-17",
  hora: "10:32:05",
  zona_horaria: "America/Havana",
  tasas: [tasa("USD", 470), tasa("EUR", 512.5), tasa("ZELLE", 465)],
};
const HISTORY = {
  monedas: [
    {
      moneda: "USD",
      dias: [
        { fecha: "2026-12-17", valor: 468 },
        { fecha: "2026-12-15", valor: 460 },
        { fecha: "2026-12-16", valor: 465 },
      ],
    },
    { moneda: "EUR", dias: [{ fecha: "2026-12-14", valor: 500 }] },
  ],
};

describe("parseEltoqueRates", () => {
  it("pasa los valores a tasas enteras ×10 000", () => {
    const parsed = parseEltoqueRates(RATES);
    expect(parsed).toMatchObject({ date: "2026-12-17", time: "10:32:05" });
    expect([...parsed.rates]).toEqual([
      ["USD", 4_700_000],
      ["EUR", 5_125_000],
      ["ZELLE", 4_650_000],
    ]);
  });

  it("ignora las tasas ilegibles sin perder el resto", () => {
    const parsed = parseEltoqueRates({
      ...RATES,
      tasas: [tasa("EUR", null), tasa("CAD", 0), null, tasa("USD", 470)],
    });
    expect([...parsed.rates.keys()]).toEqual(["USD"]);
  });

  it("lanza si la respuesta no es la esperada", () => {
    for (const json of [null, {}, { ...RATES, tasas: {} }, { ...RATES, fecha: "hoy" }]) {
      expect(() => parseEltoqueRates(json)).toThrow("no reconocida");
    }
  });
});

describe("parseEltoqueHistory", () => {
  it("ordena los días de más antiguo a más reciente", () => {
    const days = parseEltoqueHistory(HISTORY).get("USD");
    expect(days?.map((day) => day.date)).toEqual([
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
    ]);
  });

  it("una respuesta rara es un histórico vacío", () => {
    expect(parseEltoqueHistory({ error: "x" }).size).toBe(0);
  });
});

describe("previousDay", () => {
  it("cruza mes y año", () => {
    expect(previousDay("2026-12-17")).toBe("2026-12-16");
    expect(previousDay("2027-01-01")).toBe("2026-12-31");
    expect(previousDay("2028-03-01")).toBe("2028-02-29");
  });
});

describe("eltoqueRows", () => {
  const current = parseEltoqueRates(RATES);
  const history = parseEltoqueHistory(HISTORY);

  it("compara con el cierre de ayer, no con el de hoy", () => {
    const [usd] = eltoqueRows(["USD"], current, history);
    expect(usd).toMatchObject({
      rateScaled: 4_700_000,
      deltaScaled: 50_000,
      trend: [4_600_000, 4_650_000, 4_680_000, 4_700_000],
    });
  });

  it("sin el cierre de ayer no inventa una variación", () => {
    const rows = eltoqueRows(["EUR", "ZELLE"], current, history);
    expect(rows.map((row) => row.deltaScaled)).toEqual([null, null]);
  });

  it("omite lo que elTOQUE no publica y sigue el orden del catálogo", () => {
    const rows = eltoqueRows(["ZELLE", "CLA", "USD"], current, history);
    expect(rows.map((row) => row.code)).toEqual(["USD", "ZELLE"]);
  });
});

it("pickEltoqueCodes ignora MLC, que ya no se publica", () => {
  expect(pickEltoqueCodes(["MLC", "EUR", "USD"])).toEqual(["USD", "EUR"]);
});

it("eltoqueUpdatedAt conserva la hora de pared de La Habana", () => {
  const date = eltoqueUpdatedAt(parseEltoqueRates(RATES));
  expect([date.getDate(), date.getHours(), date.getMinutes()]).toEqual([
    17, 10, 32,
  ]);
});
