// Tests del formulario de abono libre (drawer del detalle de una deuda).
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
  registerDebtPayment: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/debt-actions", () => ({
  registerDebtPayment: mocks.registerDebtPayment,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { DebtPaymentForm } from "./debt-payment-form";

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

// Se monta SIN drawer: `useFormDrawer` da entonces un contexto neutro
// (`close` y `setBusy` no hacen nada), así que aquí se prueba el formulario,
// no el cierre del panel.
function renderForm(
  props: Partial<React.ComponentProps<typeof DebtPaymentForm>> = {}
) {
  return render(
    <DebtPaymentForm
      debtId="d1"
      direction="RECEIVABLE"
      accounts={ACCOUNTS}
      currencyCode="CUP"
      remainingLabel="2 000 CUP"
      {...props}
    />
  );
}

const fillAmount = (value: string) =>
  fireEvent.change(screen.getByLabelText("Monto (CUP)"), {
    target: { value },
  });

const SAVED = { success: true, data: { id: "p1", settled: false } };

describe("DebtPaymentForm", () => {
  it("lo que me deben: el abono es un cobro que ENTRA en la cuenta", () => {
    renderForm();
    expect(
      screen.getByRole("button", { name: "Registrar cobro" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entra en la cuenta como ingreso y baja lo que te deben.")
    ).toBeInTheDocument();
    expect(screen.getByText("2 000 CUP")).toBeInTheDocument();
    // Los rótulos de los campos no cambian con la dirección (los E2E y
    // `selectOption` los casan de forma exacta).
    expect(screen.getByLabelText("Monto (CUP)")).toBeInTheDocument();
    expect(screen.getByLabelText("Nota (opcional)")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveTextContent("Efectivo CUP");
  });

  it("lo que debo: el abono es un pago que SALE de la cuenta", () => {
    renderForm({ direction: "PAYABLE", defaultAccountId: "a2" });
    // Arranca en la cuenta vinculada a la deuda.
    expect(screen.getByRole("combobox")).toHaveTextContent("Banco CUP");
    expect(
      screen.getByRole("button", { name: "Registrar pago" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sale de la cuenta como gasto y baja lo que debes.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Entra en la cuenta/)).toBeNull();
  });

  it("sin monto no se puede enviar", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeDisabled();
    fillAmount("   ");
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeDisabled();
  });

  it("guardar: envía monto, cuenta y nota, avisa como cobro y NO se rehabilita (el drawer se cierra)", async () => {
    mocks.registerDebtPayment.mockResolvedValue(SAVED);
    renderForm();
    fillAmount("500");
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), {
      target: { value: "  primera parte  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Cobro registrado")
    );
    expect(mocks.registerDebtPayment).toHaveBeenCalledWith({
      debtId: "d1",
      accountId: "a1",
      amount: "500",
      note: "primera parte",
    });
    // Tras el éxito sigue en «Guardando…»: un segundo toque no registra otro
    // abono mientras el panel se cierra. Y, al vivir en un drawer, no pide
    // ningún refresco: los datos llegan con el revalidatePath de la action.
    const button = screen.getByRole("button", { name: "Guardando…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(mocks.registerDebtPayment).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("el aviso de un pago habla de pago", async () => {
    mocks.registerDebtPayment.mockResolvedValue(SAVED);
    renderForm({ direction: "PAYABLE" });
    fillAmount("500");

    fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Pago registrado")
    );
  });

  it("anuncia la deuda saldada, sin emojis", async () => {
    mocks.registerDebtPayment.mockResolvedValue({
      success: true,
      data: { id: "p1", settled: true },
    });
    renderForm();
    fillAmount("2000");

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Deuda saldada")
    );
  });

  it("si el servicio lo rechaza muestra el motivo y se rehabilita", async () => {
    mocks.registerDebtPayment.mockResolvedValue({
      success: false,
      error: "El monto supera el saldo pendiente de la deuda (2 000 CUP)",
    });
    renderForm();
    fillAmount("9000");

    fireEvent.click(screen.getByRole("button", { name: "Registrar cobro" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El monto supera el saldo pendiente de la deuda (2 000 CUP)"
    );
    expect(screen.getByRole("button", { name: "Registrar cobro" })).toBeEnabled();
    // Lo escrito sigue ahí para corregirlo.
    expect(screen.getByLabelText("Monto (CUP)")).toHaveValue("9000");
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja colgado en «Guardando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.registerDebtPayment.mockRejectedValue(new Error("Failed to fetch"));
    renderForm({ direction: "PAYABLE" });
    fillAmount("500");

    fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.getByRole("button", { name: "Registrar pago" })).toBeEnabled();
  });

  it("sin cuentas en la moneda invita a crear una, en el sentido de la deuda", () => {
    const { rerender } = renderForm({ accounts: [], currencyCode: "MLC" });
    expect(
      screen.getByText(/crea una cuenta en mlc para poder registrar cobros/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(
      <DebtPaymentForm
        debtId="d1"
        direction="PAYABLE"
        accounts={[]}
        currencyCode="MLC"
        remainingLabel="2 000 CUP"
      />
    );
    expect(
      screen.getByText(/crea una cuenta en mlc para poder registrar pagos/i)
    ).toBeInTheDocument();
  });
});
