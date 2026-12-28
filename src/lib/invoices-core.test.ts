import { describe, expect, it } from "vitest";
import {
  compareInvoicesByUrgency,
  invoiceAmountOfMovement,
  invoiceKind,
  invoicePaidLabel,
  invoiceStatusFor,
  invoiceStatusLabel,
  invoiceSubtitle,
  invoiceTone,
} from "./invoices-core";

describe("estado de una factura", () => {
  it("queda pagada al cubrir el total y abierta si falta algo", () => {
    expect(invoiceStatusFor(1000, 999)).toBe("OPEN");
    expect(invoiceStatusFor(1000, 1000)).toBe("PAID");
  });

  it("el rótulo distingue pago y cobro, y el pago parcial", () => {
    const label = (direction: string, status: string, paidMinor = 0) =>
      invoiceStatusLabel({ direction, status, paidMinor });
    expect(label("PAYABLE", "OPEN")).toBe("Pendiente");
    expect(label("PAYABLE", "OPEN", 5)).toBe("Pagada en parte");
    expect(label("RECEIVABLE", "OPEN", 5)).toBe("Cobrada en parte");
    expect(label("PAYABLE", "PAID", 9)).toBe("Pagada");
    expect(label("RECEIVABLE", "PAID", 9)).toBe("Cobrada");
    // Anulada con pagos sigue siendo «Anulada».
    expect(label("PAYABLE", "CANCELLED", 5)).toBe("Anulada");
  });

  it("vencida es danger, salvo que ya esté cerrada", () => {
    expect(invoiceTone("PAYABLE")).toBe("brand");
    expect(invoiceTone("RECEIVABLE")).toBe("ok");
    expect(invoiceTone("PAYABLE", { overdue: true })).toBe("danger");
    expect(invoiceTone("PAYABLE", { status: "PAID", overdue: true })).toBe(
      "neutral"
    );
  });
});

describe("textos", () => {
  it("frase del avance", () => {
    expect(invoicePaidLabel("PAYABLE", "50 CUP", "200 CUP", 25)).toBe(
      "Pagado 50 CUP de 200 CUP (25%)"
    );
    expect(invoicePaidLabel("RECEIVABLE", "0 CUP", "200 CUP", 0)).toBe(
      "Cobrado 0 CUP de 200 CUP (0%)"
    );
  });

  it("subtítulo con lo que haya", () => {
    const base = { direction: "PAYABLE", number: null, contactName: null };
    expect(invoiceSubtitle(base)).toBe("Factura por pagar");
    expect(invoiceSubtitle({ ...base, number: "A-1" })).toBe("N.º A-1");
    expect(
      invoiceSubtitle({ ...base, number: "A-1", contactName: "Ana" })
    ).toBe("N.º A-1 · Ana");
  });

  it("pagar es gasto y cobrar es ingreso", () => {
    expect(invoiceKind("PAYABLE")).toBe("EXPENSE");
    expect(invoiceKind("RECEIVABLE")).toBe("INCOME");
  });
});

describe("compareInvoicesByUrgency", () => {
  it("vencimiento, luego pendiente, luego concepto; sin fecha al final", () => {
    const row = (description: string, day: number | null, remainingMinor = 1) => ({
      description,
      remainingMinor,
      dueAt: day === null ? null : new Date(2026, 11, day),
    });
    const sorted = [
      row("sin fecha", null, 99),
      row("b", 20),
      row("a", 20),
      row("grande", 20, 50),
      row("vencida", 1),
    ].sort(compareInvoicesByUrgency);
    expect(sorted.map((r) => r.description)).toEqual([
      "vencida",
      "grande",
      "a",
      "b",
      "sin fecha",
    ]);
  });
});

describe("invoiceAmountOfMovement", () => {
  it("en otra divisa cuenta el monto original, no lo que salió", () => {
    expect(
      invoiceAmountOfMovement({ amountMinor: 40000, counterAmountMinor: 100 })
    ).toBe(100);
    expect(
      invoiceAmountOfMovement({ amountMinor: 700, counterAmountMinor: null })
    ).toBe(700);
  });
});
