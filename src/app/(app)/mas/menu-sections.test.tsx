// Tests del índice «Más»: los grupos y que cada destino sea una fila-enlace.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MENU_SECTIONS, MenuSections } from "./menu-sections";

// El setup del repo no limpia el DOM entre tests.
afterEach(cleanup);

const allItems = MENU_SECTIONS.flatMap((section) => section.items);

describe("MENU_SECTIONS", () => {
  it("agrupa como la barra lateral, con Contactos tras Mensualidades", () => {
    expect(MENU_SECTIONS.map((section) => section.title)).toEqual([
      "Compromisos",
      "Efectivo",
      "Registros",
      "Ajustes",
    ]);
    expect(MENU_SECTIONS[0].items.map((item) => item.href)).toEqual([
      "/mensualidades",
      "/facturas",
      "/comprobantes",
      "/contactos",
    ]);
  });

  it("no repite destinos ni lista los que ya tienen pestaña o botón «+»", () => {
    const hrefs = allItems.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const tab of ["/", "/cuentas", "/deudas", "/registrar", "/mas"]) {
      expect(hrefs).not.toContain(tab);
    }
  });

  it("las descripciones caben en una línea a 375 px", () => {
    for (const item of allItems) {
      expect(item.description.length).toBeLessThanOrEqual(36);
      // Frase en minúscula normal, sin punto final.
      expect(item.description).toMatch(/^[A-ZÁÉÍÓÚÑ]/);
      expect(item.description.endsWith(".")).toBe(false);
    }
  });
});

describe("MenuSections", () => {
  it("cada grupo es un <section> con su <h2> y UNA tarjeta de filas", () => {
    render(<MenuSections />);
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual(
      MENU_SECTIONS.map((section) => section.title)
    );
    headings.forEach((heading, i) => {
      const section = heading.closest("section")!;
      expect(section.querySelectorAll('[data-slot="card"]')).toHaveLength(1);
      expect(section.querySelectorAll("a")).toHaveLength(
        MENU_SECTIONS[i].items.length
      );
    });
  });

  it("cada destino es UN enlace con su título y su descripción dentro", () => {
    render(<MenuSections />);
    expect(screen.getAllByRole("link")).toHaveLength(allItems.length);
    for (const item of allItems) {
      const link = screen.getByRole("link", { name: new RegExp(item.title) });
      expect(link).toHaveAttribute("href", item.href);
      expect(link).toHaveTextContent(item.description);
    }
  });
});
