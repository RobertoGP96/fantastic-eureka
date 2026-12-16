import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CommitmentsNav } from "./commitments-nav";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

const TABS = [
  { name: "Deudas", href: "/deudas", value: "deudas" },
  { name: "Mensualidades", href: "/mensualidades", value: "mensualidades" },
  { name: "Contactos", href: "/contactos", value: "contactos" },
] as const;

describe("CommitmentsNav", () => {
  it("es una navegación «Compromisos» con las tres vistas del módulo", () => {
    render(<CommitmentsNav current="deudas" />);
    const nav = screen.getByRole("navigation", { name: "Compromisos" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(
      TABS.map((tab) => tab.name)
    );
    for (const tab of TABS) {
      expect(within(nav).getByRole("link", { name: tab.name })).toHaveAttribute(
        "href",
        tab.href
      );
    }
  });

  it.each(TABS)("marca solo «$name» como página actual", ({ name, value }) => {
    render(<CommitmentsNav current={value} />);
    for (const tab of TABS) {
      const link = screen.getByRole("link", { name: tab.name });
      if (tab.name === name) {
        expect(link).toHaveAttribute("aria-current", "page");
      } else {
        expect(link).not.toHaveAttribute("aria-current");
      }
    }
  });

  it("solo existe en móvil: en escritorio manda la barra lateral", () => {
    render(<CommitmentsNav current="mensualidades" />);
    expect(screen.getByRole("navigation").className).toContain("md:hidden");
  });
});
