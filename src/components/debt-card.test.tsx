import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DebtCardData } from "@/lib/debt-cards";
import { ClosedDebtRow, DebtCard } from "./debt-card";

// «Hoy» fijo: el badge de la próxima cuota cuenta los días contra el reloj.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CUP = { code: "CUP", decimalPlaces: 0 };

/** Deuda por cobrar de 3 000 CUP con 1 000 abonados y cuota en 30 días. */
function debt(overrides: Partial<DebtCardData> = {}): DebtCardData {
  return {
    id: "d1",
    contactId: "c1",
    contactName: "Cliente Prueba",
    description: "Préstamo moto",
    direction: "RECEIVABLE",
    status: "OPEN",
    currencyId: "cur-cup",
    currency: CUP,
    totalMinor: 3000,
    paidMinor: 1000,
    remainingMinor: 2000,
    pct: 33,
    nextDueAt: new Date(2026, 11, 16 + 30, 12, 0),
    ...overrides,
  };
}

/** La tesela cuadrada con la flecha (variante `hideContact`). */
const tileOf = () =>
  screen.getByRole("link").querySelector("svg")!.parentElement!;

// Contrato de /deudas (e2e/deuda-plan.spec.ts): cada deuda abierta es UN
// enlace, localizado por el nombre del contacto, con todo su texto dentro.
describe("DebtCard", () => {
  it("es un único enlace al detalle con todo el texto de la deuda", () => {
    render(<DebtCard debt={debt()} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);

    const link = screen.getByRole("link", { name: /Cliente Prueba/ });
    expect(link).toHaveAttribute("href", "/deudas/d1");
    expect(link).toHaveTextContent("Préstamo moto");
    // El pendiente, no el total.
    expect(link).toHaveTextContent("2 000 CUP");
  });

  it("la frase del abonado vive entera en UN elemento", () => {
    render(<DebtCard debt={debt()} />);
    // getByText casa el texto COMPLETO de un elemento: si la frase se
    // partiera en varios nodos, no la encontraría.
    expect(
      screen.getByText("Abonado 1 000 CUP de 3 000 CUP (33%)")
    ).toBeInTheDocument();
  });

  it("la dirección va en minúsculas bajo el pendiente", () => {
    const { rerender } = render(<DebtCard debt={debt()} />);
    expect(screen.getByText("por cobrar")).toBeInTheDocument();
    expect(screen.queryByText("Por cobrar")).toBeNull();

    rerender(<DebtCard debt={debt({ direction: "PAYABLE" })} />);
    expect(screen.getByText("por pagar")).toBeInTheDocument();
    expect(screen.queryByText("por cobrar")).toBeNull();
  });

  it("anuncia la próxima cuota en un solo texto, con el tono de su urgencia", () => {
    const { rerender } = render(<DebtCard debt={debt()} />);
    expect(screen.getByText("Próxima cuota · En 30 días")).toBeInTheDocument();

    rerender(
      <DebtCard debt={debt({ nextDueAt: new Date(2026, 11, 13, 12, 0) })} />
    );
    expect(
      screen.getByText("Próxima cuota · Vencida hace 3 días").className
    ).toContain("bg-danger-bg");
  });

  it("sin abonos ni cuota no pinta avance ni badge", () => {
    render(
      <DebtCard
        debt={debt({
          paidMinor: 0,
          remainingMinor: 3000,
          pct: 0,
          nextDueAt: null,
        })}
      />
    );
    expect(screen.queryByText(/Abonado/)).toBeNull();
    expect(screen.queryByText(/Próxima cuota/)).toBeNull();
    expect(screen.getByRole("link")).toHaveTextContent("3 000 CUP");
  });

  it("el avatar lleva las iniciales, oculto a lectores, con el tono de la dirección", () => {
    const { rerender } = render(<DebtCard debt={debt()} />);
    const avatar = screen.getByText("CP");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar.className).toContain("bg-ok-bg");

    // Lo que debo ya no es ámbar: acento, como en /mensualidades.
    rerender(<DebtCard debt={debt({ direction: "PAYABLE" })} />);
    const payable = screen.getByText("CP");
    expect(payable.className).toContain("bg-chip");
    expect(payable.className).not.toContain("warn");
  });

  it("por defecto: contacto de título, descripción debajo", () => {
    render(<DebtCard debt={debt()} />);
    expect(screen.getByText("Cliente Prueba").className).toContain(
      "font-medium"
    );
    expect(screen.getByText("Préstamo moto").className).toContain(
      "text-muted"
    );
  });

  it("`hideContact`: descripción de título, total debajo y flecha en vez de iniciales", () => {
    const { rerender } = render(<DebtCard debt={debt()} hideContact />);
    const link = screen.getByRole("link", { name: /Préstamo moto/ });
    expect(link).toHaveAttribute("href", "/deudas/d1");
    expect(screen.getByText("Préstamo moto").className).toContain(
      "font-medium"
    );
    expect(screen.getByText("Total 3 000 CUP")).toBeInTheDocument();
    // El contacto ya es el título de la página que usa esta variante: ni su
    // nombre ni sus iniciales se repiten en cada fila.
    expect(screen.queryByText("Cliente Prueba")).toBeNull();
    expect(screen.queryByText("CP")).toBeNull();
    // La flecha es decorativa y lleva el mismo tono que llevaría el avatar.
    expect(tileOf()).toHaveAttribute("aria-hidden", "true");
    expect(tileOf().className).toContain("bg-ok-bg");
    // El resto de la fila no cambia: la dirección sigue en texto.
    expect(link).toHaveTextContent("2 000 CUP");
    expect(screen.getByText("por cobrar")).toBeInTheDocument();
    expect(
      screen.getByText("Abonado 1 000 CUP de 3 000 CUP (33%)")
    ).toBeInTheDocument();

    rerender(<DebtCard debt={debt({ direction: "PAYABLE" })} hideContact />);
    expect(tileOf().className).toContain("bg-chip");
    expect(tileOf().className).not.toContain("warn");
  });

  it("`stacked` no pasa a tres columnas en escritorio", () => {
    const { rerender } = render(<DebtCard debt={debt()} />);
    expect(screen.getByRole("link").className).toContain("@4xl/main:grid-cols");

    rerender(<DebtCard debt={debt()} stacked />);
    expect(screen.getByRole("link").className).not.toContain(
      "@4xl/main:grid-cols"
    );
  });
});

describe("ClosedDebtRow", () => {
  it("deuda saldada: un enlace con el TOTAL y su badge", () => {
    render(
      <ClosedDebtRow
        debt={debt({
          status: "PAID",
          paidMinor: 3000,
          remainingMinor: 0,
          pct: 100,
          nextDueAt: null,
        })}
      />
    );
    const link = screen.getByRole("link", { name: /Cliente Prueba/ });
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(link).toHaveAttribute("href", "/deudas/d1");
    expect(link).toHaveTextContent("3 000 CUP");
    expect(screen.getByText("Saldada").className).toContain("bg-ok-bg");
    // Sin color ni «por cobrar» bajo el monto, la dirección va escrita
    // delante de la descripción.
    expect(screen.getByText("Por cobrar · Préstamo moto")).toBeInTheDocument();
    // Cerrada: sin avance ni dirección bajo el monto.
    expect(screen.queryByText(/Abonado/)).toBeNull();
    expect(screen.queryByText("por cobrar")).toBeNull();
  });

  it("deuda cancelada: badge neutro y avatar neutro", () => {
    render(
      <ClosedDebtRow
        debt={debt({ status: "CANCELLED", direction: "PAYABLE" })}
      />
    );
    expect(screen.getByText("Cancelada").className).toContain("bg-subtle");
    expect(screen.getByText("CP").className).toContain("bg-subtle");
    expect(screen.getByText("Por pagar · Préstamo moto")).toBeInTheDocument();
  });

  it("`hideContact`: descripción de título y la dirección como subtítulo entero", () => {
    render(
      <ClosedDebtRow
        debt={debt({ status: "PAID", direction: "PAYABLE" })}
        hideContact
      />
    );
    expect(
      screen.getByRole("link", { name: /Préstamo moto/ })
    ).toHaveTextContent("Por pagar");
    // La dirección no se antepone a nada.
    expect(screen.getByText("Por pagar")).toBeInTheDocument();
    expect(screen.queryByText("Cliente Prueba")).toBeNull();
    expect(screen.getByText("Saldada")).toBeInTheDocument();
    // Cerrada: tesela neutra, sea por cobrar o por pagar.
    expect(tileOf().className).toContain("bg-subtle");
  });
});
