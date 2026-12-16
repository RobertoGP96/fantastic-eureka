// «Fusionar con otro contacto» del detalle de un contacto.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  showToast: vi.fn(),
  mergeContacts: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/contact-actions", () => ({
  mergeContacts: mocks.mergeContacts,
}));

import { ContactMerge } from "./contact-merge";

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

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(cleanup);

const OTHERS = [
  { id: "c2", name: "Marta Ruiz" },
  { id: "c3", name: "Casero" },
];

const open = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Fusionar con otro contacto" })
  );

/** Elige un destino en el selector (teclado: jsdom no tiene puntero real). */
function choose(name: string) {
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  fireEvent.keyDown(screen.getByRole("option", { name }), { key: "Enter" });
}

describe("ContactMerge", () => {
  it("plegado es solo un botón: no fusiona nada por abrirlo", () => {
    render(<ContactMerge contactId="c1" others={OTHERS} />);
    expect(screen.queryByRole("combobox")).toBeNull();

    open();

    expect(screen.getByRole("combobox")).toHaveTextContent("Elige un contacto");
    expect(screen.getByText(/pasarán al contacto que elijas/)).toBeInTheDocument();
    // Sin destino no hay nada que confirmar.
    expect(screen.getByRole("button", { name: "Fusionar" })).toBeDisabled();
    expect(mocks.mergeContacts).not.toHaveBeenCalled();
  });

  it("antes de confirmar explica qué se mueve, a quién y que este desaparece", () => {
    render(<ContactMerge contactId="c1" others={OTHERS} />);
    open();
    choose("Marta Ruiz");

    expect(
      screen.getByText(
        /Las deudas y mensualidades de este contacto pasarán a «Marta Ruiz» y este contacto desaparecerá/
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fusionar" })).toBeEnabled();
  });

  it("fusiona este contacto DENTRO del elegido y navega al destino", async () => {
    mocks.mergeContacts.mockResolvedValue({ success: true, data: { id: "c2" } });
    render(<ContactMerge contactId="c1" others={OTHERS} />);
    open();
    choose("Marta Ruiz");
    fireEvent.click(screen.getByRole("button", { name: "Fusionar" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/contactos/c2"));
    expect(mocks.mergeContacts).toHaveBeenCalledWith({
      sourceId: "c1",
      targetId: "c2",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Contactos fusionados");
    // Este contacto ya no existe: mientras navega no se puede repetir.
    expect(screen.getByRole("button", { name: /Fusionando/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });

  it("si el servicio lo rechaza enseña el motivo y deja reintentar", async () => {
    mocks.mergeContacts.mockResolvedValue({
      success: false,
      error: "Contacto no encontrado",
    });
    render(<ContactMerge contactId="c1" others={OTHERS} />);
    open();
    choose("Casero");
    fireEvent.click(screen.getByRole("button", { name: "Fusionar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Contacto no encontrado"
    );
    expect(screen.getByRole("button", { name: "Fusionar" })).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("el foco no se pierde: pasa al selector al abrir y vuelve al botón al cancelar", () => {
    render(<ContactMerge contactId="c1" others={OTHERS} />);
    open();
    expect(screen.getByRole("combobox")).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.getByRole("button", { name: "Fusionar con otro contacto" })
    ).toHaveFocus();
  });

  it("cancelar lo pliega y olvida el destino elegido", () => {
    render(<ContactMerge contactId="c1" others={OTHERS} />);
    open();
    choose("Casero");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("combobox")).toBeNull();

    open();
    expect(screen.getByRole("combobox")).toHaveTextContent("Elige un contacto");
  });
});
