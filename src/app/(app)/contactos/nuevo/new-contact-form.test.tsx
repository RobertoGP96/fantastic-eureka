// Alta de contacto (/contactos/nuevo).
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
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/contact-actions", () => ({
  createContact: mocks.createContact,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { NewContactForm } from "./new-contact-form";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const submit = () => screen.getByRole("button", { name: /Crea/ });

describe("NewContactForm", () => {
  it("tiene los tres campos con rótulo visible y sus límites", () => {
    render(<NewContactForm />);

    const name = screen.getByLabelText("Nombre");
    expect(name).toBeRequired();
    expect(name).toHaveAttribute("maxlength", "60");

    const phone = screen.getByLabelText("Teléfono (opcional)");
    expect(phone).toHaveAttribute("type", "tel");
    expect(phone).toHaveAttribute("maxlength", "30");
    expect(phone).not.toBeRequired();

    expect(screen.getByLabelText("Nota (opcional)")).toHaveAttribute(
      "maxlength",
      "200"
    );
  });

  it("no deja enviar sin nombre", () => {
    render(<NewContactForm />);
    expect(submit()).toBeDisabled();
    fill("Nombre", "   ");
    expect(submit()).toBeDisabled();
    fill("Nombre", "Marta Ruiz");
    expect(submit()).toBeEnabled();
  });

  it("crea el contacto y va a su detalle, sin soltar el botón mientras navega", async () => {
    mocks.createContact.mockResolvedValue({ success: true, data: { id: "c9" } });
    render(<NewContactForm />);

    fill("Nombre", "Marta Ruiz");
    fill("Teléfono (opcional)", "+53 5 555 0101");
    fireEvent.click(submit());

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/contactos/c9"));
    expect(mocks.createContact).toHaveBeenCalledWith({
      name: "Marta Ruiz",
      phone: "+53 5 555 0101",
      note: "",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Contacto creado");
    // Un segundo toque duplicaría el contacto.
    expect(submit()).toBeDisabled();
    fireEvent.click(submit());
    expect(mocks.createContact).toHaveBeenCalledTimes(1);
  });

  it("si el servicio lo rechaza enseña el motivo y deja reintentar", async () => {
    mocks.createContact.mockResolvedValue({
      success: false,
      error: "Ya existe un contacto con ese nombre",
    });
    render(<NewContactForm />);

    fill("Nombre", "Marta Ruiz");
    fireEvent.click(submit());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ya existe un contacto con ese nombre"
    );
    expect(submit()).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("un fallo de red no lo deja colgado en «Creando…»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createContact.mockRejectedValue(new Error("Failed to fetch"));
    render(<NewContactForm />);

    fill("Nombre", "Marta Ruiz");
    fireEvent.click(submit());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONNECTION_ERROR
    );
    expect(submit()).toBeEnabled();
  });
});
