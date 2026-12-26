import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
// Solo el tipo: el módulo real es server-only (Prisma).
import type { AccountWithBalance } from "@/lib/balances";

// dashboard-widgets.tsx consulta Prisma y las métricas de Inicio: de mentira.
const mocks = vi.hoisted(() => ({
  transactionFindMany: vi.fn(),
  incomeCardData: vi.fn(),
}));

vi.mock("server-only", () => ({}));
// «Registrar aquí» abre el panel de registro (usePanel usa el router).
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/db", () => ({
  prisma: { transaction: { findMany: mocks.transactionFindMany } },
}));
vi.mock("@/lib/metrics", () => ({
  activityMapData: vi.fn(),
  incomeCardData: mocks.incomeCardData,
}));

import {
  AccountCardWidget,
  CurrencyTotalsWidget,
  IncomeCardWidget,
  RatePairWidget,
  WidgetGuard,
  WidgetPlaceholder,
} from "./dashboard-widgets";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const CUP = { id: "cup", code: "CUP", symbol: "$", decimalPlaces: 0 };

const account = (over: Partial<AccountWithBalance> = {}): AccountWithBalance => ({
  id: "a1",
  name: "Efectivo",
  type: "CASH",
  icon: null,
  archived: false,
  excludeFromTotals: false,
  currency: CUP,
  group: null,
  balanceMinor: 4750,
  ...over,
});

// WidgetGuard es lo que impide que un gadget roto deje Inicio (y con él el
// personalizador, la única forma de quitarlo) en la pantalla de error.
describe("WidgetGuard", () => {
  const guarded = (render: () => React.ReactNode | Promise<React.ReactNode>) =>
    WidgetGuard({ render });

  it("pinta lo que devuelve el gadget, sea síncrono o asíncrono", async () => {
    render(<>{await guarded(() => <p>Gadget listo</p>)}</>);
    expect(screen.getByText("Gadget listo")).toBeInTheDocument();

    cleanup();
    render(<>{await guarded(async () => <p>Gadget con datos</p>)}</>);
    expect(screen.getByText("Gadget con datos")).toBeInTheDocument();
  });

  it("si su carga de datos falla pinta el aviso en vez de lanzar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <>
        {await guarded(async () => {
          throw new Error("P1001: sin conexión");
        })}
      </>
    );

    expect(screen.getByText("No se pudo cargar")).toBeInTheDocument();
    expect(screen.getByText(/«Personalizar Inicio»/)).toBeInTheDocument();
    expect(log).toHaveBeenCalled();
  });

  it("también recoge un fallo síncrono al construir el gadget", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const node = await guarded(() => {
      throw new Error("dato inesperado");
    });
    render(<>{node}</>);
    expect(screen.getByText("No se pudo cargar")).toBeInTheDocument();
  });

  it("nunca devuelve null: el panel empareja gadgets y nodos por índice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await guarded(() => {
        throw new Error("x");
      })
    ).not.toBeNull();
  });
});

describe("WidgetPlaceholder", () => {
  it("es un vacío compacto que llena la celda, sin encabezado", () => {
    const { container } = render(
      <WidgetPlaceholder
        title="Deuda no disponible"
        description="Elige otra desde «Personalizar Inicio»."
      />
    );
    expect(screen.getByText("Deuda no disponible").tagName).toBe("P");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    const root = container.firstElementChild!;
    expect(root.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["h-full", "border-dashed"])
    );
    // Un solo elemento raíz: es el nodo del gadget dentro de su celda.
    expect(container.children).toHaveLength(1);
  });
});

describe("gadgets que ya existían", () => {
  it("la tarjeta de cuenta avisa si su cuenta ya no está", async () => {
    render(
      await AccountCardWidget({
        userId: "u1",
        widget: { id: "w", type: "accountCard", accountId: "a1" },
        account: undefined,
      })
    );
    expect(screen.getByText("Cuenta no disponible")).toBeInTheDocument();
    expect(mocks.transactionFindMany).not.toHaveBeenCalled();
  });

  it("la tarjeta de cuenta enlaza a la cuenta y solo consulta movimientos si se piden", async () => {
    render(
      await AccountCardWidget({
        userId: "u1",
        widget: { id: "w", type: "accountCard", accountId: "a1" },
        account: account(),
      })
    );
    expect(screen.getByRole("link", { name: "Efectivo" })).toHaveAttribute(
      "href",
      "/cuentas/a1"
    );
    expect(screen.getByText("4 750 CUP")).toBeInTheDocument();
    expect(mocks.transactionFindMany).not.toHaveBeenCalled();

    cleanup();
    mocks.transactionFindMany.mockResolvedValue([]);
    render(
      await AccountCardWidget({
        userId: "u1",
        widget: { id: "w", type: "accountCard", accountId: "a1", showMovements: true },
        account: account(),
      })
    );
    expect(mocks.transactionFindMany).toHaveBeenCalledTimes(1);
    expect(mocks.transactionFindMany.mock.calls[0][0].where.userId).toBe("u1");
    expect(screen.getByText("Sin movimientos todavía.")).toBeInTheDocument();
  });

  it("si la consulta de movimientos falla, el fallo sale del gadget (lo recoge WidgetGuard)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.transactionFindMany.mockRejectedValue(new Error("sin conexión"));
    const widget = {
      id: "w",
      type: "accountCard" as const,
      accountId: "a1",
      showMovements: true,
    };

    render(
      <>
        {await WidgetGuard({
          render: () =>
            AccountCardWidget({ userId: "u1", widget, account: account() }),
        })}
      </>
    );

    expect(screen.getByText("No se pudo cargar")).toBeInTheDocument();
    expect(screen.queryByText("Efectivo")).not.toBeInTheDocument();
  });

  it("totales por moneda: sin cuentas es un vacío que no repite «Sin cuentas todavía»", () => {
    render(<CurrencyTotalsWidget accounts={[]} />);
    expect(screen.getByText("Sin totales todavía")).toBeInTheDocument();
    // Los E2E buscan ese texto y debe ser único en Inicio (sección Cuentas).
    expect(screen.queryByText(/Sin cuentas todavía/)).not.toBeInTheDocument();
  });

  it("totales por moneda: un total por divisa, sin convertir", () => {
    render(
      <CurrencyTotalsWidget
        accounts={[
          account({ balanceMinor: 1000 }),
          account({ id: "a2", balanceMinor: 250 }),
          account({
            id: "a3",
            currency: { id: "usd", code: "USD", symbol: "$", decimalPlaces: 2 },
            balanceMinor: -1250,
          }),
        ]}
      />
    );
    expect(
      screen.getByRole("heading", { name: "Totales por moneda" })
    ).toBeInTheDocument();
    expect(screen.getByText("1 250 CUP")).toBeInTheDocument();
    expect(screen.getByText("-12.50 USD").className).toContain("text-danger");
  });

  it("totales por moneda: las cuentas de control no suman", () => {
    render(
      <CurrencyTotalsWidget
        accounts={[
          account({ balanceMinor: 1000 }),
          account({ id: "a2", balanceMinor: 250, excludeFromTotals: true }),
        ]}
      />
    );
    expect(screen.getByText("1 000 CUP")).toBeInTheDocument();
  });

  it("tasa: con una moneda oculta o eliminada lo explica", () => {
    render(<RatePairWidget fromCode={undefined} toCode="CUP" values={[]} />);
    expect(screen.getByText("Tasa no disponible")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("tasa: muestra la última y enlaza al par", () => {
    render(
      <RatePairWidget fromCode="USD" toCode="CUP" values={[4_200_000, 4_355_000]} />
    );
    expect(screen.getByRole("link", { name: "USD → CUP" })).toHaveAttribute(
      "href",
      "/tasas/USD/CUP"
    );
    expect(screen.getByText("1 USD = 435.5 CUP")).toBeInTheDocument();
  });

  it("resumen de ingresos: sin datos distingue cuenta borrada de falta de base", async () => {
    mocks.incomeCardData.mockResolvedValue(null);

    render(
      await IncomeCardWidget({
        userId: "u1",
        widget: { id: "w", type: "incomeCard", accountId: "a1" },
        base: null,
      })
    );
    expect(screen.getByText("Cuenta no disponible")).toBeInTheDocument();

    cleanup();
    render(
      await IncomeCardWidget({
        userId: "u1",
        widget: { id: "w", type: "incomeCard" },
        base: null,
      })
    );
    expect(screen.getByText("Falta la moneda base")).toBeInTheDocument();
  });
});
