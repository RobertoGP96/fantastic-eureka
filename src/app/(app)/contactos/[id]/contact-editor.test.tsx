// Tarjeta «Datos del contacto» del detalle: lectura, accesos rápidos y
// edición en el sitio.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  showToast: vi.fn(),
  updateContact: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/contact-actions", () => ({
  updateContact: mocks.updateContact,
}));

import { ContactEditor } from "./contact-editor";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(cleanup);

const LUIS = {
  id: "c1",
  name: "Luis Gómez",
  phone: "+53 5 555-12 34",
  note: "Vecino del tercero",
};

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("ContactEditor", () => {
  it("enseña teléfono y nota bajo el encabezado de la tarjeta", () => {
    render(<ContactEditor contact={LUIS} />);
    expect(
      screen.getByRole("heading", { name: "Datos del contacto" })
    ).toBeInTheDocument();
    expect(screen.getByText("+53 5 555-12 34")).toBeInTheDocument();
    expect(screen.getByText("Vecino del tercero")).toBeInTheDocument();
  });

  it("con teléfono ofrece llamar y WhatsApp como enlaces reales", () => {
    render(<ContactEditor contact={LUIS} />);

    const call = screen.getByRole("link", { name: "Llamar" });
    expect(call).toHaveAttribute("href", "tel:+5355551234");
    expect(call).toHaveAttribute("rel", "noopener noreferrer");
    // Llamar se queda en la pestaña: es el teléfono el que toma el relevo.
    expect(call).not.toHaveAttribute("target");

    const whatsapp = screen.getByRole("link", { name: "WhatsApp" });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/5355551234");
    expect(whatsapp).toHaveAttribute("target", "_blank");
    expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("sin teléfono ni nota lo dice y no pinta accesos rápidos", () => {
    render(<ContactEditor contact={{ ...LUIS, phone: null, note: null }} />);
    expect(screen.getByText(/Sin teléfono ni nota/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("al renombrar manda SIEMPRE los tres datos (la action los reemplaza)", async () => {
    mocks.updateContact.mockResolvedValue({ success: true, data: { id: "c1" } });
    render(<ContactEditor contact={LUIS} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fill("Nombre", "Luis Gómez Pérez");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    // Si faltaran teléfono o nota, el servicio los borraría.
    expect(mocks.updateContact).toHaveBeenCalledWith({
      id: "c1",
      name: "Luis Gómez Pérez",
      phone: "+53 5 555-12 34",
      note: "Vecino del tercero",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Contacto actualizado");
    // Vuelve a la vista de lectura.
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre")).toBeNull();
  });

  it("vaciar el teléfono lo manda vacío, que es como se borra", async () => {
    mocks.updateContact.mockResolvedValue({ success: true, data: { id: "c1" } });
    render(<ContactEditor contact={LUIS} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fill("Teléfono (opcional)", "");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(mocks.updateContact).toHaveBeenCalled());
    expect(mocks.updateContact).toHaveBeenCalledWith({
      id: "c1",
      name: "Luis Gómez",
      phone: "",
      note: "Vecino del tercero",
    });
  });

  it("si el servicio lo rechaza enseña el motivo y sigue en edición", async () => {
    mocks.updateContact.mockResolvedValue({
      success: false,
      error: "Ya existe un contacto con ese nombre",
    });
    render(<ContactEditor contact={LUIS} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fill("Nombre", "Marta Ruiz");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ya existe un contacto con ese nombre"
    );
    expect(screen.getByLabelText("Nombre")).toHaveValue("Marta Ruiz");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("cancelar descarta lo tecleado: al reabrir parte de lo guardado", () => {
    render(<ContactEditor contact={LUIS} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fill("Nombre", "Otro nombre");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(mocks.updateContact).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByLabelText("Nombre")).toHaveValue("Luis Gómez");
  });

  it("al salir de la edición el foco vuelve a «Editar»", async () => {
    render(<ContactEditor contact={LUIS} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Editar" })).toHaveFocus();

    mocks.updateContact.mockResolvedValue({ success: true, data: { id: "c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Editar" })).toHaveFocus()
    );
  });

  it("no deja guardar un contacto sin nombre", () => {
    render(<ContactEditor contact={LUIS} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fill("Nombre", "  ");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });
});
