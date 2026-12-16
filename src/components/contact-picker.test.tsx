// Selector de contacto de los formularios de deuda y mensualidad.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ContactPicker, FixedContact } from "./contact-picker";

afterEach(cleanup);

const CONTACTS = [
  { id: "c1", name: "José Peña" },
  { id: "c2", name: "Berta" },
];

function renderPicker(value: string, optional = false) {
  const onChange = vi.fn();
  render(
    <ContactPicker
      contacts={CONTACTS}
      value={value}
      onChange={onChange}
      optional={optional}
    />
  );
  return onChange;
}

describe("ContactPicker", () => {
  it("el campo se localiza por su placeholder (contrato de los E2E) y es único", () => {
    renderPicker("");

    expect(screen.getAllByPlaceholderText("Nombre del contacto")).toHaveLength(1);
    expect(screen.getByLabelText("Contacto")).toBeRequired();
  });

  it("en mensualidades es opcional", () => {
    renderPicker("", true);

    expect(screen.getByLabelText("Contacto (opcional)")).not.toBeRequired();
  });

  it("vacío sugiere los contactos y no anuncia nada", () => {
    const onChange = renderPicker("");

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Berta" }));
    expect(onChange).toHaveBeenCalledWith("Berta");
  });

  it("un nombre que ya existe (sin acentos ni mayúsculas) es ESE contacto", () => {
    renderPicker("jose  peña");

    expect(screen.getByText("Contacto existente")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Se usará un contacto existente"
    );
    // Ya elegido: no se sugiere nada más.
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("la «ñ» cuenta: «Jose Pena» es un contacto NUEVO, y se avisa", () => {
    renderPicker("Jose Pena");

    expect(
      screen.getByText("Se creará el contacto «Jose Pena»")
    ).toBeInTheDocument();
    // La región viva no lleva el nombre: no se re-anuncia en cada tecla.
    expect(screen.getByRole("status")).toHaveTextContent(
      "Se creará un contacto nuevo"
    );
    // Pero la búsqueda es laxa y sigue sugiriendo a «José Peña».
    expect(screen.getByRole("button", { name: "José Peña" })).toBeInTheDocument();
  });

  it("«Borrar contacto» vacía el campo", () => {
    const onChange = renderPicker("Berta");

    fireEvent.click(screen.getByRole("button", { name: "Borrar contacto" }));
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("FixedContact", () => {
  it("muestra el contacto ya decidido, sin campo para cambiarlo", () => {
    render(<FixedContact name="Ana" />);

    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();
  });
});
