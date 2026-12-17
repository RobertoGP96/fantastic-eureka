// Tests de las piezas compartidas por el arqueo y la calculadora: las filas
// de conteo y la tarjeta «Total contado» (contratos del E2E de arqueo).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  COUNT_LAYOUT,
  CountSummary,
  DenominationCounter,
} from "./denomination-counter";

// El setup del repo no limpia el DOM entre tests.
afterEach(cleanup);

const CUP = { code: "CUP", decimalPlaces: 0 };
const DENOMINATIONS = [
  { id: "b1000", valueMinor: 1000, kind: "BILL" },
  { id: "b500", valueMinor: 500, kind: "BILL", hint: "quedan 4" },
];

describe("DenominationCounter", () => {
  it("rotula cada control con el valor de la denominación", () => {
    render(
      <DenominationCounter
        denominations={DENOMINATIONS}
        quantities={{}}
        onQtyChange={() => {}}
        currency={CUP}
      />
    );
    // Los tests E2E localizan el campo por este aria-label EXACTO.
    expect(screen.getByLabelText("Cantidad de 1 000 CUP")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Quitar 1 000 CUP" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Añadir 500 CUP" })
    ).toBeInTheDocument();
    expect(screen.getByText("Billete · quedan 4")).toBeInTheDocument();
  });

  it("suma, resta sin bajar de cero y acepta la cantidad escrita", () => {
    const onQtyChange = vi.fn();
    render(
      <DenominationCounter
        denominations={DENOMINATIONS}
        quantities={{ b1000: 2 }}
        onQtyChange={onQtyChange}
        currency={CUP}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Añadir 1 000 CUP" }));
    expect(onQtyChange).toHaveBeenLastCalledWith("b1000", 3);
    fireEvent.click(screen.getByRole("button", { name: "Quitar 500 CUP" }));
    expect(onQtyChange).toHaveBeenLastCalledWith("b500", 0);
    fireEvent.change(screen.getByLabelText("Cantidad de 500 CUP"), {
      target: { value: "7" },
    });
    expect(onQtyChange).toHaveBeenLastCalledWith("b500", 7);
  });

  it("muestra el subtotal solo de lo que tiene cantidad", () => {
    render(
      <DenominationCounter
        denominations={DENOMINATIONS}
        quantities={{ b1000: 2 }}
        onQtyChange={() => {}}
        currency={CUP}
      />
    );
    expect(screen.getByText("2 000 CUP")).toBeInTheDocument();
    expect(screen.getByText("2 × 1 000 CUP")).toBeInTheDocument();
    expect(screen.queryByText(/× 500 CUP/)).toBeNull();
  });

  it("los botones −/+ no fijan tamaño: lo da el botón de icono", () => {
    render(
      <DenominationCounter
        denominations={DENOMINATIONS}
        quantities={{}}
        onQtyChange={() => {}}
        currency={CUP}
      />
    );
    const classes = screen
      .getByRole("button", { name: "Quitar 1 000 CUP" })
      .className.split(/\s+/);
    // 44 px en táctil y 36 px con ratón, una sola vez (sin override local).
    expect(classes.filter((c) => c === "size-11")).toHaveLength(1);
    expect(classes.filter((c) => c === "dense:size-9")).toHaveLength(1);
  });
});

describe("CountSummary", () => {
  it("pinta el total como UN nodo de texto y una sola vez", () => {
    render(
      <CountSummary total="1 750 CUP">
        <span>Teórico: 1 750 CUP</span>
      </CountSummary>
    );
    // El E2E de arqueo hace getByText("1 750 CUP", { exact: true }) y exige
    // un único elemento: el teórico solo puede ir dentro de su frase.
    const totals = screen.getAllByText("1 750 CUP");
    expect(totals).toHaveLength(1);
    expect(totals[0].childNodes).toHaveLength(1);
    expect(totals[0].firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(screen.getByText("Total contado")).toBeInTheDocument();
    expect(screen.getByText("Teórico: 1 750 CUP")).toBeInTheDocument();
  });

  it("en móvil va primero y pegado arriba; en escritorio, en su columna", () => {
    const { container } = render(<CountSummary total="0 CUP" />);
    const classes = (container.firstElementChild?.className ?? "").split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "sticky",
        "top-0",
        "order-first",
        "@4xl/main:static",
        "@4xl/main:order-none",
      ])
    );
  });
});

describe("COUNT_LAYOUT", () => {
  it("es flex en móvil (un hijo sticky no sale de la celda de una rejilla)", () => {
    const root = COUNT_LAYOUT.root.split(/\s+/);
    expect(root).toContain("flex");
    expect(root).not.toContain("grid");
    expect(root).toContain("@4xl/main:grid");
    // La columna se disuelve en móvil para que el resumen pueda subir.
    expect(COUNT_LAYOUT.aside.split(/\s+/)).toContain("contents");
  });
});
