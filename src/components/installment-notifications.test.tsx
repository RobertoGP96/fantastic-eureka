import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpcomingInstallment } from "@/lib/debts";
import type { InvoiceCardData } from "@/lib/invoice-cards";
import { toInstallmentNotices } from "./installment-notifications";
import { NotificationsBell } from "./notifications-bell";

// El módulo real es server-only (Prisma): aquí solo interesa el mapeo.
vi.mock("@/lib/debts", () => ({ upcomingInstallments: vi.fn() }));
vi.mock("@/lib/invoices", () => ({ upcomingInvoices: vi.fn() }));

// «Hoy» fijo: los textos de vencimiento se resuelven contra el reloj.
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

function installment(
  id: string,
  days: number,
  plan: Record<string, unknown>
): UpcomingInstallment {
  return {
    id,
    dueAt: inDays(days),
    amountMinor: 1000,
    plan: { currency: CUP, contact: null, debt: null, ...plan },
  } as unknown as UpcomingInstallment;
}

const DEBT_PLAN = installment("i1", 0, {
  id: "p1",
  debtId: "d1",
  kind: "COLLECT",
  description: "Préstamo moto",
  debt: { contact: { name: "Cliente Prueba" } },
});
const LOOSE_PLAN = installment("i2", -2, {
  id: "p2",
  debtId: null,
  kind: "PAY",
  description: "Renta",
});

const INVOICE: InvoiceCardData = {
  id: "f1",
  direction: "PAYABLE",
  status: "OPEN",
  number: null,
  description: "Electricidad",
  contactId: "c1",
  contactName: "Empresa Eléctrica",
  currencyId: "cup",
  currency: CUP,
  totalMinor: 1000,
  paidMinor: 400,
  remainingMinor: 600,
  pct: 40,
  dueAt: inDays(-1),
  itemCount: 0,
};

describe("toInstallmentNotices", () => {
  it("resuelve en el servidor todo lo que la campana pinta, por fecha", () => {
    expect(toInstallmentNotices([DEBT_PLAN, LOOSE_PLAN])).toEqual([
      {
        id: "i2",
        href: "/mensualidades/p2",
        title: "Renta",
        subtitle: "Pago",
        amountText: "1 000 CUP",
        dueText: "Vencida hace 2 días",
        source: "installment",
        kind: "PAY",
        dueTone: "danger",
        overdue: true,
      },
      {
        id: "i1",
        // La cuota de un plan de deuda abre la deuda.
        href: "/deudas/d1",
        title: "Préstamo moto",
        subtitle: "Cobro · Cliente Prueba",
        amountText: "1 000 CUP",
        dueText: "Vence hoy",
        source: "installment",
        kind: "COLLECT",
        dueTone: "warn",
        overdue: false,
      },
    ]);
  });

  it("intercala las facturas con lo que falta por pagar", () => {
    const notices = toInstallmentNotices([LOOSE_PLAN, DEBT_PLAN], [INVOICE]);
    expect(notices.map((notice) => notice.title)).toEqual([
      "Renta",
      "Electricidad",
      "Préstamo moto",
    ]);
    expect(notices[1]).toMatchObject({
      href: "/facturas/f1",
      subtitle: "Factura por pagar · Empresa Eléctrica",
      amountText: "600 CUP",
      kind: "PAY",
      source: "invoice",
      overdue: true,
    });
  });

  it("recorta a 8 avisos", () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      installment(`i${index}`, index, {
        id: `p${index}`,
        debtId: null,
        kind: "PAY",
        description: `Plan ${index}`,
      })
    );
    const notices = toInstallmentNotices(many);
    expect(notices).toHaveLength(8);
    expect(notices.at(-1)?.title).toBe("Plan 7");
  });
});

describe("NotificationsBell", () => {
  it("cuenta los avisos en la campana", () => {
    render(
      <NotificationsBell
        items={toInstallmentNotices([DEBT_PLAN, LOOSE_PLAN])}
      />
    );
    expect(
      screen.getByRole("button", {
        name: "Notificaciones: 2 vencimientos",
      })
    ).toHaveTextContent("2");
  });

  it("con un solo aviso lo dice en singular", () => {
    render(<NotificationsBell items={toInstallmentNotices([DEBT_PLAN])} />);
    expect(
      screen.getByRole("button", {
        name: "Notificaciones: 1 vencimiento",
      })
    ).toHaveTextContent("1");
  });

  it("el menú lista los avisos y enlaza a /mensualidades", () => {
    render(
      <NotificationsBell
        items={toInstallmentNotices([DEBT_PLAN, LOOSE_PLAN])}
      />
    );
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });

    const debtRow = screen.getByRole("menuitem", { name: /Préstamo moto/ });
    expect(debtRow).toHaveAttribute("href", "/deudas/d1");
    expect(debtRow).toHaveTextContent("Cobro · Cliente Prueba");
    expect(debtRow).toHaveTextContent("1 000 CUP");
    expect(debtRow).toHaveTextContent("Vence hoy");
    // El ítem del menú es font-medium: el subtítulo no debe heredarlo.
    expect(screen.getByText("Cobro · Cliente Prueba").className).toContain(
      "font-normal"
    );

    // El menú va de mensualidades: su «ver todo» no lleva a /deudas.
    expect(
      screen.getByRole("menuitem", { name: "Ver mensualidades" })
    ).toHaveAttribute("href", "/mensualidades");
    expect(screen.queryByText(/Ver todas las deudas/)).toBeNull();
  });

  it("con facturas añade su enlace; sin ellas, no", () => {
    render(<NotificationsBell items={toInstallmentNotices([], [INVOICE])} />);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    expect(
      screen.getByRole("menuitem", { name: "Ver facturas" })
    ).toHaveAttribute("href", "/facturas");
    cleanup();

    render(<NotificationsBell items={toInstallmentNotices([DEBT_PLAN])} />);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: "Ver facturas" })).toBeNull();
  });
});
