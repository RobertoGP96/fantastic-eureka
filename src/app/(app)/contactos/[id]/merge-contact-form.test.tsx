// Fusionar un contacto en otro (drawer «Fusionar contacto»). Se pinta fuera
// del drawer: `useFormDrawer` da entonces un contexto neutro.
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
  mergeContacts: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/app/actions/contact-actions", () => ({
  mergeContacts: mocks.mergeContacts,
}));

import { MergeContactForm } from "./merge-contact-form";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

const SOURCE = { id: "origen", name: "ana" };
const CANDIDATES = [
  { id: "berta", name: "Berta" },
  { id: "carlos", name: "Carlos" },
  { id: "destino", name: "Ana" },
];

const radios = () =>
  screen.getAllByRole("radio").map((radio) => radio.textContent);

describe("MergeContactForm", () => {
  it("sin otros contactos lo explica y no ofrece nada que enviar", () => {
    render(<MergeContactForm source={SOURCE} candidates={[]} />);

    expect(
      screen.getByText("No hay otro contacto con el que fusionar a «ana».")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("pone arriba y marca a quien se llama igual (el duplicado)", () => {
    render(<MergeContactForm source={SOURCE} candidates={CANDIDATES} />);

    // (el texto de cada radio empieza por las iniciales del avatar)
    expect(radios()).toEqual(["ANAnaMismo nombre", "BEBerta", "CACarlos"]);
  });

  it("hasta elegir destino no se puede enviar; al elegir, el botón dice con quién", () => {
    render(<MergeContactForm source={SOURCE} candidates={CANDIDATES} />);

    expect(
      screen.getByRole("button", { name: "Elige un contacto" })
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("radio", { name: /Berta/ }));

    expect(screen.getByRole("radio", { name: /Berta/ })).toBeChecked();
    expect(
      screen.getByRole("button", { name: "Fusionar con Berta" })
    ).toBeEnabled();
  });

  it("es un grupo de radios: una parada de tabulador y flechas para moverse", () => {
    render(<MergeContactForm source={SOURCE} candidates={CANDIDATES} />);
    const [first, second, third] = screen.getAllByRole("radio");

    // Sin elección, se entra por la primera.
    expect(first).toHaveAttribute("tabindex", "0");
    expect(second).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toBeChecked();
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute("tabindex", "0");
    expect(first).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(second, { key: "End" });
    expect(third).toBeChecked();
    // De la última, hacia abajo, vuelve a la primera.
    fireEvent.keyDown(third, { key: "ArrowDown" });
    expect(first).toBeChecked();
    expect(first).toHaveFocus();
  });

  it("fusiona origen → destino, va a la ficha que sobrevive y sigue bloqueado", async () => {
    mocks.mergeContacts.mockResolvedValue({
      success: true,
      data: { id: "destino", movedDebts: 1, movedPlans: 0 },
    });
    render(<MergeContactForm source={SOURCE} candidates={CANDIDATES} />);

    fireEvent.click(screen.getByRole("radio", { name: /Ana/ }));
    fireEvent.click(screen.getByRole("button", { name: "Fusionar con Ana" }));

    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/contactos/destino")
    );
    expect(mocks.mergeContacts).toHaveBeenCalledExactlyOnceWith({
      sourceId: "origen",
      targetId: "destino",
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Contactos fusionados");
    expect(screen.getByRole("button", { name: "Fusionando…" })).toBeDisabled();
  });

  it("si el servidor lo rechaza, lo anuncia y deja reintentar", async () => {
    mocks.mergeContacts.mockResolvedValue({
      success: false,
      error: "El contacto cambió mientras se fusionaba; inténtalo de nuevo",
    });
    render(<MergeContactForm source={SOURCE} candidates={CANDIDATES} />);

    fireEvent.click(screen.getByRole("radio", { name: /Carlos/ }));
    fireEvent.click(screen.getByRole("button", { name: "Fusionar con Carlos" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El contacto cambió mientras se fusionaba"
    );
    expect(
      screen.getByRole("button", { name: "Fusionar con Carlos" })
    ).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
