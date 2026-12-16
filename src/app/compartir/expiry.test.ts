import { describe, expect, it } from "vitest";
import { expiryClockLabel, shareExpiryText } from "./expiry";

// Fechas locales: el formateo usa la zona del proceso, igual que el código.
const NOW = new Date(2026, 11, 16, 10, 0, 0);
const at = (ms: number) => new Date(NOW.getTime() + ms);
const HOUR = 3_600_000;
const MINUTE = 60_000;

describe("expiryClockLabel", () => {
  it("dice «Hoy» si se corta antes de medianoche", () => {
    expect(expiryClockLabel(at(4 * HOUR + 5 * MINUTE), NOW)).toBe("Hoy, 14:05");
  });

  it("dice «Mañana» si cruza la medianoche", () => {
    expect(expiryClockLabel(at(23 * HOUR + 30 * MINUTE), NOW)).toBe(
      "Mañana, 09:30"
    );
  });

  it("más allá de mañana pone el día", () => {
    expect(expiryClockLabel(new Date(2026, 11, 18, 9, 30), NOW)).toBe(
      "18 dic, 09:30"
    );
  });
});

describe("shareExpiryText", () => {
  it("vigente: tiempo restante en relativo y hora de corte", () => {
    expect(shareExpiryText(at(5 * HOUR + 20 * MINUTE + 59_000), NOW)).toEqual({
      label: "Vence en",
      value: "5 h 20 min",
      hint: "Hoy, 15:20",
      expired: false,
    });
  });

  it("en el último minuto no promete un minuto entero", () => {
    expect(shareExpiryText(at(40_000), NOW).value).toBe("menos de 1 min");
  });

  it("caducado (límite incluido): lo dice y explica qué hacer", () => {
    for (const expiresAt of [NOW, at(-HOUR)]) {
      const text = shareExpiryText(expiresAt, NOW);
      expect(text.expired).toBe(true);
      expect(text.label).toBe("Enlace");
      expect(text.value).toBe("Caducado");
      expect(text.hint).toMatch(/código nuevo/);
    }
  });
});
