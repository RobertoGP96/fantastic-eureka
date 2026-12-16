// Lista de contactos con buscador (/contactos).
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { ContactList } from "./contact-list";
import type { ContactListRow } from "./contact-view";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

function row(overrides: Partial<ContactListRow> & { id: string }): ContactListRow {
  return {
    name: "Contacto",
    phone: null,
    tone: "neutral",
    summary: "Sin nada pendiente",
    receivable: [],
    payable: [],
    due: null,
    ...overrides,
  };
}

const ROWS: ContactListRow[] = [
  row({
    id: "luis",
    name: "Luis Gómez",
    tone: "ok",
    summary: "2 deudas abiertas · 1 mensualidad",
    receivable: ["2 000 CUP", "25.50 USD"],
    due: { label: "Vence hoy", tone: "warn" },
  }),
  row({
    id: "marta",
    name: "Marta Ruiz",
    tone: "ok",
    summary: "2 deudas abiertas",
    receivable: ["300 CUP"],
    payable: ["500 CUP"],
  }),
  row({ id: "ana", name: "Ana María Pérez", phone: "+53 5 555-12 34" }),
];

const search = () => screen.getByRole("searchbox", { name: "Buscar contacto" });

describe("ContactList", () => {
  it("cada contacto es UN enlace a su detalle con todo su texto dentro", () => {
    render(<ContactList rows={ROWS} searchable={false} />);

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/contactos/luis",
      "/contactos/marta",
      "/contactos/ana",
    ]);

    const luis = screen.getByRole("link", { name: /Luis Gómez/ });
    expect(luis).toHaveTextContent("2 deudas abiertas · 1 mensualidad");
    expect(luis).toHaveTextContent("2 000 CUP");
    expect(luis).toHaveTextContent("25.50 USD");
    expect(luis).toHaveTextContent("me debe");
    expect(luis).not.toHaveTextContent("le debo");
    // El vencimiento llega resuelto del servidor y es un único nodo de texto.
    expect(
      within(luis).getByText("Próxima cuota · Vence hoy")
    ).toBeInTheDocument();
  });

  it("con saldo en las dos direcciones enseña las dos, cada una con su pie", () => {
    render(<ContactList rows={ROWS} searchable={false} />);
    const marta = screen.getByRole("link", { name: /Marta Ruiz/ });
    expect(marta).toHaveTextContent("300 CUP");
    expect(marta).toHaveTextContent("me debe");
    expect(marta).toHaveTextContent("500 CUP");
    expect(marta).toHaveTextContent("le debo");
  });

  it("sin nada pendiente la fila no lleva montos ni vencimiento", () => {
    render(<ContactList rows={ROWS} searchable={false} />);
    const ana = screen.getByRole("link", { name: /Ana María Pérez/ });
    expect(ana).toHaveTextContent("Sin nada pendiente");
    expect(ana).toHaveTextContent("+53 5 555-12 34");
    expect(ana).not.toHaveTextContent("me debe");
    expect(ana).not.toHaveTextContent("Próxima cuota");
  });

  it("el buscador solo aparece cuando la página lo pide", () => {
    const { rerender } = render(<ContactList rows={ROWS} searchable={false} />);
    expect(screen.queryByRole("searchbox")).toBeNull();

    rerender(<ContactList rows={ROWS} searchable />);
    expect(search()).toBeInTheDocument();
  });

  it("filtra por nombre sin mayúsculas ni acentos", () => {
    render(<ContactList rows={ROWS} searchable />);

    fireEvent.change(search(), { target: { value: "maria" } });

    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    ).toEqual(["/contactos/ana"]);
  });

  it("filtra por teléfono aunque se teclee sin separadores", () => {
    render(<ContactList rows={ROWS} searchable />);

    fireEvent.change(search(), { target: { value: "5551234" } });

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveTextContent("Ana María Pérez");
  });

  it("sin coincidencias lo dice y, al borrar, vuelven todos", () => {
    render(<ContactList rows={ROWS} searchable />);

    fireEvent.change(search(), { target: { value: "  zzz " } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Sin resultados para «zzz»"
    );

    fireEvent.change(search(), { target: { value: "" } });
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("pinta el filtro de la página junto al buscador", () => {
    render(
      <ContactList
        rows={ROWS}
        searchable
        toolbar={<nav aria-label="Filtrar contactos" />}
      />
    );
    expect(
      screen.getByRole("navigation", { name: "Filtrar contactos" })
    ).toBeInTheDocument();
    expect(search()).toBeInTheDocument();
  });

  it("sin filas enseña el vacío de la página y esconde el buscador", () => {
    render(
      <ContactList
        rows={[]}
        searchable
        toolbar={<nav aria-label="Filtrar contactos" />}
        empty={<p>Nadie te debe ahora mismo</p>}
      />
    );
    expect(screen.getByText("Nadie te debe ahora mismo")).toBeInTheDocument();
    // El filtro sigue ahí: es la forma de volver a «Todos».
    expect(
      screen.getByRole("navigation", { name: "Filtrar contactos" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});
