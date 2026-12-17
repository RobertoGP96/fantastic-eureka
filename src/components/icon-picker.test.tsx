import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_ICONS } from "@/lib/account-icons";
import { IconPicker, accountIconLabel } from "./icon-picker";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

describe("accountIconLabel", () => {
  it("todos los iconos del catálogo tienen nombre en español", () => {
    for (const { name } of ACCOUNT_ICONS) {
      // Sin entrada, la función devuelve el kebab interno en inglés.
      expect(accountIconLabel(name), name).not.toBe(name);
    }
  });

  it("los nombres no se repiten", () => {
    const labels = ACCOUNT_ICONS.map(({ name }) => accountIconLabel(name));
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("un icono sin traducir cae a su nombre interno", () => {
    expect(accountIconLabel("rocket")).toBe("rocket");
  });
});

describe("IconPicker", () => {
  it("un botón por icono, con el prefijo «Icono …» en su nombre accesible", () => {
    render(<IconPicker value={null} onChange={() => {}} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(ACCOUNT_ICONS.length);
    for (const button of buttons) {
      expect(button.getAttribute("aria-label")).toMatch(/^Icono \S/);
      expect(button).toHaveAttribute("type", "button");
    }
    expect(
      screen.getByRole("button", { name: "Icono alcancía" })
    ).toBeInTheDocument();
  });

  // e2e/helpers.ts localiza el campo del alta de cuenta con
  // getByLabel("Nombre"), que casa por subcadena sin distinguir mayúsculas.
  it("ningún icono contiene «nombre» en su etiqueta", () => {
    render(<IconPicker value={null} onChange={() => {}} />);
    for (const button of screen.getAllByRole("button")) {
      expect(button.getAttribute("aria-label")).not.toMatch(/nombre/i);
    }
  });

  it("marca el seleccionado y al pulsarlo otra vez lo quita (automático)", () => {
    const onChange = vi.fn();
    render(<IconPicker value="wallet" onChange={onChange} />);

    const selected = screen.getByRole("button", { name: "Icono cartera" });
    expect(selected).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(selected);
    expect(onChange).toHaveBeenLastCalledWith(null);

    const other = screen.getByRole("button", { name: "Icono banco" });
    expect(other).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(other);
    expect(onChange).toHaveBeenLastCalledWith("landmark");
  });
});
