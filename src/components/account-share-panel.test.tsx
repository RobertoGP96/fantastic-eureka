// Panel «Compartir cuenta»: regenerar pide confirmación (anula el enlace ya
// enviado) y un fallo de red no deja el panel bloqueado.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  showToast: vi.fn(),
  createAccountShare: vi.fn(),
  revokeAccountShare: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/share-actions", () => ({
  createAccountShare: mocks.createAccountShare,
  revokeAccountShare: mocks.revokeAccountShare,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { AccountSharePanel } from "./account-share-panel";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const TOKEN = "a".repeat(32);
const inOneDay = () => new Date(Date.now() + 24 * 3_600_000).toISOString();

const panel = (withShare = true) => (
  <AccountSharePanel
    accountId="a1"
    accountName="Caja"
    share={withShare ? { token: TOKEN, expiresAt: inOneDay() } : null}
  />
);

describe("AccountSharePanel", () => {
  it("sin código vigente lo genera directamente (no hay enlace que anular)", async () => {
    mocks.createAccountShare.mockResolvedValue({
      success: true,
      data: { token: TOKEN, expiresAt: inOneDay() },
    });
    render(panel(false));

    fireEvent.click(
      screen.getByRole("button", { name: "Generar código de 24 h" })
    );

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        "Código generado: válido 24 h"
      )
    );
    expect(mocks.createAccountShare).toHaveBeenCalledWith("a1");
  });

  it("«Nuevo código» pide confirmación antes de anular el enlace enviado", async () => {
    mocks.createAccountShare.mockResolvedValue({
      success: true,
      data: { token: "b".repeat(32), expiresAt: inOneDay() },
    });
    render(panel());

    fireEvent.click(screen.getByRole("button", { name: "Nuevo código" }));
    // Aún no se ha llamado a nada: solo se muestra el aviso.
    expect(mocks.createAccountShare).not.toHaveBeenCalled();
    expect(
      screen.getByText(/El enlace que ya compartiste dejará de funcionar/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Generar" }));
    await waitFor(() =>
      expect(mocks.createAccountShare).toHaveBeenCalledWith("a1")
    );
    // Tras generar vuelve la fila normal de acciones.
    expect(
      await screen.findByRole("button", { name: "Nuevo código" })
    ).toBeInTheDocument();
  });

  it("cancelar la confirmación conserva el código", () => {
    render(panel());
    fireEvent.click(screen.getByRole("button", { name: "Nuevo código" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(mocks.createAccountShare).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Nuevo código" })
    ).toBeInTheDocument();
  });

  it("revocar también pide confirmación y deja el panel sin código", async () => {
    mocks.revokeAccountShare.mockResolvedValue({
      success: true,
      data: undefined,
    });
    render(panel());

    fireEvent.click(screen.getByRole("button", { name: "Revocar" }));
    expect(mocks.revokeAccountShare).not.toHaveBeenCalled();
    expect(screen.getByText(/¿Revocar el código\?/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revocar" }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Código revocado")
    );
    expect(screen.getByText("Sin código vigente.")).toBeInTheDocument();
  });

  it("si la red falla al regenerar, avisa y el panel sigue utilizable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createAccountShare.mockRejectedValue(new Error("Failed to fetch"));
    render(panel());

    fireEvent.click(screen.getByRole("button", { name: "Nuevo código" }));
    fireEvent.click(screen.getByRole("button", { name: "Generar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    // Antes `busy` se quedaba en true y no se podía ni copiar el enlace.
    expect(screen.getByRole("button", { name: "Copiar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Nuevo código" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
