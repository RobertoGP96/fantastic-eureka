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

  it("guardar: llama a la action, avisa, refresca y NO se rehabilita", async () => {
    mocks.registerDebtPayment.mockResolvedValue({
      success: true,
      data: { id: "p1", settled: false },
    });
    renderForm();
    fillAmount("500");
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), {
      target: { value: "  primera parte  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.registerDebtPayment).toHaveBeenCalledWith({
      debtId: "d1",
      accountId: "a1",
      amount: "500",
      note: "primera parte",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Cobro registrado");
    // Hasta que el refresco re-inicialice el formulario (otra key), un
    // segundo toque no puede registrar el abono dos veces.
    const button = screen.getByRole("button", { name: "Guardando…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(mocks.registerDebtPayment).toHaveBeenCalledTimes(1);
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
