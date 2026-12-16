// Campo «Contacto» de los formularios de deuda y de mensualidad.
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import {
  ContactField,
  NEW_CONTACT,
  NO_CONTACT,
  contactPayload,
  isContactReady,
} from "./contact-field";

beforeAll(() => {
  // Radix Select coloca su lista con Popper y enfoca la opción activa: jsdom
  // no trae ni ResizeObserver ni scrollIntoView ni captura de puntero.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = vi.fn();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

const CONTACTS = [
  { id: "c1", name: "Ana Pérez" },
  { id: "c2", name: "Luis Gómez" },
];

/** El campo con el estado que le pone cada formulario. */
function Harness({
  initial,
  allowNone = false,
  label,
}: {
  initial: string;
  allowNone?: boolean;
  label?: string;
}) {
  const [value, setValue] = useState(initial);
  const [name, setName] = useState("");
  return (
    <ContactField
      contacts={CONTACTS}
      value={value}
      onValueChange={setValue}
      newName={name}
      onNewNameChange={setName}
      allowNone={allowNone}
      label={label}
    />
  );
}

/** Abre el selector con el teclado y devuelve el texto de sus opciones. */
function openOptions(): string[] {
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  return within(screen.getByRole("listbox"))
    .getAllByRole("option")
    .map((option) => option.textContent ?? "");
}

describe("ContactField", () => {
  it("en «+ Nuevo contacto» muestra el campo del nombre con su placeholder", () => {
    render(<Harness initial={NEW_CONTACT} />);

    expect(screen.getByRole("combobox")).toHaveTextContent("+ Nuevo contacto");
    // Contrato E2E de /deudas/nueva: se rellena por este placeholder.
    const name = screen.getByPlaceholderText("Nombre del contacto");
    expect(name).toBeRequired();
    expect(name).toHaveAttribute("maxlength", "60");

    fireEvent.change(name, { target: { value: "Marta" } });
    expect(name).toHaveValue("Marta");
  });

  it("el selector vive dentro del <label> de su rótulo, y es el único", () => {
    render(<Harness initial={NEW_CONTACT} />);
    // Así lo abre el helper selectOption de los tests E2E.
    const label = screen.getByText("Contacto", { exact: true }).closest("label");
    expect(label).not.toBeNull();
    expect(within(label!).getAllByRole("combobox")).toHaveLength(1);
    // El campo del nombre va fuera: dentro contaría como segundo control.
    expect(
      within(label!).queryByPlaceholderText("Nombre del contacto")
    ).toBeNull();
  });

  it("sin allowNone no ofrece «Sin contacto»", () => {
    render(<Harness initial={NEW_CONTACT} />);
    expect(openOptions()).toEqual([
      "+ Nuevo contacto",
      "Ana Pérez",
      "Luis Gómez",
    ]);
  });

  it("allowNone: «Sin contacto» encabeza la lista y no pide nombre", () => {
    render(<Harness initial={NO_CONTACT} allowNone label="Contacto (opcional)" />);

    expect(screen.getByText("Contacto (opcional)")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveTextContent("Sin contacto");
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();

    expect(openOptions()).toEqual([
      "Sin contacto",
      "+ Nuevo contacto",
      "Ana Pérez",
      "Luis Gómez",
    ]);
  });

  it("con un contacto preseleccionado muestra su nombre y no pide otro", () => {
    render(<Harness initial="c2" />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Luis Gómez");
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();
  });

  it("elegir «+ Nuevo contacto» hace aparecer el campo del nombre", () => {
    render(<Harness initial={NO_CONTACT} allowNone />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    const option = screen.getByRole("option", { name: "+ Nuevo contacto" });
    // Radix elige la opción al soltar el puntero sobre ella o con Enter.
    fireEvent.keyDown(option, { key: "Enter" });

    expect(
      screen.getByPlaceholderText("Nombre del contacto")
    ).toBeInTheDocument();
  });

  it("avisa cuando el nombre tecleado ya es el de un contacto", () => {
    render(<Harness initial={NEW_CONTACT} />);
    const name = screen.getByPlaceholderText("Nombre del contacto");

    fireEvent.change(name, { target: { value: "Marta" } });
    expect(screen.queryByText(/Ya tienes a/)).toBeNull();

    // Mismo nombre salvo mayúsculas, acentos y espacios de más.
    fireEvent.change(name, { target: { value: "  ana  perez " } });
    const hint = screen.getByText(/Ya tienes a «Ana Pérez»/);
    expect(name).toHaveAttribute("aria-describedby", hint.id);
  });
});

describe("contactPayload", () => {
  it("contacto nuevo: manda el nombre sin espacios sobrantes y ningún id", () => {
    expect(contactPayload(NEW_CONTACT, "  Marta Ruiz ")).toEqual({
      contactName: "Marta Ruiz",
    });
  });

  it("contacto existente: manda solo su id, aunque quede un nombre tecleado", () => {
    expect(contactPayload("c1", "Marta")).toEqual({ contactId: "c1" });
  });

  it("sin contacto: no manda nada", () => {
    expect(contactPayload(NO_CONTACT, "Marta")).toEqual({});
  });
});

describe("isContactReady", () => {
  it("un contacto nuevo sin nombre bloquea el envío", () => {
    expect(isContactReady(NEW_CONTACT, "")).toBe(false);
    expect(isContactReady(NEW_CONTACT, "   ")).toBe(false);
    expect(isContactReady(NEW_CONTACT, "Marta")).toBe(true);
  });

  it("un contacto elegido o ninguno están listos sin nombre", () => {
    expect(isContactReady("c1", "")).toBe(true);
    expect(isContactReady(NO_CONTACT, "")).toBe(true);
  });
});
