import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  updateAccount: vi.fn(),
  setAccountIcon: vi.fn(),
  createAccount: vi.fn(),
  close: vi.fn(),
  closeAndGo: vi.fn(),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccount: mocks.updateAccount,
  setAccountIcon: mocks.setAccountIcon,
  createAccount: mocks.createAccount,
}));
vi.mock("@/app/actions/group-actions", () => ({ assignAccountGroup: vi.fn() }));
vi.mock("@/lib/ui-store", () => ({ useUI: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/form-drawer", () => ({
  FORM_DRAWER_FORM: "",
  FormDrawerBody: ({ children }: { children: React.ReactNode }) => children,
  FormDrawerFooter: ({ children }: { children: React.ReactNode }) => children,
  useFormDrawer: () => ({
    setBusy: vi.fn(),
    close: mocks.close,
    closeAndGo: mocks.closeAndGo,
  }),
}));

import { AccountEditForm } from "./account-edit-form";
import { AccountForm } from "./account-form";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const box = () => screen.getByRole("checkbox", { name: "Cuenta de control" });
const edit = (excludeFromTotals: boolean) =>
  render(
    <AccountEditForm
      accountId="a1"
      name="Fondo"
      icon={null}
      groupId={null}
      excludeFromTotals={excludeFromTotals}
      groups={[]}
    />
  );

describe("casilla «Cuenta de control»", () => {
  it.each([true, false])("editar la cambia desde %s y guarda", async (from) => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    edit(from);
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    expect(save).toBeDisabled();
    fireEvent.click(box());
    fireEvent.click(save);
    await waitFor(() => expect(mocks.close).toHaveBeenCalled());
    expect(mocks.updateAccount).toHaveBeenCalledWith({
      id: "a1",
      name: "Fondo",
      excludeFromTotals: !from,
    });
  });

  it("renombrar no manda la casilla si no cambió", async () => {
    mocks.updateAccount.mockResolvedValue({ success: true, data: { id: "a1" } });
    edit(true);
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Otro" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(mocks.close).toHaveBeenCalled());
    expect(mocks.updateAccount).toHaveBeenCalledWith({ id: "a1", name: "Otro" });
  });

  it("al crear viene desmarcada y se envía marcada", async () => {
    mocks.createAccount.mockResolvedValue({ success: true, data: { id: "n1" } });
    render(
      <AccountForm
        currencies={[{ id: "cup", code: "CUP", name: "Peso cubano", kind: "CASH" }]}
        groups={[]}
      />
    );
    expect(box()).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Fondo" } });
    fireEvent.click(box());
    fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));
    await waitFor(() => expect(mocks.closeAndGo).toHaveBeenCalledWith("/cuentas/n1"));
    expect(mocks.createAccount).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Fondo", excludeFromTotals: true })
    );
  });
});
