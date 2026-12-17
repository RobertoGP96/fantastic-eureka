// Barra de filtros de /movimientos: período explícito (Mes | Todo), filtros
// con nombre accesible y ningún enlace (los tests E2E cuentan los enlaces de
// toda la página y solo esperan los de las filas).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

import { FilterBar } from "./filter-bar";

beforeEach(() => {
  mocks.replace.mockReset();
  // «Mes» vuelve al mes en curso: se fija el reloj.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
  // El drawer «Filtros» (estrecho) consulta el ancho de la ventana.
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }))
  );
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const accounts = [
  { id: "a1", name: "Caja principal" },
  { id: "a2", name: "Banco viejo (archivada)" },
];
const categories = [{ id: "c1", name: "Alimentación" }];

const bar = (filters: Partial<Parameters<typeof FilterBar>[0]["filters"]> = {}) => (
  <FilterBar
    filters={{ mes: "2026-11", cuenta: "", categoria: "", tipo: "", ...filters }}
    accounts={accounts}
    categories={categories}
  />
);

/** Parámetros de la última navegación pedida. */
const lastQuery = () => {
  const url = mocks.replace.mock.lastCall?.[0] as string;
  return new URLSearchParams(url.split("?")[1]);
};

describe("FilterBar · período", () => {
  it("con un mes: «Mes» marcado, el mes a la vista y flechas para moverse", () => {
    render(bar());
    const period = screen.getByRole("group", { name: "Período" });
    expect(period).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mes" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Todo" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByText("Noviembre 2026")).toBeInTheDocument();
  });

  it("«Todo» quita el límite de fechas con un control visible", () => {
    render(bar());
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    expect(lastQuery().get("mes")).toBe("todos");
  });

  it("en todo el historial no hay flechas y «Mes» vuelve al mes en curso", () => {
    render(bar({ mes: "todos" }));
    expect(screen.getByText("Todo el historial")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mes anterior" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mes siguiente" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Mes" }));
    expect(lastQuery().get("mes")).toBe("2026-12");
  });

  it("pulsar el modo ya activo no navega", () => {
    render(bar());
    fireEvent.click(screen.getByRole("button", { name: "Mes" }));
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("las flechas pasan de mes, también entre años", () => {
    const { rerender } = render(bar({ mes: "2026-01" }));
    fireEvent.click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(lastQuery().get("mes")).toBe("2025-12");

    rerender(bar({ mes: "2026-12" }));
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(lastQuery().get("mes")).toBe("2027-01");
  });

  it("cambiar de período conserva los demás filtros", () => {
    render(bar({ cuenta: "a1", tipo: "EXPENSE" }));
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    const query = lastQuery();
    expect(query.get("cuenta")).toBe("a1");
    expect(query.get("tipo")).toBe("EXPENSE");
  });
});

// En jsdom no hay container queries: se pintan a la vez la variante ancha
// (selectores en la barra) y la estrecha («Filtros» + chips). Los combobox
// son los de la barra; el drawer está cerrado y no monta los suyos.
describe("FilterBar · filtros", () => {
  it("sin valor, cada filtro se nombra con su campo y su estado", () => {
    render(bar());
    expect(
      screen.getByRole("combobox", { name: "Cuenta: Todas las cuentas" })
    ).toHaveTextContent("Todas las cuentas");
    expect(
      screen.getByRole("combobox", { name: "Categoría: Todas las categorías" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Tipo: Todos los tipos" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("combobox")).toHaveLength(3);
  });

  it("con valor muestra lo elegido, resaltado", () => {
    render(bar({ cuenta: "a1", tipo: "EXPENSE" }));
    const account = screen.getByRole("combobox", {
      name: "Cuenta: Caja principal",
    });
    expect(account).toHaveTextContent("Caja principal");
    expect(account.className).toContain("bg-chip");

    expect(
      screen.getByRole("combobox", { name: "Tipo: Gasto" })
    ).toHaveTextContent("Gasto");
    // El que no filtra sigue neutro.
    expect(
      screen.getByRole("combobox", { name: "Categoría: Todas las categorías" })
        .className
    ).not.toContain("bg-chip");
  });

  it("una cuenta archivada seleccionada conserva su rótulo", () => {
    render(bar({ cuenta: "a2" }));
    expect(
      screen.getByRole("combobox", { name: "Cuenta: Banco viejo (archivada)" })
    ).toHaveTextContent("Banco viejo (archivada)");
    // También en el chip de la variante estrecha.
    expect(
      screen.getByRole("button", {
        name: "Quitar filtro Banco viejo (archivada)",
      })
    ).toBeInTheDocument();
  });

  it("los filtros de la barra miden lo que el período: 44 px en táctil, 36 con ratón", () => {
    render(bar());
    for (const trigger of screen.getAllByRole("combobox")) {
      const classes = trigger.className.split(/\s+/);
      expect(classes).toEqual(
        expect.arrayContaining(["min-h-11", "dense:min-h-9"])
      );
      expect(classes).not.toContain("dense:min-h-8");
    }
  });

  it("en estrecho, «Filtros» cuenta lo activo y cada chip quita su filtro", () => {
    render(bar({ cuenta: "a1", categoria: "c1" }));
    expect(screen.getByRole("button", { name: /^Filtros/ })).toHaveTextContent(
      "2"
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Quitar filtro Alimentación" })
    );
    const query = lastQuery();
    expect(query.get("categoria")).toBeNull();
    expect(query.get("cuenta")).toBe("a1");
    expect(query.get("mes")).toBe("2026-11");
  });

  // e2e/registrar-gasto.spec.ts cuenta los enlaces de toda la página cuyo
  // nombre casa con una categoría: aquí no puede haber ninguno (el CSV vive
  // en la cabecera de la pantalla).
  it("no pinta ningún enlace: los filtros son botones y comboboxes", () => {
    const { container } = render(bar({ cuenta: "a1", categoria: "c1" }));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.querySelector("a")).toBeNull();
  });
});
