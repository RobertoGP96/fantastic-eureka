// Pago de una factura con el saldo de una cuenta (drawer del detalle).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  payInvoice: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/facturas/f1",
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/invoice-actions", () => ({
  payInvoice: mocks.payInvoice,
}));
vi.mock("@/app/actions/transaction-actions", () => ({
  registerIncomeExpense: vi.fn(),
  registerTransfer: vi.fn(),
}));

import { InvoicePaymentForm } from "./invoice-payment-form";

beforeEach(() => {
  mocks.showToast.mockReset();
  mocks.payInvoice.mockReset();
  mocks.payInvoice.mockResolvedValue({
    success: true,
    data: { id: "p1", settled: true },
  });
});
afterEach(cleanup);

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0 };
const USD = { id: "usd", code: "USD", decimalPlaces: 2 };

function renderForm(
  props: Partial<React.ComponentProps<typeof InvoicePaymentForm>> = {}
) {
  return render(
    <InvoicePaymentForm
      invoiceId="f1"
      direction="PAYABLE"
      currency={CUP}
      remainingMinor={600}
      defaultAccountId={null}
      accounts={[
        { id: "zelle", name: "Zelle", currency: USD },
        { id: "banco", name: "Banco", currency: CUP },
      ]}
      balances={{ banco: 1000, zelle: 5000 }}
      pairRates={[{ fromId: "usd", toId: "cup", rateScaled: 4_000_000 }]}
      baseCurrencyId={null}
      cashBoxStock={{}}
      {...props}
    />
  );
}
const submit = (name = "Registrar pago") =>
  screen.getByRole("button", { name });

describe("InvoicePaymentForm", () => {
  it("propone todo lo pendiente desde una cuenta en la moneda de la factura", async () => {
    renderForm();
    expect(screen.getByRole("combobox")).toHaveTextContent("Banco · CUP");
    expect(screen.getByLabelText(/^Monto/)).toHaveValue("600");
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.click(submit());
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Factura pagada")
    );
    expect(mocks.payInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "f1",
        accountId: "banco",
        amount: "600",
        rate: undefined,
        occurredAt: expect.any(Date),
      })
    );
    // Tras el éxito sigue bloqueado: un segundo toque no repite el pago.
    expect(screen.getByRole("button", { name: "Registrando…" })).toBeDisabled();
  });

  it("si el saldo no alcanza avisa, pero deja continuar", () => {
    renderForm({ balances: { banco: 100 } });
    expect(screen.getByRole("status")).toHaveTextContent(
      "«Banco» tiene 100 CUP: su saldo quedará en -500 CUP."
    );
    expect(submit()).toBeEnabled();
  });

  it("al cobrar no avisa del saldo", () => {
    renderForm({ direction: "RECEIVABLE", balances: { banco: 0 } });
    expect(screen.queryByRole("status")).toBeNull();
    expect(submit("Registrar cobro")).toBeEnabled();
  });

  it("no deja pagar más de lo pendiente", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Monto/), {
      target: { value: "601" },
    });
    expect(
      screen.getByText("Es más de lo que queda pendiente.")
    ).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it("con una cuenta en otra moneda propone la tasa y dice cuánto sale", async () => {
    renderForm({ defaultAccountId: "zelle" });
    // 1 USD = 400 CUP: 600 CUP son 1,50 USD.
    expect(screen.getByLabelText(/^Tasa/)).toHaveValue("400");
    expect(screen.getByText(/^Saldrán/)).toHaveTextContent(/1[.,]50 USD/);

    fireEvent.click(submit());
    await waitFor(() => expect(mocks.payInvoice).toHaveBeenCalled());
    expect(mocks.payInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "zelle",
        amount: "600",
        rate: "400",
        rateDirection: "ACCOUNT_TO_AMOUNT",
      })
    );
  });

  it("sin tasa definida la pide antes de dejar pagar", () => {
    renderForm({ defaultAccountId: "zelle", pairRates: [] });
    expect(submit()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Tasa/), {
      target: { value: "0.0025" },
    });
    expect(submit()).toBeEnabled();
  });

  it("desde una caja exige el desglose", () => {
    renderForm({
      cashBoxStock: {
        banco: [{ id: "b100", valueMinor: 100, kind: "BILL", available: 9 }],
      },
    });
    expect(submit()).toBeDisabled();
  });

  it("un error se muestra y vuelve a habilitar el botón", async () => {
    mocks.payInvoice.mockResolvedValue({
      success: false,
      error: "La factura no está pendiente",
    });
    renderForm();
    fireEvent.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La factura no está pendiente"
    );
    expect(submit()).toBeEnabled();
  });
});
