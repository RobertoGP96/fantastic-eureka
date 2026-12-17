// Gestión de la cuenta desde su detalle: archivar/activar en sitio (el botón
// no se suelta hasta que llega la página refrescada) y el aviso que encabeza
// una cuenta archivada.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  showToast: vi.fn(),
  updateAccount: vi.fn(),
  deleteAccount: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/account-actions", () => ({
  updateAccount: mocks.updateAccount,
  deleteAccount: mocks.deleteAccount,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { createRouterDouble } from "@/test/router-double";
import { AccountManage, ArchivedAccountNotice } from "./account-manage";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  // ConfirmDrawer (vaul) consulta el ancho de la ventana.
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }))
  );
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ArchivedAccountNotice", () => {
  it("explica el estado y activa la cuenta", async () => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    render(<ArchivedAccountNotice accountId="a1" name="Caja vieja" />);

    expect(screen.getByText("Cuenta archivada")).toBeInTheDocument();
    expect(screen.getByText(/Conserva su historial/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Activar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Cuenta activada")
    );
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      id: "a1",
      name: "Caja vieja",
      archived: false,
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("sin red avisa y deja el botón listo para reintentar", async () => {
    mocks.updateAccount.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ArchivedAccountNotice accountId="a1" name="Caja vieja" />);

    const button = screen.getByRole("button", { name: "Activar" });
    fireEvent.click(button);

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    await waitFor(() => expect(button).toBeEnabled());
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("tras el éxito sigue bloqueado hasta que llega la página refrescada", async () => {
    const router = createRouterDouble();
    mocks.refresh.mockImplementation(router.refresh);
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    render(
      <router.Page>
        {() => <ArchivedAccountNotice accountId="a1" name="Caja vieja" />}
      </router.Page>
    );

    const button = screen.getByRole("button", { name: "Activar" });
    fireEvent.click(button);
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    // La action ya volvió, pero la página nueva no: un segundo toque
    // archivaría otra vez sobre datos viejos.
    expect(button).toBeDisabled();

    await router.settle({ changed: false });
    await waitFor(() => expect(button).toBeEnabled());
  });
});

describe("AccountManage", () => {
  const manage = (archived: boolean) => (
    <AccountManage
      accountId="a1"
      name="Caja principal"
      archived={archived}
      hasUsage
      editPanel="editar-cuenta"
    />
  );

  it("una cuenta activa ofrece «Archivar» y manda el estado contrario", async () => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    render(manage(false));

    fireEvent.click(screen.getByRole("button", { name: "Archivar" }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Cuenta archivada")
    );
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      id: "a1",
      name: "Caja principal",
      archived: true,
    });
  });

  it("una cuenta archivada ofrece «Activar»; un error se muestra tal cual", async () => {
    mocks.updateAccount.mockResolvedValue({
      success: false,
      error: "No se pudo actualizar la cuenta",
    });
    render(manage(true));

    fireEvent.click(screen.getByRole("button", { name: "Activar" }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        "No se pudo actualizar la cuenta"
      )
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
