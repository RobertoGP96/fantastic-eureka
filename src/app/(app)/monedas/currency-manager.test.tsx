// Tests de la lista de monedas: textos de fila, menú ⋮ y bloqueo mientras un
// cambio está en vuelo (un segundo toque en «Ocultar» lo deshacía).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  setBaseCurrency: vi.fn(),
  toggleCurrency: vi.fn(),
}));

vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/currency-actions", () => ({
  setBaseCurrency: mocks.setBaseCurrency,
  toggleCurrency: mocks.toggleCurrency,
}));
// El drawer real (vaul + matchMedia) no aporta nada aquí: basta con saber
// que se abre con su título y qué hace «confirmar».
vi.mock("@/components/confirm-drawer", () => ({
  ConfirmDrawer: ({
    open,
    title,
    confirmLabel,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    confirmLabel?: string;
    onConfirm: () => Promise<unknown>;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <button type="button" onClick={() => void onConfirm()}>
          {confirmLabel}
        </button>
      </div>
    ) : null,
}));

import {
  CurrencyManager,
  currencyMeta,
  type CurrencyItem,
} from "./currency-manager";

const currency = (over: Partial<CurrencyItem>): CurrencyItem => ({
  id: "cup",
  code: "CUP",
  name: "Peso cubano",
  symbol: "$",
  decimalPlaces: 0,
  isBase: false,
  active: true,
  kind: "CASH",
  accountCount: 0,
  denominationCount: 0,
  ...over,
});

const CURRENCIES: CurrencyItem[] = [
  currency({ isBase: true, accountCount: 1, denominationCount: 9 }),
  currency({
    id: "usd",
    code: "USD",
    name: "Dólar",
    decimalPlaces: 2,
    accountCount: 3,
    denominationCount: 1,
  }),
  currency({
    id: "mlc",
    code: "MLC",
    name: "Moneda libremente convertible",
    kind: "DIGITAL",
    decimalPlaces: 2,
    active: false,
  }),
];

beforeAll(() => {
  // Radix (menú y popper) los usa y jsdom no los trae.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Abre el menú ⋮ de una moneda (con teclado: jsdom no trae PointerEvent). */
const openMenu = (code: string) => {
  const trigger = screen.getByRole("button", { name: `Opciones de ${code}` });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
};

describe("currencyMeta", () => {
  it("efectivo sin billetes todavía: lo dice en vez de «0 denominaciones»", () => {
    expect(currencyMeta(currency({ name: "Euro", decimalPlaces: 1 }))).toBe(
      "Euro · sin denominaciones · 1 decimal"
    );
  });
});

describe("CurrencyManager", () => {
  it("pluraliza los contadores de cada fila", () => {
    render(<CurrencyManager currencies={CURRENCIES} />);
    expect(
      screen.getByText(
        "Peso cubano · 9 denominaciones · 1 cuenta · sin decimales"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("Dólar · 1 denominación · 3 cuentas · 2 decimales")
    ).toBeInTheDocument();
    // Digital: sin efectivo, no se habla de denominaciones.
    expect(
      screen.getByText("Moneda libremente convertible · 2 decimales")
    ).toBeInTheDocument();
  });

  it("cada fila es un enlace a su detalle; la base no lleva menú", () => {
    render(<CurrencyManager currencies={CURRENCIES} />);
    expect(screen.getByRole("link", { name: /USD/ })).toHaveAttribute(
      "href",
      "/monedas/usd"
    );
    expect(screen.queryByRole("button", { name: "Opciones de CUP" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Opciones de USD" })
    ).toBeInTheDocument();
  });

  it("el menú ofrece «Ocultar» a la visible y «Mostrar» a la oculta", () => {
    render(<CurrencyManager currencies={CURRENCIES} />);
    openMenu("USD");
    expect(screen.getByRole("menuitem", { name: "Hacer base" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Ocultar" })).toBeVisible();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    openMenu("MLC");
    expect(screen.getByRole("menuitem", { name: "Mostrar" })).toBeVisible();
  });

  it("mientras «Ocultar» está en vuelo no admite un segundo cambio", async () => {
    let resolve: (value: unknown) => void = () => {};
    mocks.toggleCurrency.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    render(<CurrencyManager currencies={CURRENCIES} />);

    openMenu("USD");
    fireEvent.click(screen.getByRole("menuitem", { name: "Ocultar" }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Opciones de USD" })
      ).toBeDisabled()
    );
    expect(screen.getByRole("button", { name: "Opciones de MLC" })).toBeDisabled();
    expect(mocks.toggleCurrency).toHaveBeenCalledTimes(1);

    resolve({ success: true, data: { id: "usd", active: false } });
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Moneda oculta")
    );
    expect(screen.getByRole("button", { name: "Opciones de USD" })).toBeEnabled();
  });

  it("sin red avisa y suelta el bloqueo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.toggleCurrency.mockRejectedValue(new Error("Failed to fetch"));
    render(<CurrencyManager currencies={CURRENCIES} />);

    openMenu("MLC");
    fireEvent.click(screen.getByRole("menuitem", { name: "Mostrar" }));

    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Opciones de MLC" })).toBeEnabled();
  });

  it("«Hacer base» pide confirmación antes de cambiar nada", async () => {
    mocks.setBaseCurrency.mockResolvedValue({
      success: true,
      data: { id: "usd" },
    });
    render(<CurrencyManager currencies={CURRENCIES} />);

    openMenu("USD");
    fireEvent.click(screen.getByRole("menuitem", { name: "Hacer base" }));
    expect(mocks.setBaseCurrency).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "¿Hacer de USD la moneda base?" })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar base" }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Moneda base actualizada")
    );
    expect(mocks.setBaseCurrency).toHaveBeenCalledWith("usd");
  });
});
