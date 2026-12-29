import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  Ticket,
  TicketBody,
  TicketCut,
  TicketNote,
  TicketRow,
  TicketStub,
} from "./ticket";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

describe("Ticket", () => {
  it("el talón cumple el contrato de StatCard: rótulo y cifra bajo la misma raíz", () => {
    render(<TicketStub label="Pendiente" value="4 750" unit="CUP" hint="Abonado" />);
    const label = screen.getByText("Pendiente");
    // Espacio real entre cifra y unidad.
    expect(label.parentElement!.textContent).toContain("4 750 CUP");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("la fila es rótulo + valor, y los puntos no se leen", () => {
    render(<TicketRow label="Fecha">14 dic 2026</TicketRow>);
    const row = screen.getByText("Fecha").parentElement!;
    expect(row.textContent).toBe("Fecha14 dic 2026");
    expect(row.querySelectorAll("[aria-hidden]")).toHaveLength(1);
  });

  it("en un renglón parte el rótulo y nunca el importe", () => {
    render(
      <TicketRow as="li" variant="item" label="Bebidas">
        1 200 CUP
      </TicketRow>
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("Bebidas");
    expect(screen.getByText("1 200 CUP").className).toContain(
      "whitespace-nowrap"
    );
    expect(screen.getByText("Bebidas").className).toContain("break-words");
  });

  it("corte y borde son decorativos", () => {
    const { container } = render(
      <Ticket>
        <TicketCut />
        <TicketBody>
          <TicketNote>Compra de la semana</TicketNote>
        </TicketBody>
      </Ticket>
    );
    expect(container.querySelector(".ticket-edge")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(container.textContent).toBe("NotaCompra de la semana");
  });
});
