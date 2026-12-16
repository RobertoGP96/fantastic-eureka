import { describe, expect, it } from "vitest";
import {
  fmtDate,
  fmtDateTime,
  fmtMinor,
  fmtMinorParts,
  fmtRate,
  fmtSignedMinor,
  normalizeText,
} from "@/lib/format";

const CUP = { code: "CUP", decimalPlaces: 0 };
const USD = { code: "USD", decimalPlaces: 2 };

describe("fmtMinor", () => {
  it("separa miles con espacio y pone el código al final", () => {
    expect(fmtMinor(4750, CUP)).toBe("4 750 CUP");
    expect(fmtMinor(1234567, CUP)).toBe("1 234 567 CUP");
  });

  it("omite decimales cuando son todo ceros", () => {
    expect(fmtMinor(25000, USD)).toBe("250 USD");
  });

  it("muestra decimales cuando existen", () => {
    expect(fmtMinor(25050, USD)).toBe("250.50 USD");
    expect(fmtMinor(1, USD)).toBe("0.01 USD");
  });

  it("maneja negativos", () => {
    expect(fmtMinor(-4750, CUP)).toBe("-4 750 CUP");
    expect(fmtMinor(-1250, USD)).toBe("-12.50 USD");
  });

  it("maneja cero", () => {
    expect(fmtMinor(0, CUP)).toBe("0 CUP");
    expect(fmtMinor(0, USD)).toBe("0 USD");
  });
});

describe("fmtMinorParts", () => {
  it("separa la cifra (con signo) del código de moneda", () => {
    expect(fmtMinorParts(4750, CUP)).toEqual({ amount: "4 750", code: "CUP" });
    expect(fmtMinorParts(-1250, USD)).toEqual({
      amount: "-12.50",
      code: "USD",
    });
  });

  it("recompone exactamente fmtMinor", () => {
    for (const minor of [0, 1, 25000, 25050, -4750, 1234567]) {
      const { amount, code } = fmtMinorParts(minor, USD);
      expect(`${amount} ${code}`).toBe(fmtMinor(minor, USD));
    }
  });
});

describe("fmtSignedMinor", () => {
  it("antepone + a los positivos", () => {
    expect(fmtSignedMinor(4750, CUP)).toBe("+4 750 CUP");
    expect(fmtSignedMinor(-4750, CUP)).toBe("-4 750 CUP");
    expect(fmtSignedMinor(0, CUP)).toBe("0 CUP");
  });
});

describe("fmtRate", () => {
  it("recorta ceros finales", () => {
    expect(fmtRate(4_355_000)).toBe("435.5");
    expect(fmtRate(4_350_000)).toBe("435");
  });

  it("conserva decimales significativos", () => {
    expect(fmtRate(10842)).toBe("1.0842");
    expect(fmtRate(23)).toBe("0.0023");
  });

  it("separa miles en la parte entera", () => {
    expect(fmtRate(12_345_678_900)).toBe("1 234 567.89");
  });
});

// Las fechas se construyen con componentes LOCALES y se formatean en la zona
// del proceso: el resultado no depende de la zona horaria de la máquina.
describe("fmtDate", () => {
  it("pinta día de dos dígitos, mes corto y año", () => {
    expect(fmtDate(new Date(2026, 11, 12))).toBe("12 dic 2026");
    expect(fmtDate(new Date(2026, 0, 5))).toBe("05 ene 2026");
  });

  it("ignora la hora: usa el día local", () => {
    expect(fmtDate(new Date(2026, 11, 12, 0, 0, 0))).toBe("12 dic 2026");
    expect(fmtDate(new Date(2026, 11, 12, 23, 59, 59))).toBe("12 dic 2026");
  });
});

describe("fmtDateTime", () => {
  it("añade la hora en 24 h con dos dígitos", () => {
    expect(fmtDateTime(new Date(2026, 11, 12, 14, 5))).toBe(
      "12 dic 2026, 14:05"
    );
    expect(fmtDateTime(new Date(2026, 0, 5, 9, 3))).toBe("05 ene 2026, 09:03");
  });

  it("empieza por la misma fecha que fmtDate", () => {
    const date = new Date(2026, 6, 7, 15, 30);
    expect(fmtDateTime(date).startsWith(fmtDate(date))).toBe(true);
  });
});

describe("normalizeText", () => {
  it("quita acentos y pasa a minúsculas", () => {
    expect(normalizeText("Pérez")).toBe("perez");
    expect(normalizeText("Alimentación")).toBe("alimentacion");
  });
});
