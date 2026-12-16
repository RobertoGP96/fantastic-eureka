import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TotalsStatCard } from "./totals-stat-card";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

const CUP = { code: "CUP", decimalPlaces: 0 };
const USD = { code: "USD", decimalPlaces: 2 };

describe("TotalsStatCard", () => {
  it("sin totales no pinta nada", () => {
    const { container } = render(<TotalsStatCard label="Me deben" totals={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("con una moneda es un KPI normal: etiqueta y cifra con su unidad", () => {
    render(
      <TotalsStatCard
        label="Me deben"
        totals={[{ amountMinor: 2000, currency: CUP }]}
      />
    );
    // Contrato de StatCard: etiqueta y valor son hijos directos de la raíz.
    const root = screen.getByText("Me deben").parentElement!;
    expect(root).toHaveTextContent("2 000 CUP");
  });

  it("no suma monedas: la primera es la cifra y las demás van debajo", () => {
    render(
      <TotalsStatCard
        label="Debo"
        totals={[
          { amountMinor: 2000, currency: CUP },
          { amountMinor: 1550, currency: USD },
        ]}
        className="col-span-2"
      />
    );
    const root = screen.getByText("Debo").parentElement!;
    expect(root.className).toContain("col-span-2");
    expect(root).toHaveTextContent("2 000 CUP");
    // Cada moneda extra es su propia línea, con el monto entero en un nodo.
    expect(screen.getByText("15.50 USD")).toBeInTheDocument();
  });
});
