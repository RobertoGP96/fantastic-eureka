// Lista de contactos: una fila-enlace por contacto, con sus saldos, y el
// buscador en el cliente.
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { ContactsBrowser, type ContactRow } from "./contacts-browser";

afterEach(cleanup);

const row = (over: Partial<ContactRow> & Pick<ContactRow, "id" | "name">): ContactRow => ({
  phone: null,
  receivable: [],
  payable: [],
  openDebts: 0,
  activePlans: 0,
  due: null,
  ...over,
});

const CONTACTS: ContactRow[] = [
  row({
    id: "ana",
    name: "Ana Pérez",
    phone: "+53 5 555-12 34",
    receivable: ["1 500 CUP", "20 USD"],
    openDebts: 2,
    activePlans: 1,
    due: { label: "En 3 días", tone: "warn" },
  }),
  row({ id: "berta", name: "Berta Núñez", payable: ["300 CUP"], openDebts: 1 }),
  row({ id: "carlos", name: "Carlos" }),
];

const search = (text: string) =>
  fireEvent.change(screen.getByLabelText("Buscar contacto"), {
    target: { value: text },
  });

const names = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

describe("ContactsBrowser", () => {
  it("cada contacto es UN enlace a su ficha con todo su texto dentro", () => {
    render(<ContactsBrowser contacts={CONTACTS} />);

    expect(screen.getAllByRole("link")).toHaveLength(3);
    const ana = screen.getByRole("link", { name: /Ana Pérez/ });
    expect(ana).toHaveAttribute("href", "/contactos/ana");
    expect(ana).toHaveTextContent("+53 5 555-12 34");
    expect(ana).toHaveTextContent("2 deudas abiertas");
    expect(ana).toHaveTextContent("Te debe 1 500 CUP");
    expect(ana).toHaveTextContent("Te debe 20 USD");
    expect(ana).toHaveTextContent("1 mensualidad");
    // La frase del vencimiento es UN nodo de texto, como en la fila de deuda.
    expect(within(ana).getByText("Próxima cuota · En 3 días")).toBeInTheDocument();
  });

  it("la dirección va en texto: «Te debe» / «Le debes», y sin nada abierto lo dice", () => {
    render(<ContactsBrowser contacts={CONTACTS} />);

    const berta = screen.getByRole("link", { name: /Berta Núñez/ });
    expect(berta).toHaveTextContent("Le debes 300 CUP");
    expect(berta).toHaveTextContent("1 deuda abierta");
    expect(berta).not.toHaveTextContent("Próxima cuota");
    expect(screen.getByRole("link", { name: /Carlos/ })).toHaveTextContent(
      "Sin deudas abiertas"
    );
  });

  it("busca por nombre sin acentos ni eñes y por las cifras del teléfono", () => {
    render(<ContactsBrowser contacts={CONTACTS} />);

    search("nunez");
    expect(names()).toEqual(["/contactos/berta"]);

    search("5551234");
    expect(names()).toEqual(["/contactos/ana"]);

    fireEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(names()).toHaveLength(3);
  });

  it("sin coincidencias lo anuncia", () => {
    render(<ContactsBrowser contacts={CONTACTS} />);

    search("zzz");

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ningún contacto coincide con «zzz»."
    );
  });

  it("pinta el filtro que le pasa la página junto al buscador", () => {
    render(
      <ContactsBrowser
        contacts={CONTACTS}
        toolbar={<nav aria-label="Filtrar contactos" />}
      />
    );

    expect(
      screen.getByRole("navigation", { name: "Filtrar contactos" })
    ).toBeInTheDocument();
  });
});
