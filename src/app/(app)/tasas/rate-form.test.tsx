// Tests del formulario «Registrar tasa»: par fijo del detalle de un par y
// envío a través de runAction.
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
  createExchangeRate: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// La server action importa Prisma (server-only): siempre mockeada aquí.
vi.mock("@/app/actions/rate-actions", () => ({
  createExchangeRate: mocks.createExchangeRate,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { RateForm } from "./rate-form";

const CURRENCIES = [
  { id: "cup", code: "CUP" },
  { id: "usd", code: "USD" },
  { id: "eur", code: "EUR" },
];

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RateForm", () => {
  it("por defecto propone la segunda moneda contra la primera (la base)", () => {
    render(<RateForm currencies={CURRENCIES} />);
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    // El rótulo visible dice qué se escribe, no un ejemplo.
    expect(screen.getByLabelText("Tasa (CUP por 1 USD)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("con el par fijo no hay selectores y guarda ESE par", async () => {
    mocks.createExchangeRate.mockResolvedValue({
      success: true,
      data: { id: "r1" },
    });
    render(
      <RateForm
        currencies={CURRENCIES}
        defaultFromId="eur"
        defaultToId="cup"
        lockPair
      />
    );
    expect(screen.queryByRole("combobox")).toBeNull();

    const field = screen.getByLabelText("Tasa (CUP por 1 EUR)");
    fireEvent.change(field, { target: { value: "458.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Tasa guardada")
    );
    expect(mocks.createExchangeRate).toHaveBeenCalledWith({
      fromCurrencyId: "eur",
      toCurrencyId: "cup",
      rate: "458.5",
    });
    expect(mocks.refresh).toHaveBeenCalled();
    // Campo vacío de nuevo: sin tasa, «Guardar» no admite un segundo envío.
    expect(field).toHaveValue("");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("un error del servicio se anuncia y deja corregir", async () => {
    mocks.createExchangeRate.mockResolvedValue({
      success: false,
      error: "La tasa debe ser mayor que cero",
    });
    render(<RateForm currencies={CURRENCIES} />);

    fireEvent.change(screen.getByLabelText(/^Tasa/), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La tasa debe ser mayor que cero"
    );
    expect(screen.getByLabelText(/^Tasa/)).toHaveValue("0");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("sin red no se queda colgado en «Guardando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createExchangeRate.mockRejectedValue(new Error("Failed to fetch"));
    render(<RateForm currencies={CURRENCIES} />);

    fireEvent.change(screen.getByLabelText(/^Tasa/), {
      target: { value: "435" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONNECTION_ERROR
    );
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });
});
