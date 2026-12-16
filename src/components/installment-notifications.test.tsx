import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpcomingInstallment } from "@/lib/debts";
import { toInstallmentNotices } from "./installment-notifications";
import { NotificationsBell } from "./notifications-bell";

// El módulo real es server-only (Prisma): aquí solo interesa el mapeo.
vi.mock("@/lib/debts", () => ({ upcomingInstallments: vi.fn() }));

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

describe("toInstallmentNotices", () => {
  it("resuelve en el servidor todo lo que la campana pinta", () => {
    expect(toInstallmentNotices([DEBT_PLAN, LOOSE_PLAN])).toEqual([
      {
        id: "i1",
        // La cuota de un plan de deuda abre la deuda.
        href: "/deudas/d1",
        title: "Préstamo moto",
        subtitle: "Cobro · Cliente Prueba",
        amountText: "1 000 CUP",
        dueText: "Vence hoy",
        kind: "COLLECT",
        dueTone: "warn",
        overdue: false,
      },
      {
        id: "i2",
        href: "/mensualidades/p2",
        title: "Renta",
        subtitle: "Pago",
        amountText: "1 000 CUP",
        dueText: "Vencida hace 2 días",
        kind: "PAY",
        dueTone: "danger",
        overdue: true,
      },
    ]);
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
        name: "Notificaciones: 2 mensualidades por vencer",
      })
    ).toHaveTextContent("2");
  });

  it("con un solo aviso lo dice en singular", () => {
    render(<NotificationsBell items={toInstallmentNotices([DEBT_PLAN])} />);
    expect(
      screen.getByRole("button", {
        name: "Notificaciones: 1 mensualidad por vencer",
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
});
