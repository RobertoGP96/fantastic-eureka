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

  it("al confirmar finaliza, avisa, refresca y NO se rehabilita", async () => {
    mocks.deactivatePlan.mockResolvedValue({
      success: true,
      data: { id: "p1" },
    });
    render(<PlanButtons planId="p1" />);

    confirm();

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.deactivatePlan).toHaveBeenCalledWith("p1");
    expect(mocks.showToast).toHaveBeenCalledWith("Mensualidad finalizada");
    // Al refrescar, el detalle deja de pintar estos botones; hasta entonces
    // un segundo toque no relanza la action.
    expect(screen.getByRole("button", { name: "Finalizar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Finalizar" }));
    expect(mocks.deactivatePlan).toHaveBeenCalledTimes(1);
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
