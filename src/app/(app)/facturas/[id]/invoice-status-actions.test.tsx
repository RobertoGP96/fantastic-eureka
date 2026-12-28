import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createRouterDouble } from "@/test/router-double";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  showToast: vi.fn(),
  setInvoiceCancelled: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/invoice-actions", () => ({
  setInvoiceCancelled: mocks.setInvoiceCancelled,
}));
// vaul necesita matchMedia: aquí basta con el botón que confirma.
vi.mock("@/components/confirm-drawer", () => ({
  ConfirmDrawer: ({
    open,
    onConfirm,
    confirmLabel,
  }: {
    open: boolean;
    onConfirm: () => Promise<string | null>;
    confirmLabel: string;
  }) =>
    open ? (
      <button type="button" onClick={() => void onConfirm()}>
        {confirmLabel}
      </button>
    ) : null,
}));

import { InvoiceStatusActions } from "./invoice-status-actions";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.setInvoiceCancelled.mockResolvedValue({
    success: true,
    data: { id: "f1" },
  });
});
afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });

describe("InvoiceStatusActions", () => {
  it("anular pide confirmación", async () => {
    render(
      <InvoiceStatusActions invoiceId="f1" status="OPEN" hasPayments={false} />
    );
    fireEvent.click(button("Anular"));
    expect(mocks.setInvoiceCancelled).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(button("Anular factura"));
    });
    expect(mocks.setInvoiceCancelled).toHaveBeenCalledWith({
      invoiceId: "f1",
      cancelled: true,
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("una pagada no ofrece anular", () => {
    render(<InvoiceStatusActions invoiceId="f1" status="PAID" hasPayments />);
    expect(screen.queryByRole("button", { name: "Anular" })).toBeNull();
    expect(button("Editar")).toBeEnabled();
  });

  it("reactivar sigue bloqueado hasta que la página se refresca", async () => {
    const router = createRouterDouble();
    mocks.refresh.mockImplementation(router.refresh);
    render(
      <router.Page>
        {() => (
          <InvoiceStatusActions
            invoiceId="f1"
            status="CANCELLED"
            hasPayments={false}
          />
        )}
      </router.Page>
    );
    await act(async () => {
      button("Reactivar").click();
    });
    expect(mocks.setInvoiceCancelled).toHaveBeenCalledWith({
      invoiceId: "f1",
      cancelled: false,
    });
    expect(button("Reactivar")).toBeDisabled();
    await router.settle({ changed: false });
    expect(button("Reactivar")).toBeEnabled();
  });
});
