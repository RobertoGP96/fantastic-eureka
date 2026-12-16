import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LinkedCommitments,
  type LinkedDebtRow,
  type LinkedPlanRow,
} from "./linked-commitments";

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

const debt = (overrides: Partial<LinkedDebtRow> = {}): LinkedDebtRow => ({
  id: "d1",
  direction: "RECEIVABLE",
  description: "Préstamo moto",
  contactName: "Ana Pérez",
  remainingMinor: 2000,
  currency: CUP,
  ...overrides,
});

const plan = (overrides: Partial<LinkedPlanRow> = {}): LinkedPlanRow => ({
  id: "p1",
  kind: "PAY",
  description: "Alquiler",
  contactName: "Casero",
  frequency: "MONTHLY",
  amountMinor: 15000,
  currency: CUP,
  nextDueAt: new Date(2026, 11, 19, 12, 0),
  ...overrides,
});

describe("LinkedCommitments", () => {
  it("sin compromisos no pinta nada", () => {
    const { container } = render(<LinkedCommitments debts={[]} plans={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("cada deuda es UN enlace con el contacto, la descripción y lo pendiente", () => {
    render(<LinkedCommitments debts={[debt()]} plans={[]} />);
    expect(
      screen.getByRole("heading", { name: "Compromisos vinculados" })
    ).toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/deudas/d1");
    expect(links[0]).toHaveTextContent("Ana Pérez");
    expect(links[0]).toHaveTextContent("Préstamo moto");
    expect(links[0]).toHaveTextContent("2 000 CUP");
    expect(links[0]).toHaveTextContent("por cobrar");
  });

  it("una deuda que debo dice «por pagar»", () => {
    render(
      <LinkedCommitments debts={[debt({ direction: "PAYABLE" })]} plans={[]} />
    );
    expect(screen.getByText("por pagar")).toBeInTheDocument();
    expect(screen.queryByText("por cobrar")).toBeNull();
  });

  it("cada mensualidad enlaza a su detalle con sentido, contacto, frecuencia, cuota y vencimiento", () => {
    render(<LinkedCommitments debts={[]} plans={[plan()]} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/mensualidades/p1");
    expect(link).toHaveTextContent("Alquiler");
    // El sentido va en texto: el color de la tesela no basta.
    expect(link).toHaveTextContent("Pago · Casero · Mensual");
    expect(link).toHaveTextContent("15 000 CUP");
    expect(link).toHaveTextContent("En 3 días");
  });

  it("mensualidad sin contacto ni cuota pendiente", () => {
    render(
      <LinkedCommitments
        debts={[]}
        plans={[plan({ contactName: null, nextDueAt: null })]}
      />
    );
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("Pago · Sin contacto · Mensual");
    expect(link).toHaveTextContent("sin cuota pendiente");
  });

  it("una mensualidad que cobro lo dice en su subtítulo", () => {
    render(
      <LinkedCommitments debts={[]} plans={[plan({ kind: "COLLECT" })]} />
    );
    expect(screen.getByRole("link")).toHaveTextContent(
      "Cobro · Casero · Mensual"
    );
  });

  it("una cuota vencida se avisa en su badge", () => {
    render(
      <LinkedCommitments
        debts={[]}
        plans={[plan({ nextDueAt: new Date(2026, 11, 10, 12, 0) })]}
      />
    );
    expect(screen.getByText("Vencida hace 6 días")).toBeInTheDocument();
  });

  it("lista primero las deudas y después las mensualidades, en el orden recibido", () => {
    render(
      <LinkedCommitments
        debts={[debt(), debt({ id: "d2", contactName: "Luis" })]}
        plans={[plan(), plan({ id: "p2", description: "Internet" })]}
      />
    );
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    ).toEqual([
      "/deudas/d1",
      "/deudas/d2",
      "/mensualidades/p1",
      "/mensualidades/p2",
    ]);
  });
});
