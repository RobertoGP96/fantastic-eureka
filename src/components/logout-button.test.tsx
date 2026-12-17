// Tests de la fila «Cerrar sesión» de /mas: pasa por runAction y solo vuelve
// a habilitarse si el cierre falla.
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
  logoutUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// La server action importa Prisma (server-only): siempre mockeada aquí.
vi.mock("@/app/actions/auth-actions", () => ({
  logoutUser: mocks.logoutUser,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { LogoutButton } from "./logout-button";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("LogoutButton", () => {
  it("cierra la sesión, va al login y sigue deshabilitado mientras navega", async () => {
    mocks.logoutUser.mockResolvedValue({ success: true, data: undefined });
    render(<LogoutButton />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/auth/login"));
    expect(mocks.refresh).toHaveBeenCalled();
    const button = screen.getByRole("button", { name: "Cerrando sesión…" });
    expect(button).toBeDisabled();
    // Un segundo toque no relanza el cierre.
    fireEvent.click(button);
    expect(mocks.logoutUser).toHaveBeenCalledTimes(1);
  });

  it("si el servidor rechaza el cierre, avisa y deja reintentar", async () => {
    mocks.logoutUser.mockResolvedValue({
      success: false,
      error: "No se pudo cerrar la sesión",
    });
    render(<LogoutButton />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("No se pudo cerrar la sesión")
    );
    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
  });

  it("sin red no se queda colgado en «Cerrando sesión…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.logoutUser.mockRejectedValue(new Error("Failed to fetch"));
    render(<LogoutButton />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
  });
});
