import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InvoiceCardData } from "@/lib/invoice-cards";
import { ClosedInvoiceRow, InvoiceCard } from "./invoice-card";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const invoice = (over: Partial<InvoiceCardData> = {}): InvoiceCardData => ({
  id: "f1",
  direction: "PAYABLE",
  status: "OPEN",
  number: "A-1",
  description: "Electricidad",
  contactId: "c1",
  contactName: "Empresa Eléctrica",
  currencyId: "cup",
  currency: { code: "CUP", decimalPlaces: 0 },
  totalMinor: 1000,
  paidMinor: 400,
  remainingMinor: 600,
  pct: 40,
  dueAt: new Date(2026, 11, 16, 12),
  itemCount: 0,
  ...over,
});

describe("filas de factura", () => {
  it("la pendiente es un solo enlace con lo que falta, el avance y el vencimiento", () => {
    render(<InvoiceCard invoice={invoice()} />);
    const row = screen.getByRole("link");
    expect(row).toHaveAttribute("href", "/facturas/f1");
    for (const text of [
      "Electricidad",
      "N.º A-1 · Empresa Eléctrica",
      "600 CUP",
      "por pagar",
      "Pagado 400 CUP de 1 000 CUP (40%)",
      "Vence hoy",
    ]) {
      expect(row).toHaveTextContent(text);
    }
  });

  it("dice cuántos gastos agrupa", () => {
    render(<InvoiceCard invoice={invoice({ itemCount: 3 })} />);
    expect(screen.getByRole("link")).toHaveTextContent(
      "N.º A-1 · Empresa Eléctrica · 3 gastos"
    );
  });

  it("la cerrada dice el total, la dirección y cómo acabó", () => {
    render(
      <ClosedInvoiceRow
        invoice={invoice({ direction: "RECEIVABLE", status: "PAID" })}
      />
    );
    const row = screen.getByRole("link");
    expect(row).toHaveTextContent("1 000 CUP");
    expect(row).toHaveTextContent("Por cobrar · N.º A-1 · Empresa Eléctrica");
    expect(row).toHaveTextContent("Cobrada");
  });
});
