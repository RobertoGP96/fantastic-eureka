// Tests del botón «Finalizar mensualidad» (confirmación inline).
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
  deactivatePlan: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/plan-actions", () => ({
  deactivatePlan: mocks.deactivatePlan,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { createRouterDouble } from "@/test/router-double";
import { PlanButtons } from "./plan-buttons";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const confirm = () => {
  fireEvent.click(screen.getByRole("button", { name: "Finalizar mensualidad" }));
  fireEvent.click(screen.getByRole("button", { name: "Finalizar" }));
};

const DONE = { success: true, data: { id: "p1" } };

/**
 * Monta los botones bajo un router cuyo refresco se queda en vuelo hasta
 * `router.settle()`. Como el detalle, solo los pinta mientras la mensualidad
 * sigue activa: un refresco CON cambios la trae finalizada.
 */
function renderWithRouter() {
  const router = createRouterDouble();
  mocks.refresh.mockImplementation(router.refresh);
  render(
    <router.Page>
      {(version) =>
        version === 0 ? <PlanButtons planId="p1" /> : <p>Finalizada</p>
      }
    </router.Page>
  );
  return router;
}

describe("PlanButtons", () => {
  it("pregunta antes de finalizar y explica qué pasa con la cuota pendiente", () => {
    render(<PlanButtons planId="p1" />);

    fireEvent.click(
      screen.getByRole("button", { name: "Finalizar mensualidad" })
    );

    expect(screen.getByText(/Su cuota pendiente se omite/)).toBeInTheDocument();
    expect(mocks.deactivatePlan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.getByRole("button", { name: "Finalizar mensualidad" })
    ).toBeInTheDocument();
    expect(mocks.deactivatePlan).not.toHaveBeenCalled();
  });

  it("al confirmar, con la action en vuelo no admite otro toque; al volver avisa y refresca", async () => {
    let finish!: (result: typeof DONE) => void;
    mocks.deactivatePlan.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<PlanButtons planId="p1" />);

    confirm();

    expect(screen.getByRole("button", { name: "Finalizar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Finalizar" }));
    expect(mocks.deactivatePlan).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();

    finish(DONE);

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.deactivatePlan).toHaveBeenCalledWith("p1");
    expect(mocks.showToast).toHaveBeenCalledWith("Mensualidad finalizada");
  });

  it("sigue bloqueado mientras la página se refresca y desaparece con la mensualidad finalizada", async () => {
    mocks.deactivatePlan.mockResolvedValue(DONE);
    const router = renderWithRouter();

    confirm();

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    // La action ya volvió pero la página nueva no: un segundo toque no la
    // relanza.
    expect(router.isPending()).toBe(true);
    expect(screen.getByRole("button", { name: "Finalizar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Finalizar" }));
    expect(mocks.deactivatePlan).toHaveBeenCalledTimes(1);

    await router.settle({ changed: true });

    // El detalle deja de pintar estos botones.
    expect(await screen.findByText("Finalizada")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("si el refresco no trae el cambio, los botones se sueltan (no quedan muertos)", async () => {
    mocks.deactivatePlan.mockResolvedValue(DONE);
    const router = renderWithRouter();

    confirm();
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Finalizar" })).toBeDisabled();

    // Mismos datos: la mensualidad sigue pintándose como activa.
    await router.settle({ changed: false });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Finalizar" })).toBeEnabled()
    );
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();

    // Repetir no hace daño (la action es idempotente) y vuelve a refrescar.
    fireEvent.click(screen.getByRole("button", { name: "Finalizar" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));
    expect(mocks.deactivatePlan).toHaveBeenCalledTimes(2);
  });

  it("si falla (también sin red) avisa y vuelve al botón inicial", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.deactivatePlan.mockRejectedValue(new Error("Failed to fetch"));
    render(<PlanButtons planId="p1" />);

    confirm();

    const button = await screen.findByRole("button", {
      name: "Finalizar mensualidad",
    });
    expect(button).toBeEnabled();
    expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
