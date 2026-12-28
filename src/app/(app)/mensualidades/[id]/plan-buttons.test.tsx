// «Finalizar mensualidad» con su confirmación en drawer (ConfirmDrawer real;
// solo se dobla el drawer que lo aloja).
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
  showToast: vi.fn(),
  deactivatePlan: vi.fn(),
}));

vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/components/form-drawer", () => import("@/test/form-drawer-double"));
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

const DONE = { success: true, data: { id: "p1" } };

function openConfirm() {
  fireEvent.click(screen.getByRole("button", { name: "Finalizar mensualidad" }));
  return within(
    screen.getByRole("dialog", { name: "¿Finalizar la mensualidad?" })
  );
}

describe("PlanButtons", () => {
  it("pregunta antes de finalizar y explica qué pasa con las cuotas pendientes", () => {
    render(<PlanButtons planId="p1" />);

    const dialog = openConfirm();
    expect(
      dialog.getByText(/las pendientes se marcan como omitidas/)
    ).toBeInTheDocument();

    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.deactivatePlan).not.toHaveBeenCalled();
  });

  it("con la action en vuelo no admite otro toque; al volver avisa y cierra", async () => {
    let finish!: (result: typeof DONE) => void;
    mocks.deactivatePlan.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<PlanButtons planId="p1" />);

    const dialog = openConfirm();
    fireEvent.click(dialog.getByRole("button", { name: "Sí, finalizar" }));

    const busy = dialog.getByRole("button", { name: "Finalizando…" });
    expect(busy).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(busy);
    expect(mocks.deactivatePlan).toHaveBeenCalledTimes(1);
    expect(mocks.deactivatePlan).toHaveBeenCalledWith("p1");
    expect(mocks.showToast).not.toHaveBeenCalled();

    finish(DONE);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.showToast).toHaveBeenCalledWith("Mensualidad finalizada");
  });

  it("si falla (también sin red) enseña el motivo y deja reintentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.deactivatePlan.mockRejectedValue(new Error("Failed to fetch"));
    render(<PlanButtons planId="p1" />);

    const dialog = openConfirm();
    fireEvent.click(dialog.getByRole("button", { name: "Sí, finalizar" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(dialog.getByRole("button", { name: "Sí, finalizar" })).toBeEnabled();
    expect(mocks.showToast).not.toHaveBeenCalled();
  });
});
