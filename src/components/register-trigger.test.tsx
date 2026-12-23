// El acceso abre el formulario en un popover (escritorio) o en una hoja
// inferior (móvil) sin salir de la página, y sigue siendo un enlace normal
// para abrirlo en otra pestaña.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { RegisterOptions } from "@/lib/form-option-types";

const mocks = vi.hoisted(() => ({
  pathname: "/",
  push: vi.fn(),
  replace: vi.fn(),
  showToast: vi.fn(),
  registerIncomeExpense: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/transaction-actions", () => ({
  registerIncomeExpense: mocks.registerIncomeExpense,
  registerTransfer: vi.fn(),
}));
// La hoja real (vaul) no funciona en jsdom: basta con saber que se usa ella.
vi.mock("@/components/form-drawer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./form-drawer")>()),
  FormDrawer: ({ open, title }: { open: boolean; title: string }) =>
    open ? <div data-testid="hoja">{title}</div> : null,
}));

import { closePanel } from "@/hooks/use-panel";
import { RegisterTrigger } from "./register-trigger";

const CUP = { id: "cup", code: "CUP", decimalPlaces: 2 };
const OPTIONS: RegisterOptions = {
  accounts: [
    { id: "a1", name: "Efectivo", currency: CUP },
    { id: "a2", name: "Banco", currency: CUP },
  ],
  categories: [],
  currencies: [CUP],
  pairRates: [],
  baseCurrencyId: "cup",
  cashBoxStock: {},
};

const fetchMock = vi.fn();
const respond = (body: unknown) =>
  fetchMock.mockResolvedValue({ json: async () => body });

function setup({ desktop }: { desktop: boolean }) {
  vi.stubGlobal("matchMedia", () => ({
    matches: desktop,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  render(
    <RegisterTrigger mode="ingreso" accountId="a2">
      Ingreso
    </RegisterTrigger>
  );
  return screen.getByRole("link", { name: "Ingreso" });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = window.location.pathname;
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  respond({ success: true, data: OPTIONS });
});

afterEach(() => {
  cleanup();
  closePanel("");
  vi.unstubAllGlobals();
});

describe("RegisterTrigger", () => {
  it("en escritorio abre un popover con el tipo y la cuenta preseleccionados", async () => {
    fireEvent.click(setup({ desktop: true }));

    const dialog = await screen.findByRole("dialog", {
      name: "Registrar movimiento",
    });
    expect(await screen.findByLabelText(/^Monto/)).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Banco · CUP");
    expect(screen.getByRole("button", { name: "Ingreso" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.queryByTestId("hoja")).toBeNull();
  });

  it("en móvil abre la hoja inferior", async () => {
    fireEvent.click(setup({ desktop: false }));
    expect(await screen.findByTestId("hoja")).toHaveTextContent(
      "Registrar movimiento"
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("al guardar se cierra y no navega", async () => {
    mocks.registerIncomeExpense.mockResolvedValue({
      success: true,
      data: { id: "t1" },
    });
    fireEvent.click(setup({ desktop: true }));
    fireEvent.change(await screen.findByLabelText(/^Monto/), {
      target: { value: "50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.registerIncomeExpense).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "INCOME", accountId: "a2", amount: "50" })
    );
    expect(mocks.showToast).toHaveBeenCalledWith("Ingreso registrado");
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("si falla la carga lo dice y deja reintentar", async () => {
    fetchMock.mockRejectedValueOnce(new Error("sin red"));
    fireEvent.click(setup({ desktop: true }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo cargar el formulario"
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByLabelText(/^Monto/)).toBeInTheDocument();
  });

  it("con Ctrl o estando en /registrar se comporta como un enlace", () => {
    const link = setup({ desktop: true });
    expect(link).toHaveAttribute("href", "/registrar?tipo=ingreso&cuenta=a2");
    // jsdom no navega: se corta tras comprobar que el enlace no lo hizo.
    const seen: boolean[] = [];
    const stop = (event: Event) => {
      seen.push(event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener("click", stop);
    fireEvent.click(link, { ctrlKey: true });
    window.removeEventListener("click", stop);
    expect(seen).toEqual([false]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
