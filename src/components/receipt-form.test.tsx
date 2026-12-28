// Alta, vínculo y edición de un comprobante, y pago de una factura solo con él.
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
  showToast: vi.fn(),
  createReceipt: vi.fn(),
  linkReceipt: vi.fn(),
  updateReceipt: vi.fn(),
  payInvoiceWithReceipt: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/receipt-actions", () => ({
  createReceipt: mocks.createReceipt,
  linkReceipt: mocks.linkReceipt,
  updateReceipt: mocks.updateReceipt,
  payInvoiceWithReceipt: mocks.payInvoiceWithReceipt,
}));
vi.mock("@/app/actions/invoice-actions", () => ({ payInvoice: vi.fn() }));
vi.mock("@/app/actions/transaction-actions", () => ({
  registerIncomeExpense: vi.fn(),
  registerTransfer: vi.fn(),
}));

import { ReceiptForm } from "./receipt-form";
import { ReceiptPaymentForm } from "./receipt-payment-form";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.createReceipt.mockResolvedValue({ success: true, data: { id: "r9" } });
  mocks.linkReceipt.mockResolvedValue({ success: true, data: { id: "r1" } });
  mocks.updateReceipt.mockResolvedValue({ success: true, data: { id: "r1" } });
  mocks.payInvoiceWithReceipt.mockResolvedValue({
    success: true,
    data: { id: "p1", settled: true },
  });
});
afterEach(cleanup);

const saved = [{ id: "r1", title: "TR-1", subtitle: "28 dic 2026 · PDF" }];
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const reference = () => screen.getByLabelText(/^Número de referencia/);
const pick = (file: File) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
const sent = (mock: ReturnType<typeof vi.fn>) => {
  const form = mock.mock.calls[0][0] as FormData;
  return {
    data: JSON.parse(String(form.get("data"))),
    file: form.get("file") as File | null,
  };
};

describe("ReceiptForm", () => {
  it("exige archivo o referencia; guarda y abre su detalle", async () => {
    render(<ReceiptForm filesEnabled />);
    expect(button("Guardar comprobante")).toBeDisabled();
    fireEvent.change(reference(), { target: { value: "TR-9" } });
    fireEvent.click(button("Guardar comprobante"));
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/comprobantes/r9")
    );
    expect(sent(mocks.createReceipt)).toMatchObject({
      data: { reference: "TR-9", issuedAt: expect.any(String) },
      file: null,
    });
  });

  it("envía el archivo junto con aquello a lo que se adjunta", async () => {
    render(
      <ReceiptForm filesEnabled target={{ kind: "transaction", id: "t1" }} />
    );
    pick(new File(["%PDF-1"], "recibo.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("recibo.pdf")).toBeInTheDocument();
    fireEvent.click(button("Adjuntar comprobante"));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Comprobante adjuntado")
    );
    const { data, file } = sent(mocks.createReceipt);
    expect(data.target).toEqual({ kind: "transaction", id: "t1" });
    expect(file?.name).toBe("recibo.pdf");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("explica un archivo que no sirve y no lo deja puesto", async () => {
    render(<ReceiptForm filesEnabled />);
    pick(new File(["x"], "foto.heic", { type: "image/heic" }));
    expect(await screen.findByText(/No se pudo leer la foto/)).toBeVisible();
    pick(new File(["x"], "hoja.xlsx", { type: "application/vnd.ms-excel" }));
    expect(await screen.findByText(/Formato no admitido/)).toBeVisible();
    pick(
      new File([new Uint8Array(4 * 1024 * 1024 + 1)], "a.pdf", {
        type: "application/pdf",
      })
    );
    expect(await screen.findByText(/pesa demasiado/)).toBeVisible();
    expect(button("Guardar comprobante")).toBeDisabled();
  });

  it("vincula uno ya guardado", () => {
    render(
      <ReceiptForm
        filesEnabled
        saved={saved}
        target={{ kind: "invoice", id: "f1" }}
      />
    );
    fireEvent.click(button("Ya guardado"));
    expect(screen.getByRole("combobox")).toHaveTextContent("Elige uno");
    expect(button("Adjuntar comprobante")).toBeDisabled();
    expect(screen.queryByLabelText("Nota (opcional)")).toBeNull();
  });

  it("sin almacén solo pide la referencia", () => {
    render(<ReceiptForm filesEnabled={false} />);
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText(/solo puedes guardar el número/)).toBeVisible();
  });

  it("al editar, uno sin archivo no puede perder la referencia", async () => {
    const receipt = {
      id: "r1",
      reference: "TR-1",
      note: "",
      issuedAt: "2026-12-28",
      hasFile: false,
    };
    render(<ReceiptForm filesEnabled={false} receipt={receipt} />);
    fireEvent.change(reference(), { target: { value: " " } });
    expect(button("Guardar cambios")).toBeDisabled();
    fireEvent.change(reference(), { target: { value: "TR-2" } });
    fireEvent.click(button("Guardar cambios"));
    await waitFor(() => expect(mocks.updateReceipt).toHaveBeenCalled());
    expect(mocks.updateReceipt.mock.calls[0][0]).toMatchObject({
      id: "r1",
      reference: "TR-2",
    });
  });
});

describe("ReceiptPaymentForm", () => {
  const renderPayment = () =>
    render(
      <ReceiptPaymentForm
        invoiceId="f1"
        direction="PAYABLE"
        currency={{ id: "cup", code: "CUP", decimalPlaces: 0 }}
        remainingMinor={600}
        filesEnabled
        saved={saved}
      />
    );

  it("propone todo lo pendiente y avisa de que los saldos no cambian", async () => {
    renderPayment();
    expect(screen.getByText(/saldos de tus cuentas no cambian/)).toBeVisible();
    expect(screen.getByLabelText(/^Monto/)).toHaveValue("600");
    expect(button("Registrar pago")).toBeDisabled();
    fireEvent.change(reference(), { target: { value: "TR-9" } });
    fireEvent.click(button("Registrar pago"));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Factura pagada")
    );
    expect(sent(mocks.payInvoiceWithReceipt).data).toMatchObject({
      invoiceId: "f1",
      amount: "600",
      receipt: { reference: "TR-9" },
    });
  });

  it("no deja pasar de lo pendiente y muestra el rechazo del servidor", async () => {
    mocks.payInvoiceWithReceipt.mockResolvedValue({
      success: false,
      error: "La factura no está pendiente",
    });
    renderPayment();
    fireEvent.change(reference(), { target: { value: "TR-9" } });
    fireEvent.change(screen.getByLabelText(/^Monto/), {
      target: { value: "601" },
    });
    expect(button("Registrar pago")).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Monto/), {
      target: { value: "10" },
    });
    fireEvent.click(button("Registrar pago"));
    expect(
      await screen.findByText("La factura no está pendiente")
    ).toBeVisible();
    expect(button("Registrar pago")).toBeEnabled();
  });
});
