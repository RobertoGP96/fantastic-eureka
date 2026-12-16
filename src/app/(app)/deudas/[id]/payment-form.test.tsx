// Tests del formulario de abono libre del detalle de una deuda.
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
  registerDebtPayment: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/debt-actions", () => ({
  registerDebtPayment: mocks.registerDebtPayment,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { createRouterDouble } from "@/test/router-double";
import { PaymentForm } from "./payment-form";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ACCOUNTS = [
  { id: "a1", name: "Efectivo CUP" },
  { id: "a2", name: "Banco CUP" },
];

function renderForm(
  props: Partial<React.ComponentProps<typeof PaymentForm>> = {}
) {
  return render(
    <PaymentForm
      debtId="d1"
      direction="RECEIVABLE"
      accounts={ACCOUNTS}
      currencyCode="CUP"
      {...props}
    />
  );
}

const fillAmount = (value: string) =>
  fireEvent.change(screen.getByLabelText("Monto en CUP"), {
    target: { value },
  });

const SAVED = { success: true, data: { id: "p1", settled: false } };

/**
 * Monta el formulario bajo un router cuyo refresco se queda en vuelo hasta
 * `router.settle()`. Como el detalle de la deuda, le pone `key` por número de
 * abonos: un refresco CON cambios lo re-inicializa.
 */
function renderWithRouter() {
  const router = createRouterDouble();
  mocks.refresh.mockImplementation(router.refresh);
  render(
    <router.Page>
      {(payments) => (
        <PaymentForm
          key={`none-${payments}`}
          debtId="d1"
          direction="RECEIVABLE"
          accounts={ACCOUNTS}
          currencyCode="CUP"
        />
      )}
    </router.Page>
  );
  return router;
}

describe("PaymentForm", () => {
  it("lo que me deben: el abono es un cobro que ENTRA en la cuenta", () => {
    renderForm();
    expect(
      screen.getByRole("combobox", { name: "Cuenta en la que entra el cobro" })
    ).toHaveTextContent("Efectivo CUP");
    expect(
      screen.getByRole("button", { name: "Registrar cobro" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Entra en la cuenta como ingreso/)).toBeInTheDocument();
    // Los dos campos tienen nombre aunque solo lleven placeholder.
    expect(screen.getByLabelText("Monto en CUP")).toBeInTheDocument();
    expect(screen.getByLabelText("Nota (opcional)")).toBeInTheDocument();
  });

  it("lo que debo: el abono es un pago que SALE de la cuenta", () => {
    renderForm({ direction: "PAYABLE", defaultAccountId: "a2" });
    // Arranca en la cuenta vinculada a la deuda.
    expect(
      screen.getByRole("combobox", { name: "Cuenta de la que sale el pago" })
    ).toHaveTextContent("Banco CUP");
    expect(
      screen.getByRole("button", { name: "Registrar pago" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Sale de la cuenta como gasto/)).toBeInTheDocument();
  });

  it("sin monto no se puede enviar", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeDisabled();
  });

  it("guardar: con la action en vuelo no admite otro envío; al volver avisa y refresca", async () => {
    let finish!: (result: typeof SAVED) => void;
    mocks.registerDebtPayment.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    renderForm();
    fillAmount("500");
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), {
      target: { value: "  primera parte  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    // La action no ha vuelto: ni un segundo toque ni Enter registran el abono
    // dos veces.
    const button = screen.getByRole("button", { name: "Guardando…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    fireEvent.submit(button.closest("form")!);
    expect(mocks.registerDebtPayment).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();

    finish(SAVED);

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.registerDebtPayment).toHaveBeenCalledWith({
      debtId: "d1",
      accountId: "a1",
      amount: "500",
      note: "primera parte",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Cobro registrado");
  });

  it("guardar: sigue en «Guardando…» mientras la página se refresca y llega re-inicializado", async () => {
    mocks.registerDebtPayment.mockResolvedValue(SAVED);
    const router = renderWithRouter();
    fillAmount("500");

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    // La action ya volvió pero la página nueva no: sigue bloqueado.
    expect(router.isPending()).toBe(true);
    const button = screen.getByRole("button", { name: "Guardando…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    fireEvent.submit(button.closest("form")!);
    expect(mocks.registerDebtPayment).toHaveBeenCalledTimes(1);

    await router.settle({ changed: true });

    // El abono nuevo cambia la key: formulario limpio y listo para otro.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Registrar cobro" })
      ).toBeInTheDocument()
    );
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("");
    fillAmount("200");
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeEnabled();
  });

  // Registrar un abono NO es repetible sin daño: si el refresco no trae nada
  // el formulario se suelta (no se queda en «Guardando…» hasta recargar),
  // pero vacío — nunca con el monto recién guardado listo para otro toque.
  it("guardar: si el refresco no trae el abono, se suelta vacío y no deja repetirlo de un toque", async () => {
    mocks.registerDebtPayment.mockResolvedValue(SAVED);
    const router = renderWithRouter();
    fillAmount("500");
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), {
      target: { value: "primera parte" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();

    // Mismos datos, misma key: nadie re-monta el formulario.
    await router.settle({ changed: false });

    const button = await screen.findByRole("button", {
      name: "Registrar cobro",
    });
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("");
    expect(screen.getByLabelText("Nota (opcional)")).toHaveValue("");
    // Sin monto no hay envío: ni con el botón ni con Enter.
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(mocks.registerDebtPayment).toHaveBeenCalledTimes(1);

    // Suelto de verdad: escribir otro monto lo deja enviar (otro abono, a
    // propósito).
    fillAmount("200");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(mocks.registerDebtPayment).toHaveBeenCalledTimes(2)
    );
    expect(mocks.registerDebtPayment).toHaveBeenLastCalledWith(
      expect.objectContaining({ amount: "200", note: undefined })
    );
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));
  });

  it("anuncia la deuda saldada, sin emojis", async () => {
    mocks.registerDebtPayment.mockResolvedValue({
      success: true,
      data: { id: "p1", settled: true },
    });
    renderForm({ direction: "PAYABLE" });
    fillAmount("1000");

    fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.showToast).toHaveBeenCalledWith("Deuda saldada");
  });

  it("si el servicio lo rechaza muestra el motivo y se rehabilita", async () => {
    mocks.registerDebtPayment.mockResolvedValue({
      success: false,
      error: "El abono supera el saldo pendiente (400 CUP)",
    });
    renderForm();
    fillAmount("900");

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El abono supera el saldo pendiente (400 CUP)"
    );
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeEnabled();
    // El monto escrito sigue ahí para corregirlo.
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("900");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja colgado en «Guardando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.registerDebtPayment.mockRejectedValue(new Error("Failed to fetch"));
    renderForm();
    fillAmount("500");

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeEnabled();
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it("sin cuentas en la moneda invita a crear una", () => {
    renderForm({ accounts: [], currencyCode: "MLC", direction: "PAYABLE" });
    expect(
      screen.getByText(/crea una cuenta en mlc para poder registrar pagos/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
