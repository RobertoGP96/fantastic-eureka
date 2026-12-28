// Botón de eliminar (deuda, mensualidad, factura, comprobante, movimiento) con
// su confirmación en drawer. El ConfirmDrawer es el real; solo se dobla el
// drawer que lo aloja.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  showToast: vi.fn(),
  deleteDebt: vi.fn(),
  deletePlan: vi.fn(),
  deleteTransaction: vi.fn(),
  deleteInvoice: vi.fn(),
  deleteReceipt: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/components/form-drawer", () => import("@/test/form-drawer-double"));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/debt-actions", () => ({ deleteDebt: mocks.deleteDebt }));
vi.mock("@/app/actions/plan-actions", () => ({ deletePlan: mocks.deletePlan }));
vi.mock("@/app/actions/transaction-actions", () => ({
  deleteTransaction: mocks.deleteTransaction,
}));
vi.mock("@/app/actions/invoice-actions", () => ({
  deleteInvoice: mocks.deleteInvoice,
}));
vi.mock("@/app/actions/receipt-actions", () => ({
  deleteReceipt: mocks.deleteReceipt,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { DeleteEntityButton } from "./delete-entity-button";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Abre la confirmación y devuelve las consultas acotadas a ella. */
function openConfirm(button: string, title: string) {
  fireEvent.click(screen.getByRole("button", { name: button }));
  return within(screen.getByRole("dialog", { name: title }));
}

describe("DeleteEntityButton", () => {
  it("explica el alcance y no borra nada hasta confirmar", () => {
    render(<DeleteEntityButton kind="debt" targetId="d1" />);
    expect(screen.queryByRole("dialog")).toBeNull();

    const dialog = openConfirm("Eliminar deuda", "¿Eliminar la deuda?");
    expect(
      dialog.getByText(/los movimientos de las cuentas se conservan/)
    ).toBeInTheDocument();

    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.deleteDebt).not.toHaveBeenCalled();
  });

  it.each([
    {
      kind: "debt" as const,
      button: "Eliminar deuda",
      title: "¿Eliminar la deuda?",
      action: "deleteDebt" as const,
      toast: "Deuda eliminada",
      href: "/deudas",
    },
    {
      kind: "plan" as const,
      button: "Eliminar mensualidad",
      title: "¿Eliminar la mensualidad?",
      action: "deletePlan" as const,
      toast: "Mensualidad eliminada",
      href: "/mensualidades",
    },
    {
      kind: "invoice" as const,
      button: "Eliminar factura",
      title: "¿Eliminar la factura?",
      action: "deleteInvoice" as const,
      toast: "Factura eliminada",
      href: "/facturas",
    },
    {
      kind: "receipt" as const,
      button: "Eliminar comprobante",
      title: "¿Eliminar el comprobante?",
      action: "deleteReceipt" as const,
      toast: "Comprobante eliminado",
      href: "/comprobantes",
    },
    {
      kind: "transaction" as const,
      button: "Eliminar movimiento",
      title: "¿Eliminar el movimiento?",
      action: "deleteTransaction" as const,
      toast: "Movimiento eliminado",
      href: "/movimientos",
    },
  ])(
    "$kind: llama SOLO a su action, avisa y vuelve a $href",
    async ({ kind, button, title, action, toast, href }) => {
      mocks[action].mockResolvedValue({ success: true, data: undefined });
      render(<DeleteEntityButton kind={kind} targetId="x1" />);

      fireEvent.click(
        openConfirm(button, title).getByRole("button", { name: "Eliminar" })
      );

      await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(href));
      expect(mocks.showToast).toHaveBeenCalledWith(toast);
      const called = (
        [
          "deleteDebt",
          "deletePlan",
          "deleteInvoice",
          "deleteReceipt",
          "deleteTransaction",
        ] as const
      ).filter((name) => mocks[name].mock.calls.length > 0);
      expect(called).toEqual([action]);
      expect(mocks[action]).toHaveBeenCalledWith("x1");
    }
  );

  it("tras el borrado sigue bloqueado mientras navega (un segundo toque no lo repite)", async () => {
    mocks.deleteDebt.mockResolvedValue({ success: true, data: undefined });
    render(<DeleteEntityButton kind="debt" targetId="d1" />);

    const dialog = openConfirm("Eliminar deuda", "¿Eliminar la deuda?");
    fireEvent.click(dialog.getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
    const busy = dialog.getByRole("button", { name: "Eliminando…" });
    expect(busy).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(busy);
    expect(mocks.deleteDebt).toHaveBeenCalledTimes(1);
  });

  it("si el servicio lo rechaza enseña el motivo en el drawer y deja reintentar", async () => {
    mocks.deleteTransaction.mockResolvedValue({
      success: false,
      error: "El ajuste pertenece a un arqueo",
    });
    render(<DeleteEntityButton kind="transaction" targetId="t1" />);

    const dialog = openConfirm("Eliminar movimiento", "¿Eliminar el movimiento?");
    fireEvent.click(dialog.getByRole("button", { name: "Eliminar" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "El ajuste pertenece a un arqueo"
    );
    expect(dialog.getByRole("button", { name: "Eliminar" })).toBeEnabled();
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja colgado en «Eliminando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.deletePlan.mockRejectedValue(new Error("Failed to fetch"));
    render(<DeleteEntityButton kind="plan" targetId="p1" />);

    const dialog = openConfirm(
      "Eliminar mensualidad",
      "¿Eliminar la mensualidad?"
    );
    fireEvent.click(dialog.getByRole("button", { name: "Eliminar" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(dialog.getByRole("button", { name: "Eliminar" })).toBeEnabled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
