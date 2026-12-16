import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ListCard, ListRow } from "./list";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

function classes(element: Element): string[] {
  return (element.getAttribute("class") ?? "").split(/\s+/);
}

describe("ListCard", () => {
  it("es una tarjeta a sangre con filas divididas y recorte", () => {
    render(
      <ListCard data-testid="lista">
        <ListRow>Fila</ListRow>
      </ListCard>
    );
    const card = screen.getByTestId("lista");
    expect(card).toHaveAttribute("data-slot", "card");
    expect(classes(card)).toEqual(
      expect.arrayContaining(["divide-y", "divide-line-2", "overflow-hidden"])
    );
    // Sin padding propio: lo ponen las filas.
    expect(classes(card)).not.toContain("p-4");
  });

  it("acepta asChild y className como <Card>", () => {
    render(
      <ListCard asChild className="mt-2">
        <section aria-label="Historial">
          <ListRow>Fila</ListRow>
        </section>
      </ListCard>
    );
    const section = screen.getByRole("region", { name: "Historial" });
    expect(section.tagName).toBe("SECTION");
    expect(classes(section)).toEqual(
      expect.arrayContaining(["divide-y", "overflow-hidden", "mt-2"])
    );
  });
});

describe("ListRow", () => {
  it("con href es UN enlace que contiene todo el texto de la fila", () => {
    render(
      <ListRow href="/deudas/d1">
        <span>Ana Pérez</span>
        <span>2 000 CUP</span>
      </ListRow>
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/deudas/d1");
    expect(links[0]).toHaveTextContent("Ana Pérez");
    expect(links[0]).toHaveTextContent("2 000 CUP");
  });

  it("pinta el foco hacia dentro para que la tarjeta no lo recorte", () => {
    render(<ListRow href="/deudas/d1">Fila</ListRow>);
    expect(classes(screen.getByRole("link"))).toEqual(
      expect.arrayContaining([
        "focus-visible:ring-2",
        "focus-visible:ring-inset",
        "focus-visible:ring-ring",
        "focus-visible:outline-none",
      ])
    );
  });

  it("sin href es un <div> con los mismos márgenes y sin realce", () => {
    render(<ListRow>Fila estática</ListRow>);
    expect(screen.queryByRole("link")).toBeNull();
    const row = screen.getByText("Fila estática");
    expect(row.tagName).toBe("DIV");
    expect(classes(row)).toEqual(
      expect.arrayContaining(["flex", "items-center", "gap-3", "px-4", "py-3"])
    );
    expect(row.getAttribute("class")).not.toContain("hover:");
  });

  it("deja que quien la usa cambie márgenes y alineación", () => {
    render(
      <ListRow href="/x" className="items-start py-2.5">
        Fila
      </ListRow>
    );
    const link = screen.getByRole("link");
    expect(classes(link)).toEqual(
      expect.arrayContaining(["items-start", "py-2.5", "px-4"])
    );
    expect(classes(link)).not.toContain("items-center");
    expect(classes(link)).not.toContain("py-3");
  });
});
