// Tests del formulario «Registrar tasa»: par fijo del detalle de un par y
// envío a través de runAction. Se pinta SIN drawer: fuera de uno,
// useFormDrawer devuelve un contexto neutro.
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
  createExchangeRate: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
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

// La ayuda del campo va DENTRO de su <label>: se localiza por el comienzo.
const rateField = () => screen.getByLabelText(/^Tasa/);

describe("RateForm", () => {
  it("por defecto propone la segunda moneda contra la primera (la base)", () => {
    render(<RateForm currencies={CURRENCIES} />);
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    expect(screen.getByText(/Cuántos CUP vale 1 USD/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("con el par fijo no hay selectores y guarda ESE par", async () => {
    mocks.createExchangeRate.mockResolvedValue({
      success: true,
      data: { id: "r1" },
    });
    render(
      <RateForm
        currencies={[CURRENCIES[2], CURRENCIES[0]]}
        defaultFromId="eur"
        defaultToId="cup"
        lockPair
      />
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Invertir el par" })
    ).toBeNull();
    expect(screen.getByText(/Cuántos CUP vale 1 EUR/)).toBeInTheDocument();

    fireEvent.change(rateField(), { target: { value: "458.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Tasa guardada")
    );
    expect(mocks.createExchangeRate).toHaveBeenCalledWith({
      fromCurrencyId: "eur",
      toCurrencyId: "cup",
      rate: "458.5",
    });
    // Formulario de drawer: la action revalida y los datos llegan por props.
    expect(mocks.refresh).not.toHaveBeenCalled();
    // Sigue bloqueado mientras el drawer se cierra: no hay segundo envío.
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
  });

  it("un error del servicio se anuncia y deja corregir", async () => {
    mocks.createExchangeRate.mockResolvedValue({
      success: false,
      error: "La tasa debe ser mayor que cero",
    });
    render(<RateForm currencies={CURRENCIES} />);

    fireEvent.change(rateField(), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La tasa debe ser mayor que cero"
    );
    expect(rateField()).toHaveValue("0");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("sin red no se queda colgado en «Guardando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createExchangeRate.mockRejectedValue(new Error("Failed to fetch"));
    render(<RateForm currencies={CURRENCIES} />);

    fireEvent.change(rateField(), { target: { value: "435" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONNECTION_ERROR
    );
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });
});
