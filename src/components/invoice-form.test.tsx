// Alta y edición de una factura (drawer de /facturas y de su detalle).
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
  createInvoice: vi.fn(),
  updateInvoice: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/invoice-actions", () => ({
  createInvoice: mocks.createInvoice,
  updateInvoice: mocks.updateInvoice,
}));

import { InvoiceForm, type EditableInvoice } from "./invoice-form";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.createInvoice.mockResolvedValue({ success: true, data: { id: "f1" } });
  mocks.updateInvoice.mockResolvedValue({ success: true, data: { id: "f1" } });
});
afterEach(cleanup);

const OPTIONS = {
  // Dos «Ana»: quedan duplicados antiguos en la BD.
  contacts: [
    { id: "c1", name: "Ana" },
    { id: "c2", name: "Ana" },
  ],
  currencies: [{ id: "cup", code: "CUP", decimalPlaces: 0 }],
  accounts: [{ id: "a1", name: "Banco", currencyId: "cup" }],
  categories: [{ id: "luz", name: "Luz", kind: "EXPENSE" }],
};
const INVOICE: EditableInvoice = {
  id: "f1",
  direction: "PAYABLE",
  description: "Electricidad",
  number: "A-1",
  contact: { id: "c2", name: "Ana" },
  categoryId: "luz",
  currencyId: "cup",
  total: "1000",
  items: [],
  issuedAt: "2026-12-01",
  dueAt: "",
  accountId: null,
  note: "",
  hasPayments: false,
};

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("InvoiceForm", () => {
  it("crea una factura por pagar y abre su detalle", async () => {
    render(<InvoiceForm {...OPTIONS} />);
    const create = screen.getByRole("button", { name: "Crear factura" });
    expect(create).toBeDisabled();

    type("Concepto", "Internet");
    fireEvent.click(screen.getByRole("button", { name: "Un solo monto" }));
    type("Monto total", "500");
    fireEvent.change(screen.getByPlaceholderText("Nombre del contacto"), {
      target: { value: "Proveedor" },
    });
    fireEvent.click(create);

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/facturas/f1"));
    expect(mocks.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: "PAYABLE",
        description: "Internet",
        total: "500",
        items: [],
        currencyId: "cup",
        contactName: "Proveedor",
        contactId: undefined,
        dueAt: undefined,
        categoryId: undefined,
        accountId: undefined,
      })
    );
  });

  it("reúne varios gastos, suma el total y pasa al pago", async () => {
    render(<InvoiceForm {...OPTIONS} />);
    type("Concepto", "Cumpleaños");
    type("Gasto 1", "Bebidas");
    type("Monto del gasto 1", "300");
    fireEvent.click(screen.getByRole("button", { name: "Añadir gasto" }));
    expect(screen.getByLabelText("Gasto 2")).toHaveFocus();
    type("Gasto 2", "Transporte");
    // A medias no se guarda, y se dice por qué.
    const pay = screen.getByRole("button", { name: "Crear y pagar" });
    expect(pay).toBeDisabled();
    expect(screen.getByText(/necesita una descripción y un monto/)).toBeVisible();
    type("Monto del gasto 2", "200");
    expect(screen.getByText("500 CUP")).toBeInTheDocument();
    // Una fila vacía de más no estorba.
    fireEvent.click(screen.getByRole("button", { name: "Añadir gasto" }));
    fireEvent.click(pay);

    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/facturas/f1#panel=pago")
    );
    expect(mocks.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        total: undefined,
        items: [
          { description: "Bebidas", amount: "300" },
          { description: "Transporte", amount: "200" },
        ],
      })
    );
  });

  it("al editar abre con sus gastos y se puede quitar uno", async () => {
    render(
      <InvoiceForm
        {...OPTIONS}
        invoice={{
          ...INVOICE,
          items: [
            { description: "Bebidas", amount: "300" },
            { description: "Hielo", amount: "700" },
          ],
        }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Quitar gasto 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(mocks.updateInvoice).toHaveBeenCalled());
    expect(mocks.updateInvoice.mock.calls[0][0].items).toEqual([
      { description: "Hielo", amount: "700" },
    ]);
  });

  it("al editar conserva SU contacto aunque otro se llame igual", async () => {
    render(<InvoiceForm {...OPTIONS} invoice={INVOICE} />);
    type("Concepto", "Luz de diciembre");
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Factura actualizada")
    );
    expect(mocks.updateInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "f1",
        description: "Luz de diciembre",
        contactId: "c2",
        categoryId: "luz",
        number: "A-1",
      })
    );
  });

  it("con pagos bloquea la moneda y el tipo, y dice por qué", () => {
    render(
      <InvoiceForm {...OPTIONS} invoice={{ ...INVOICE, hasPayments: true }} />
    );
    expect(screen.getByRole("button", { name: "Por cobrar" })).toBeDisabled();
    expect(screen.getAllByRole("combobox")[0]).toBeDisabled();
    expect(screen.getByText(/Ya tiene pagos registrados/)).toBeInTheDocument();
  });
});
