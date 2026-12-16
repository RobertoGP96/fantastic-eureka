// Tests del cierre de sesión de los menús de usuario (cabecera de Inicio en
// móvil y bloque de usuario de la barra lateral): pasa por runAction y solo
// navega al login si el cierre salió bien.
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
import { initials, useLogout } from "./user-menu";

// El hook se prueba con un botón propio: abrir el menú de Radix en jsdom no
// aporta nada a lo que se comprueba aquí.
function LogoutProbe() {
  const logout = useLogout();
  return (
    <button type="button" onClick={() => void logout()}>
      Cerrar sesión
    </button>
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useLogout", () => {
  it("cierra la sesión y va al login", async () => {
    mocks.logoutUser.mockResolvedValue({ success: true, data: undefined });
    render(<LogoutProbe />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/auth/login"));
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it("si el servidor rechaza el cierre, avisa y NO navega", async () => {
    mocks.logoutUser.mockResolvedValue({
      success: false,
      error: "No se pudo cerrar la sesión",
    });
    render(<LogoutProbe />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("No se pudo cerrar la sesión")
    );
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("sin red avisa del fallo de conexión en vez de dejar la promesa suelta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.logoutUser.mockRejectedValue(new Error("Failed to fetch"));
    render(<LogoutProbe />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("initials (usuario)", () => {
  it("sin nombre cae en «U», no en el «?» de los contactos", () => {
    expect(initials("")).toBe("U");
    expect(initials("Ana Pérez")).toBe("AP");
  });
});
