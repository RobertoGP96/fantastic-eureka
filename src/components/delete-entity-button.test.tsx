// Tests del botón de eliminar con confirmación inline (deuda, mensualidad,
// movimiento y contacto).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  showToast: vi.fn(),
  deleteContact: vi.fn(),
  deleteDebt: vi.fn(),
  deletePlan: vi.fn(),
  deleteTransaction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/contact-actions", () => ({
  deleteContact: mocks.deleteContact,
}));
vi.mock("@/app/actions/debt-actions", () => ({ deleteDebt: mocks.deleteDebt }));
vi.mock("@/app/actions/plan-actions", () => ({ deletePlan: mocks.deletePlan }));
vi.mock("@/app/actions/transaction-actions", () => ({
  deleteTransaction: mocks.deleteTransaction,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { DeleteEntityButton } from "./delete-entity-button";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const confirm = (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
};

describe("DeleteEntityButton", () => {
  it("contacto: avisa de qué pasa con sus mensualidades antes de borrar", () => {
    render(<DeleteEntityButton kind="contact" targetId="c1" />);

    fireEvent.click(screen.getByRole("button", { name: "Eliminar contacto" }));

    expect(screen.getByText(/quedan «Sin contacto»/)).toBeInTheDocument();
    expect(mocks.deleteContact).not.toHaveBeenCalled();
  });

  it("contacto: al confirmar lo borra, avisa y vuelve a /contactos", async () => {
    mocks.deleteContact.mockResolvedValue({ success: true, data: { id: "c1" } });
    render(<DeleteEntityButton kind="contact" targetId="c1" />);

    confirm("Eliminar contacto");

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/contactos"));
    expect(mocks.deleteContact).toHaveBeenCalledWith("c1");
    expect(mocks.showToast).toHaveBeenCalledWith("Contacto eliminado");
  });

  it("tras un borrado correcto los botones siguen deshabilitados mientras navega", async () => {
    mocks.deleteDebt.mockResolvedValue({ success: true, data: undefined });
    render(<DeleteEntityButton kind="debt" targetId="d1" />);

    confirm("Eliminar deuda");

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/deudas"));
    // Un segundo toque no puede relanzar el borrado.
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    expect(mocks.deleteDebt).toHaveBeenCalledTimes(1);
  });

  it("si el servicio lo rechaza muestra el motivo y vuelve al botón inicial", async () => {
    mocks.deleteContact.mockResolvedValue({
      success: false,
      error: "Este contacto tiene deudas: elimínalas o fusiónalo con otro contacto",
    });
    render(<DeleteEntityButton kind="contact" targetId="c1" />);

    confirm("Eliminar contacto");

    const button = await screen.findByRole("button", { name: "Eliminar contacto" });
    expect(button).toBeEnabled();
    expect(mocks.showToast).toHaveBeenCalledWith(
      "Este contacto tiene deudas: elimínalas o fusiónalo con otro contacto"
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja colgado en «guardando»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.deletePlan.mockRejectedValue(new Error("Failed to fetch"));
    render(<DeleteEntityButton kind="plan" targetId="p1" />);

    confirm("Eliminar mensualidad");

    const button = await screen.findByRole("button", {
      name: "Eliminar mensualidad",
    });
    expect(button).toBeEnabled();
    expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("cada tipo llama a su propia action", async () => {
    mocks.deleteTransaction.mockResolvedValue({ success: true, data: undefined });
    render(<DeleteEntityButton kind="transaction" targetId="t1" />);

    confirm("Eliminar movimiento");

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/movimientos"));
    expect(mocks.deleteTransaction).toHaveBeenCalledWith("t1");
    expect(mocks.deleteDebt).not.toHaveBeenCalled();
    expect(mocks.deletePlan).not.toHaveBeenCalled();
    expect(mocks.deleteContact).not.toHaveBeenCalled();
  });
});
