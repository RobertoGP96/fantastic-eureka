import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseEltoqueHistory,
  parseEltoqueRates,
  type EltoqueCode,
} from "@/lib/eltoque-core";

const mocks = vi.hoisted(() => ({
  eltoqueRates: vi.fn(),
  isEltoqueConfigured: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/metrics", () => ({
  activityMapData: vi.fn(),
  incomeCardData: vi.fn(),
}));
vi.mock("@/lib/eltoque", () => mocks);

import { EltoqueRatesWidget } from "./eltoque-widget";

const current = parseEltoqueRates({
  fecha: "2026-12-17",
  hora: "10:32:05",
  tasas: [
    { moneda: "USD", valor: 470 },
    { moneda: "EUR", valor: 512.5 },
  ],
});
const history = parseEltoqueHistory({
  monedas: [
    { moneda: "USD", dias: [{ fecha: "2026-12-16", valor: 475 }] },
    { moneda: "EUR", dias: [{ fecha: "2026-12-16", valor: 512.5 }] },
  ],
});

beforeEach(() => {
  mocks.isEltoqueConfigured.mockReturnValue(true);
  mocks.eltoqueRates.mockResolvedValue({ current, history });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = async (rateCodes?: EltoqueCode[]) =>
  render(
    await EltoqueRatesWidget({
      widget: { id: "w", type: "eltoqueRates", rateCodes },
    })
  );

describe("EltoqueRatesWidget", () => {
  it("pinta cada tasa en CUP con su variación", async () => {
    await show();
    expect(
      screen.getByRole("heading", { name: "Tasas elTOQUE" })
    ).toBeInTheDocument();
    expect(screen.getByText("470 CUP")).toBeInTheDocument();
    expect(screen.getByText("-5 CUP")).toBeInTheDocument();
    expect(screen.getByText("512.5 CUP")).toBeInTheDocument();
    expect(screen.getByText("Sin cambios")).toBeInTheDocument();
  });

  it("cita siempre a elTOQUE como fuente", async () => {
    await show();
    expect(screen.getByRole("link", { name: "elTOQUE" })).toHaveAttribute(
      "href",
      "https://eltoque.com"
    );
  });

  it("sin histórico no habla de variación", async () => {
    mocks.eltoqueRates.mockResolvedValue({ current, history: new Map() });
    await show();
    expect(screen.getByText("470 CUP")).toBeInTheDocument();
    expect(screen.queryByText(/variación/)).not.toBeInTheDocument();
  });

  it("avisa si ninguna de las elegidas se publica", async () => {
    await show(["CLA"]);
    expect(screen.getByText("Sin tasas por ahora")).toBeInTheDocument();
  });

  it("sin Clave API lo dice y no pide nada", async () => {
    mocks.isEltoqueConfigured.mockReturnValue(false);
    await show();
    expect(
      screen.getByText("Tasas de elTOQUE sin configurar")
    ).toBeInTheDocument();
    expect(mocks.eltoqueRates).not.toHaveBeenCalled();
  });
});
