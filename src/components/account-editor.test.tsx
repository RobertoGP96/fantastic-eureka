// Ajustes de la cuenta, aviso de archivada y borrado: una tarjeta de ajustes
// y llamadas que no dejan la interfaz bloqueada cuando falla la red.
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
  updateAccount: vi.fn(),
  deleteAccount: vi.fn(),
  setAccountIcon: vi.fn(),
  assignAccountGroup: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/account-actions", () => ({
  updateAccount: mocks.updateAccount,
  deleteAccount: mocks.deleteAccount,
  setAccountIcon: mocks.setAccountIcon,
}));
vi.mock("@/app/actions/group-actions", () => ({
  assignAccountGroup: mocks.assignAccountGroup,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import {
  AccountDeleteButton,
  AccountSettings,
  ArchivedAccountNotice,
} from "./account-editor";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const settings = (
  overrides: Partial<Parameters<typeof AccountSettings>[0]> = {}
) => (
  <AccountSettings
    accountId="a1"
    name="Caja principal"
    icon={null}
    type="CASH"
    archived={false}
    groups={[{ id: "g1", name: "Negocio" }]}
    currentGroupId="g1"
    {...overrides}
  />
);

describe("AccountSettings", () => {
  it("es UNA tarjeta con nombre, icono, grupo y estado", () => {
    render(settings());
    expect(
      screen.getAllByRole("heading", { name: /Ajustes de la cuenta/ })
    ).toHaveLength(1);
    expect(screen.queryByText("Gestionar cuenta")).toBeNull();

    expect(screen.getByText("Nombre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Icono/ })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Grupo" })).toBeInTheDocument();
    expect(screen.getByText("Estado")).toBeInTheDocument();
    // El borrado NO vive en esta tarjeta.
    expect(screen.queryByRole("button", { name: /Eliminar/ })).toBeNull();
  });

  it("sin grupos no pinta la fila de grupo", () => {
    render(settings({ groups: [], currentGroupId: null }));
    expect(screen.queryByRole("combobox", { name: "Grupo" })).toBeNull();
  });

  it("renombrar guarda con la action y cierra el formulario", async () => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    render(settings());

    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
    fireEvent.change(screen.getByLabelText("Nombre"), {
      target: { value: "Caja chica" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Cuenta renombrada")
    );
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      id: "a1",
      name: "Caja chica",
    });
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.queryByLabelText("Nombre")).toBeNull();
  });

  it("si la red falla al renombrar, muestra el error y deja reintentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.updateAccount.mockRejectedValue(new Error("Failed to fetch"));
    render(settings());

    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONNECTION_ERROR
    );
    // El formulario sigue abierto y el botón, activo: antes se quedaba
    // deshabilitado hasta recargar.
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("archivar envía el estado contrario y avisa", async () => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    render(settings());

    fireEvent.click(screen.getByRole("button", { name: "Archivar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Cuenta archivada")
    );
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      id: "a1",
      name: "Caja principal",
      archived: true,
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("si la red falla al archivar, el botón vuelve a estar disponible", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.updateAccount.mockRejectedValue(new Error("Failed to fetch"));
    render(settings());

    fireEvent.click(screen.getByRole("button", { name: "Archivar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(screen.getByRole("button", { name: "Archivar" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("una cuenta archivada ofrece «Activar» en la fila de estado", () => {
    render(settings({ archived: true }));
    expect(screen.getByText(/^Archivada:/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activar" })).toBeInTheDocument();
  });
});

describe("ArchivedAccountNotice", () => {
  it("explica el estado y activa la cuenta", async () => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    render(<ArchivedAccountNotice accountId="a1" name="Caja vieja" />);

    expect(screen.getByText("Cuenta archivada")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Activar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Cuenta activada")
    );
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      id: "a1",
      name: "Caja vieja",
      archived: false,
    });
  });
});

describe("AccountDeleteButton", () => {
  const open = () =>
    fireEvent.click(screen.getByRole("button", { name: "Eliminar cuenta" }));

  it("pide confirmación y, con historial, avisa de lo que se borra", () => {
    render(<AccountDeleteButton accountId="a1" name="Caja" hasUsage />);
    open();

    expect(
      screen.getByText(/todos sus movimientos y arqueos/)
    ).toBeInTheDocument();
    // Comillas latinas y sin mayúsculas de énfasis.
    expect(screen.getByText(/¿Eliminar «Caja»\?/)).toBeInTheDocument();
    expect(screen.queryByText(/TODOS/)).toBeNull();
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
  });

  it("sin historial la advertencia es corta", () => {
    render(<AccountDeleteButton accountId="a1" name="Caja" hasUsage={false} />);
    open();
    expect(
      screen.getByText("¿Eliminar «Caja»? No se puede deshacer.")
    ).toBeInTheDocument();
  });

  it("al confirmar borra, vuelve a /cuentas y sigue deshabilitado mientras navega", async () => {
    mocks.deleteAccount.mockResolvedValue({ success: true, data: undefined });
    render(<AccountDeleteButton accountId="a1" name="Caja" hasUsage />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/cuentas"));
    expect(mocks.deleteAccount).toHaveBeenCalledWith("a1");
    expect(mocks.showToast).toHaveBeenCalledWith("Cuenta eliminada");
    // Un segundo toque no puede relanzar el borrado.
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeDisabled();
  });

  it("si la red falla, avisa y deja volver a intentarlo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.deleteAccount.mockRejectedValue(new Error("Failed to fetch"));
    render(<AccountDeleteButton accountId="a1" name="Caja" hasUsage />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(mocks.push).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Eliminar cuenta" })
    ).toBeEnabled();
  });

  it("cancelar cierra la confirmación sin borrar", () => {
    render(<AccountDeleteButton accountId="a1" name="Caja" hasUsage />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.getByRole("button", { name: "Eliminar cuenta" })
    ).toBeInTheDocument();
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
  });
});
