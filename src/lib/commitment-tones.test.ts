import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { describe, expect, it } from "vitest";
import {
  TILE_TONE,
  TONE_INK,
  debtIcon,
  debtTone,
  planIcon,
  planTone,
} from "./commitment-tones";

describe("mapa de tonos de compromisos", () => {
  it("deuda: me deben → ok, debo → brand (nunca ámbar), cerrada → neutral", () => {
    expect(debtTone("RECEIVABLE")).toBe("ok");
    expect(debtTone("PAYABLE")).toBe("brand");
    expect(debtTone("RECEIVABLE", "PAID")).toBe("neutral");
    expect(debtTone("PAYABLE", "CANCELLED")).toBe("neutral");
  });

  it("mensualidad: cobro → ok, pago → brand, vencida → danger", () => {
    expect(planTone("COLLECT")).toBe("ok");
    expect(planTone("PAY")).toBe("brand");
    expect(planTone("PAY", { overdue: true })).toBe("danger");
    expect(planTone("COLLECT", { overdue: true })).toBe("danger");
  });

  it("mensualidad finalizada → neutral aunque le quedara una cuota vencida", () => {
    expect(planTone("PAY", { active: false, overdue: true })).toBe("neutral");
  });

  it("la flecha sigue al dinero: entra (↙) o sale (↗)", () => {
    expect(debtIcon("RECEIVABLE")).toBe(ArrowDownLeft);
    expect(debtIcon("PAYABLE")).toBe(ArrowUpRight);
    expect(planIcon("COLLECT")).toBe(ArrowDownLeft);
    expect(planIcon("PAY")).toBe(ArrowUpRight);
  });

  it("ningún tono usa el ámbar: queda para avisos y contadores", () => {
    for (const classes of [...Object.values(TILE_TONE), ...Object.values(TONE_INK)]) {
      expect(classes).not.toMatch(/warn|gold/);
    }
  });
});
