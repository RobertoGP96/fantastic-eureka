import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Solo el tipo: el módulo real es server-only (Prisma).
import type { UpcomingInstallment } from "@/lib/debts";
import { UpcomingInstallments } from "./upcoming-installments";

// «Hoy» fijo: los badges cuentan los días contra el reloj.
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
const inDays = (n: number) => new Date(2026, 11, 16 + n, 12, 0);

// Solo los campos que la sección lee de cada cuota.
const ROWS = [
  {
    // Cuota de un plan de DEUDA: sin contacto propio, hereda el de la deuda.
    id: "i1",
    dueAt: inDays(0),
    amountMinor: 1000,
    plan: {
      id: "p1",
      debtId: "d1",
      kind: "COLLECT",
      description: "Préstamo moto",
      currency: CUP,
      contact: null,
      debt: { contact: { name: "Cliente Prueba" } },
    },
  },
  {
    // Mensualidad suelta, vencida, sin contacto.
    id: "i2",
    dueAt: inDays(-2),
    amountMinor: 2500,
    plan: {
      id: "p2",
      debtId: null,
      kind: "PAY",
      description: "Renta",
      currency: CUP,
      contact: null,
      debt: null,
    },
  },
] as unknown as UpcomingInstallment[];

// Contrato de Inicio (e2e/deuda-plan.spec.ts): una <section> con el
// encabezado «Próximos vencimientos» y cada cuota como UN solo enlace.
describe("UpcomingInstallments", () => {
  it("sin cuotas no pinta la sección", () => {
    const { container } = render(<UpcomingInstallments rows={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("es una única <section> con su encabezado", () => {
    const { container } = render(
      <UpcomingInstallments rows={ROWS} className="col-span-4" />
    );
    const sections = container.querySelectorAll("section");
    expect(sections).toHaveLength(1);
    expect(sections[0].className).toContain("col-span-4");
    expect(
      within(sections[0]).getByRole("heading", {
        name: "Próximos vencimientos",
      })
    ).toBeInTheDocument();
  });

  it("cada cuota es un enlace con descripción, contacto, monto y vencimiento", () => {
    render(<UpcomingInstallments rows={ROWS} />);
    const row = screen.getByRole("link", { name: /Préstamo moto/ });
    expect(row).toHaveTextContent("Cobro · Cliente Prueba");
    expect(row).toHaveTextContent("1 000 CUP");
    expect(row).toHaveTextContent("Vence hoy");
    // Encabezado («Ver mensualidades») + un enlace por cuota, ni uno más.
    expect(screen.getAllByRole("link")).toHaveLength(ROWS.length + 1);
  });

  it("la cuota de un plan de deuda abre la deuda, sin parámetros", () => {
    render(<UpcomingInstallments rows={ROWS} />);
    expect(
      screen.getByRole("link", { name: /Préstamo moto/ })
    ).toHaveAttribute("href", "/deudas/d1");
    expect(screen.getByRole("link", { name: /Renta/ })).toHaveAttribute(
      "href",
      "/mensualidades/p2"
    );
  });

  it("sin contacto el subtítulo es solo el tipo; vencida va en rojo", () => {
    render(<UpcomingInstallments rows={ROWS} />);
    const row = screen.getByRole("link", { name: /Renta/ });
    expect(within(row).getByText("Pago")).toBeInTheDocument();
    expect(within(row).getByText("Vencida hace 2 días").className).toContain(
      "bg-danger-bg"
    );
    expect(row.querySelector("svg")!.parentElement!.className).toContain(
      "bg-danger-bg"
    );
  });

  it("al día: el tono de la tesela sigue al tipo (cobro en verde)", () => {
    render(<UpcomingInstallments rows={ROWS} />);
    const row = screen.getByRole("link", { name: /Préstamo moto/ });
    expect(row.querySelector("svg")!.parentElement!.className).toContain(
      "bg-ok-bg"
    );
  });

  it("enlaza al listado de mensualidades", () => {
    render(<UpcomingInstallments rows={ROWS} />);
    expect(
      screen.getByRole("link", { name: "Ver mensualidades" })
    ).toHaveAttribute("href", "/mensualidades");
  });
});
