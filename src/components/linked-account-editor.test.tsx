// Tests del selector de cuenta vinculada de deudas y planes.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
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
  setDebtAccount: vi.fn(),
  setPlanAccount: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/debt-actions", () => ({
  setDebtAccount: mocks.setDebtAccount,
}));
vi.mock("@/app/actions/plan-actions", () => ({
  setPlanAccount: mocks.setPlanAccount,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { createRouterDouble } from "@/test/router-double";
import { LinkedAccountEditor } from "./linked-account-editor";

// jsdom no trae estas APIs y el listado de Radix Select las usa al abrirse.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const accounts = [
  { id: "a1", name: "Efectivo CUP" },
  { id: "a2", name: "Banco CUP" },
];

/** Abre el selector y elige una opción con el teclado, como haría un usuario. */
async function choose(option: string) {
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: option }), {
    key: "Enter",
  });
}

function editor(
  props: Partial<React.ComponentProps<typeof LinkedAccountEditor>> = {}
) {
  return (
    <LinkedAccountEditor
      kind="debt"
      targetId="d1"
      accounts={accounts}
      currentAccountId="a1"
      currencyCode="CUP"
      {...props}
    />
  );
}

/**
 * Monta el editor bajo un router cuyo refresco se queda en vuelo hasta
 * `router.settle()`. Un refresco CON cambios trae por props la cuenta que se
 * acaba de guardar (a2); sin cambios, sigue llegando la de antes (a1).
 */
function renderWithRouter() {
  const router = createRouterDouble();
  mocks.refresh.mockImplementation(router.refresh);
  render(
    <router.Page>
      {(version) => editor({ currentAccountId: version === 0 ? "a1" : "a2" })}
    </router.Page>
  );
  return router;
}

describe("LinkedAccountEditor", () => {
  it("muestra la cuenta vinculada actual", () => {
    render(
      <LinkedAccountEditor
        kind="debt"
        targetId="d1"
        accounts={accounts}
        currentAccountId="a2"
        currencyCode="CUP"
      />
    );
    expect(screen.getByRole("combobox")).toHaveTextContent("Banco CUP");
  });

  it("muestra 'Sin cuenta' cuando no hay vínculo", () => {
    render(
      <LinkedAccountEditor
        kind="plan"
        targetId="p1"
        accounts={accounts}
        currentAccountId={null}
        currencyCode="CUP"
      />
    );
    expect(screen.getByRole("combobox")).toHaveTextContent("Sin cuenta");
  });

  it("invita a crear cuenta cuando no hay ninguna en la moneda", () => {
    render(
      <LinkedAccountEditor
        kind="debt"
        targetId="d1"
        accounts={[]}
        currentAccountId={null}
        currencyCode="MLC"
      />
    );
    expect(screen.getByText(/crea una cuenta en mlc/i)).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("el selector se llama como su rótulo visible", () => {
    render(editor());
    expect(
      screen.getByRole("combobox", { name: "Cuenta habitual" })
    ).toBeInTheDocument();
  });

  it("guarda el cambio al elegir y sigue deshabilitado hasta que llega el refresco", async () => {
    mocks.setDebtAccount.mockResolvedValue({
      success: true,
      data: { id: "d1" },
    });
    const router = renderWithRouter();

    await choose("Banco CUP");

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.setDebtAccount).toHaveBeenCalledWith({
      debtId: "d1",
      accountId: "a2",
    });
    expect(mocks.setPlanAccount).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith("Cuenta vinculada");
    // Refresco en vuelo: ya muestra la cuenta guardada, pero no admite otro
    // cambio a medias.
    expect(router.isPending()).toBe(true);
    expect(screen.getByRole("combobox")).toHaveTextContent("Banco CUP");
    expect(screen.getByRole("combobox")).toBeDisabled();

    // El refresco trae la cuenta nueva por props: ahí se suelta.
    await router.settle({ changed: true });
    await waitFor(() => expect(screen.getByRole("combobox")).toBeEnabled());
    expect(screen.getByRole("combobox")).toHaveTextContent("Banco CUP");
  });

  it("con la action en vuelo el selector no admite otro cambio", async () => {
    let finish!: (result: { success: true; data: { id: string } }) => void;
    mocks.setDebtAccount.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(editor());

    await choose("Banco CUP");

    await waitFor(() => expect(screen.getByRole("combobox")).toBeDisabled());
    expect(mocks.refresh).not.toHaveBeenCalled();

    finish({ success: true, data: { id: "d1" } });
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
  });

  // Antes el selector solo se soltaba cuando llegaba OTRA cuenta por props:
  // si el refresco no la traía se quedaba deshabilitado hasta recargar.
  it("si el refresco no trae la cuenta nueva, el selector se suelta igual", async () => {
    mocks.setDebtAccount.mockResolvedValue({
      success: true,
      data: { id: "d1" },
    });
    const router = renderWithRouter();

    await choose("Banco CUP");
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("combobox")).toBeDisabled();

    // Mismos datos: por props sigue llegando la cuenta de antes.
    await router.settle({ changed: false });

    await waitFor(() => expect(screen.getByRole("combobox")).toBeEnabled());
    // Sigue mostrando lo que se guardó, y se puede volver a cambiar.
    expect(screen.getByRole("combobox")).toHaveTextContent("Banco CUP");
    await choose("Sin cuenta");
    await waitFor(() =>
      expect(mocks.setDebtAccount).toHaveBeenLastCalledWith({
        debtId: "d1",
        accountId: null,
      })
    );
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));
  });

  it("«Sin cuenta» desvincula (accountId null) con la action del plan", async () => {
    mocks.setPlanAccount.mockResolvedValue({
      success: true,
      data: { id: "p1" },
    });
    render(editor({ kind: "plan", targetId: "p1" }));

    await choose("Sin cuenta");

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.setPlanAccount).toHaveBeenCalledWith({
      planId: "p1",
      accountId: null,
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Cuenta desvinculada");
  });

  it("si el servicio lo rechaza restaura la cuenta anterior y muestra el motivo", async () => {
    mocks.setDebtAccount.mockResolvedValue({
      success: false,
      error: "La cuenta debe estar en CUP (la moneda de la deuda)",
    });
    render(editor());

    await choose("Banco CUP");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La cuenta debe estar en CUP (la moneda de la deuda)"
    );
    expect(screen.getByRole("combobox")).toHaveTextContent("Efectivo CUP");
    expect(screen.getByRole("combobox")).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja deshabilitado con una cuenta sin guardar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.setDebtAccount.mockRejectedValue(new Error("Failed to fetch"));
    render(editor());

    await choose("Banco CUP");

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.getByRole("combobox")).toHaveTextContent("Efectivo CUP");
    expect(screen.getByRole("combobox")).toBeEnabled();
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it("recoge una cuenta cambiada desde fuera (props nuevas)", () => {
    const { rerender } = render(editor());
    expect(screen.getByRole("combobox")).toHaveTextContent("Efectivo CUP");

    rerender(editor({ currentAccountId: null }));
    expect(screen.getByRole("combobox")).toHaveTextContent("Sin cuenta");
  });
});
