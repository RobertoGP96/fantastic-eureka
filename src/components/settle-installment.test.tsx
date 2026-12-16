// Tests del formulario de saldar/omitir una cuota (lista de mensualidades y
// detalles de deuda y de mensualidad).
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
  settleInstallment: vi.fn(),
  skipInstallment: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/plan-actions", () => ({
  settleInstallment: mocks.settleInstallment,
  skipInstallment: mocks.skipInstallment,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { SettleInstallment } from "./settle-installment";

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
  props: Partial<React.ComponentProps<typeof SettleInstallment>> = {}
) {
  return render(
    <SettleInstallment
      installmentId="i1"
      accounts={ACCOUNTS}
      defaultAmount="1000"
      currencyCode="CUP"
      kind="COLLECT"
      {...props}
    />
  );
}

const primaryButtons = () =>
  screen.queryAllByRole("button", { name: /Cobrar|Pagar/ });

describe("SettleInstallment", () => {
  // Contrato de «Cuotas pendientes» (e2e/deuda-plan.spec.ts): un combobox y
  // un botón «Cobrar»/«Pagar», ni uno más.
  it("pinta un solo combobox y un solo botón principal", () => {
    renderForm();
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(primaryButtons()).toHaveLength(1);
    expect(primaryButtons()[0]).toHaveTextContent(/^Cobrar$/);
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("1000");
  });

  it("el botón principal sigue al tipo de la mensualidad", () => {
    renderForm({ kind: "PAY" });
    expect(primaryButtons()).toHaveLength(1);
    expect(primaryButtons()[0]).toHaveTextContent(/^Pagar$/);
  });

  it("nombra el grupo con la mensualidad a la que pertenece la cuota", () => {
    const { rerender } = renderForm({ label: "Renta local" });
    expect(
      screen.getByRole("group", { name: "Cuota de Renta local" })
    ).toBeInTheDocument();

    rerender(
      <SettleInstallment
        installmentId="i1"
        accounts={ACCOUNTS}
        defaultAmount="1000"
        currencyCode="CUP"
        kind="COLLECT"
      />
    );
    expect(
      screen.getByRole("group", { name: "Saldar cuota" })
    ).toBeInTheDocument();
  });

  it("saldar: llama a la action, avisa, refresca y NO se rehabilita", async () => {
    mocks.settleInstallment.mockResolvedValue({
      success: true,
      data: { id: "i1" },
    });
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.settleInstallment).toHaveBeenCalledWith({
      installmentId: "i1",
      accountId: "a1",
      amount: "1000",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Cobro registrado");
    // Hasta que el refresco traiga la cuota siguiente (otra key), un segundo
    // toque no puede relanzar el cobro.
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    expect(mocks.settleInstallment).toHaveBeenCalledTimes(1);
  });

  it("Enter en el monto salda con el monto editado", async () => {
    mocks.settleInstallment.mockResolvedValue({
      success: true,
      data: { id: "i1" },
    });
    renderForm({ kind: "PAY" });
    const amount = screen.getByLabelText("Monto en CUP");

    fireEvent.change(amount, { target: { value: " 800 " } });
    fireEvent.submit(amount.closest("form")!);

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.settleInstallment).toHaveBeenCalledWith({
      installmentId: "i1",
      accountId: "a1",
      amount: "800",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Pago registrado");
  });

  it("sin monto no se puede saldar", () => {
    renderForm();
    const amount = screen.getByLabelText("Monto en CUP");

    fireEvent.change(amount, { target: { value: "  " } });

    expect(screen.getByRole("button", { name: "Cobrar" })).toBeDisabled();
    fireEvent.submit(amount.closest("form")!);
    expect(mocks.settleInstallment).not.toHaveBeenCalled();
  });

  it("si el servicio lo rechaza muestra el motivo y se rehabilita", async () => {
    mocks.settleInstallment.mockResolvedValue({
      success: false,
      error: "El monto supera el saldo pendiente de la deuda (400 CUP)",
    });
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El monto supera el saldo pendiente de la deuda (400 CUP)"
    );
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja colgado con los botones deshabilitados", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.settleInstallment.mockRejectedValue(new Error("Failed to fetch"));
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeEnabled();
  });

  it("«Omitir» pide confirmación: un solo toque no omite nada", () => {
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));

    expect(mocks.skipInstallment).not.toHaveBeenCalled();
    expect(screen.getByText(/¿Omitir esta cuota\?/)).toHaveTextContent(
      "Queda sin cobrar y no se puede deshacer."
    );
    // La pregunta sustituye al formulario: nunca hay un segundo botón
    // principal ni un segundo combobox.
    expect(primaryButtons()).toHaveLength(0);
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Omitir" })).toBeEnabled();
    // El foco cae en «Cancelar», no en el botón que confirma.
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  });

  it("«Cancelar» vuelve al formulario con el monto que se había escrito", () => {
    renderForm({ kind: "PAY" });
    fireEvent.change(screen.getByLabelText("Monto en CUP"), {
      target: { value: "750" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    expect(screen.getByText(/Queda sin pagar/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(mocks.skipInstallment).not.toHaveBeenCalled();
    expect(screen.queryByText(/¿Omitir esta cuota\?/)).toBeNull();
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("750");
    expect(primaryButtons()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Omitir" })).toHaveFocus();
  });

  it("confirmar omite la cuota, avisa, refresca y NO se rehabilita", async () => {
    mocks.skipInstallment.mockResolvedValue({
      success: true,
      data: { id: "i1" },
    });
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.skipInstallment).toHaveBeenCalledWith("i1");
    expect(mocks.settleInstallment).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith("Cuota omitida");
    expect(screen.getByRole("button", { name: "Omitir" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });

  it("si omitir falla (también sin red) vuelve al formulario con el motivo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.skipInstallment.mockRejectedValue(new Error("Failed to fetch"));
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.queryByText(/¿Omitir esta cuota\?/)).toBeNull();
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("con cuenta vinculada el selector espera tras «Cambiar cuenta»", () => {
    renderForm({ kind: "PAY", defaultAccountId: "a2" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Banco CUP")).toBeInTheDocument();
    expect(screen.getByText(/Sale de/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cambiar cuenta" }));

    // Un único combobox, ya con la cuenta vinculada y con el foco.
    const picker = screen.getByRole("combobox", {
      name: "Cuenta de la que sale el pago",
    });
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(picker).toHaveTextContent("Banco CUP");
    expect(picker).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Cambiar cuenta" })).toBeNull();
  });

  it("salda desde la cuenta vinculada sin tener que elegirla", async () => {
    mocks.settleInstallment.mockResolvedValue({
      success: true,
      data: { id: "i1" },
    });
    renderForm({ defaultAccountId: "a2" });

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.settleInstallment).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: "a2" })
    );
  });

  it("sin cuentas en la moneda invita a crear una y no pinta formulario", () => {
    renderForm({ accounts: [], currencyCode: "MLC", kind: "PAY" });
    expect(
      screen.getByText(/crea una cuenta en mlc para registrar el pago/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
