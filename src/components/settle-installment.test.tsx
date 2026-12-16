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

// El ConfirmDrawer real es un drawer de vaul (portal, matchMedia, animación):
// aquí basta un doble con su mismo contrato — `onConfirm` devuelve el motivo
// del fallo (se muestra y sigue abierto) o null, y quien llama lo cierra.
vi.mock("@/components/confirm-drawer", async () => {
  const { useState } = await import("react");
  return {
    ConfirmDrawer: ({
      open,
      onClose,
      title,
      description,
      confirmLabel,
      onConfirm,
    }: {
      open: boolean;
      onClose: () => void;
      title: string;
      description: string;
      confirmLabel: string;
      onConfirm: () => Promise<string | null>;
    }) => {
      const [error, setError] = useState<string | null>(null);
      if (!open) return null;
      return (
        <div role="dialog" aria-label={title}>
          <p>{description}</p>
          {error && <div role="alert">{error}</div>}
          <button
            type="button"
            onClick={async () => setError((await onConfirm()) ?? null)}
          >
            {confirmLabel}
          </button>
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
        </div>
      );
    },
  };
});

import { CONNECTION_ERROR } from "@/lib/run-action";
import { createRouterDouble } from "@/test/router-double";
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

const OK = { success: true, data: { id: "i1" } };
const NOT_PENDING = { success: false, error: "La cuota no está pendiente" };

/**
 * Monta el formulario bajo un router cuyo refresco se queda en vuelo hasta
 * `router.settle()`. Como las páginas, le pone `key` por cuota: cada refresco
 * CON cambios trae la cuota siguiente (i1, i2…).
 */
function renderWithRouter() {
  const router = createRouterDouble();
  mocks.refresh.mockImplementation(router.refresh);
  render(
    <router.Page>
      {(version) => {
        const id = `i${version + 1}`;
        return (
          <SettleInstallment
            key={id}
            installmentId={id}
            accounts={ACCOUNTS}
            defaultAmount="1000"
            currencyCode="CUP"
            kind="COLLECT"
          />
        );
      }}
    </router.Page>
  );
  return router;
}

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

  it("saldar: con la action en vuelo no admite otro toque; al volver avisa y refresca", async () => {
    let finish!: (result: typeof OK) => void;
    mocks.settleInstallment.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    // La action no ha vuelto: ni un segundo toque ni Enter relanzan el cobro.
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    fireEvent.submit(screen.getByLabelText("Monto en CUP").closest("form")!);
    expect(mocks.settleInstallment).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();

    finish(OK);

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.settleInstallment).toHaveBeenCalledWith({
      installmentId: "i1",
      accountId: "a1",
      amount: "1000",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Cobro registrado");
  });

  it("saldar: sigue bloqueado mientras la página se refresca y la cuota siguiente llega con su propio formulario", async () => {
    mocks.settleInstallment.mockResolvedValue(OK);
    const router = renderWithRouter();
    fireEvent.change(screen.getByLabelText("Monto en CUP"), {
      target: { value: "800" },
    });
    // Cada cambio del atributo `disabled` del botón, para vigilar el relevo.
    const flips: MutationRecord[] = [];
    const observer = new MutationObserver((records) => flips.push(...records));
    observer.observe(screen.getByRole("button", { name: "Cobrar" }), {
      attributeFilter: ["disabled"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    // La action ya volvió pero la página nueva no: la cuota saldada sigue en
    // pantalla y un segundo toque no puede relanzar el cobro.
    expect(router.isPending()).toBe(true);
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    fireEvent.submit(screen.getByLabelText("Monto en CUP").closest("form")!);
    expect(mocks.settleInstallment).toHaveBeenCalledTimes(1);
    // El relevo de `saving` a `refreshing` no deja ningún pintado con el
    // botón libre: `disabled` cambió UNA vez (al tocar) y no ha vuelto atrás.
    flips.push(...observer.takeRecords());
    observer.disconnect();
    expect(flips).toHaveLength(1);

    await router.settle({ changed: true });

    // Contrato de «Cuotas pendientes» tras saldar: UN botón, de la cuota
    // siguiente, libre y con su monto propuesto (no el editado de la anterior).
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled()
    );
    expect(primaryButtons()).toHaveLength(1);
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("1000");
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));
    expect(mocks.settleInstallment).toHaveBeenLastCalledWith(
      expect.objectContaining({ installmentId: "i2" })
    );
  });

  // El caso del E2E (1 de 14 corridas): el cobro se guardó pero la página no
  // trajo la cuota siguiente. Antes los botones se quedaban muertos hasta
  // recargar a mano; ahora se sueltan cuando el refresco se asienta.
  it("saldar: si el refresco no trae la cuota siguiente se suelta y el segundo intento recibe la respuesta del servidor", async () => {
    mocks.settleInstallment
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(NOT_PENDING);
    const router = renderWithRouter();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeDisabled();

    // Mismos datos, misma key: nadie re-monta el formulario.
    await router.settle({ changed: false });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled()
    );
    expect(screen.getByRole("button", { name: "Omitir" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La cuota no está pendiente"
    );
    expect(mocks.settleInstallment).toHaveBeenCalledTimes(2);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled();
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

  // «Omitir» se confirma en un ConfirmDrawer (portal): el formulario no
  // cambia, así que el contrato «un combobox, un botón principal» se mantiene
  // también con la pregunta abierta.
  it("«Omitir» pide confirmación: un solo toque no omite nada", () => {
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));

    expect(mocks.skipInstallment).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "¿Omitir esta cuota?" });
    expect(dialog).toHaveTextContent(
      "Queda sin cobrar y se genera la siguiente. No se puede deshacer."
    );
    expect(primaryButtons()).toHaveLength(1);
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
  });

  it("«Cancelar» cierra la pregunta y conserva el monto que se había escrito", () => {
    renderForm({ kind: "PAY" });
    fireEvent.change(screen.getByLabelText("Monto en CUP"), {
      target: { value: "750" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Queda sin pagar/);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(mocks.skipInstallment).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("750");
    expect(primaryButtons()).toHaveLength(1);
  });

  it("confirmar omite la cuota, avisa, cierra la pregunta y sigue bloqueado hasta que llega la cuota siguiente", async () => {
    mocks.skipInstallment.mockResolvedValue(OK);
    const router = renderWithRouter();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Omitir cuota" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.skipInstallment).toHaveBeenCalledWith("i1");
    expect(mocks.settleInstallment).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith("Cuota omitida");
    // Refresco en vuelo: la pregunta ya se cerró y el formulario de la cuota
    // omitida no admite ningún toque.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeDisabled();

    await router.settle({ changed: true });

    // La cuota siguiente trae su formulario normal, sin la pregunta.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled()
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeEnabled();
  });

  it("omitir: si el refresco no trae nada, el formulario se suelta y repetir devuelve la respuesta del servidor", async () => {
    mocks.skipInstallment
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce(NOT_PENDING);
    const router = renderWithRouter();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Omitir cuota" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));

    await router.settle({ changed: false });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Omitir" })).toBeEnabled()
    );
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Omitir cuota" }));

    // El motivo se ve en la propia pregunta, que sigue abierta.
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La cuota no está pendiente"
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("si omitir falla (también sin red) la pregunta sigue abierta con el motivo y nada queda bloqueado", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.skipInstallment.mockRejectedValue(new Error("Failed to fetch"));
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Omitir cuota" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeEnabled();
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
