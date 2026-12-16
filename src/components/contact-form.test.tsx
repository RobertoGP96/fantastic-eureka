// Alta y edición de contactos. El formulario vive en un drawer, pero fuera
// de uno `useFormDrawer` da un contexto neutro (closeAndGo = router.push),
// así que aquí se pinta suelto.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  showToast: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/contact-actions", () => ({
  createContact: mocks.createContact,
  updateContact: mocks.updateContact,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { ContactForm } from "./contact-form";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("ContactForm · alta", () => {
  it("no deja enviar sin nombre", () => {
    render(<ContactForm />);

    const submit = screen.getByRole("button", { name: "Crear contacto" });
    expect(submit).toBeDisabled();
    fill("Nombre", "   ");
    expect(submit).toBeDisabled();
    fill("Nombre", "Ana");
    expect(submit).toBeEnabled();
  });

  it("crea el contacto, va a su ficha y el botón sigue bloqueado (anti doble envío)", async () => {
    mocks.createContact.mockResolvedValue({
      success: true,
      data: { id: "c1", name: "Ana" },
    });
    render(<ContactForm />);

    fill("Nombre", "Ana");
    fill("Teléfono (opcional)", "+53 5 555 0101");
    fill("Nota (opcional)", "vecina");
    fireEvent.click(screen.getByRole("button", { name: "Crear contacto" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/contactos/c1"));
    expect(mocks.createContact).toHaveBeenCalledExactlyOnceWith({
      name: "Ana",
      phone: "+53 5 555 0101",
      note: "vecina",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Contacto creado");
    // Mientras navega no se puede volver a enviar.
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
  });

  it("un rechazo del servidor se anuncia y deja reintentar", async () => {
    mocks.createContact.mockResolvedValue({
      success: false,
      error: "Ya existe un contacto con ese nombre",
    });
    render(<ContactForm />);

    fill("Nombre", "Ana");
    fireEvent.click(screen.getByRole("button", { name: "Crear contacto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ya existe un contacto con ese nombre"
    );
    expect(screen.getByRole("button", { name: "Crear contacto" })).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja atascado en «Guardando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createContact.mockRejectedValue(new Error("Failed to fetch"));
    render(<ContactForm />);

    fill("Nombre", "Ana");
    fireEvent.click(screen.getByRole("button", { name: "Crear contacto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(screen.getByRole("button", { name: "Crear contacto" })).toBeEnabled();
  });
});

describe("ContactForm · edición", () => {
  const contact = { id: "c1", name: "Ana", phone: "111", note: null };

  it("parte de los datos guardados y manda el teléfono vacío como \"\" (borrarlo)", async () => {
    mocks.updateContact.mockResolvedValue({ success: true, data: { id: "c1" } });
    render(<ContactForm contact={contact} />);

    expect(screen.getByLabelText("Nombre")).toHaveValue("Ana");
    expect(screen.getByLabelText("Teléfono (opcional)")).toHaveValue("111");
    fill("Nombre", "Ana María");
    fill("Teléfono (opcional)", "");
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Contacto guardado")
    );
    expect(mocks.updateContact).toHaveBeenCalledExactlyOnceWith({
      id: "c1",
      name: "Ana María",
      phone: "",
      note: "",
    });
    // Editar no navega: el drawer se cierra y la ficha llega revalidada.
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.createContact).not.toHaveBeenCalled();
  });
});
