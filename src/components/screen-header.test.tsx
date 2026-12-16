import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScreenHeader, ScreenHeaderSkeleton } from "./screen-header";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

describe("ScreenHeader", () => {
  it("el título es el único <h1> y no incluye el subtítulo", () => {
    render(<ScreenHeader title="Deudas" subtitle="3 abiertas" />);
    const headings = screen.getAllByRole("heading");
    expect(headings).toHaveLength(1);
    expect(headings[0].tagName).toBe("H1");
    expect(headings[0]).toHaveTextContent(/^Deudas$/);
    expect(screen.getByText("3 abiertas").tagName).toBe("P");
  });

  it("la flecha «Volver» solo existe con backHref y solo se pinta en móvil", () => {
    const { rerender } = render(<ScreenHeader title="Deudas" />);
    expect(screen.queryByRole("link", { name: "Volver" })).toBeNull();

    rerender(<ScreenHeader title="Deudas" backHref="/mas" />);
    const back = screen.getByRole("link", { name: "Volver" });
    expect(back).toHaveAttribute("href", "/mas");
    const classes = (back.getAttribute("class") ?? "").split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining(["md:hidden", "size-11", "focus-visible:ring-ring"])
    );
  });

  it("pinta leading, acciones e hijos en sus huecos", () => {
    render(
      <ScreenHeader
        title="Inicio"
        leading={<span data-testid="logo" />}
        actions={<button type="button">Nueva</button>}
      >
        <p>Aviso</p>
      </ScreenHeader>
    );
    const header = screen.getByRole("banner");
    expect(header).toContainElement(screen.getByTestId("logo"));
    expect(header).toContainElement(screen.getByRole("button", { name: "Nueva" }));
    expect(header).toContainElement(screen.getByText("Aviso"));
    // Las acciones van DESPUÉS del título en el DOM (orden de lectura).
    const title = screen.getByRole("heading", { name: "Inicio" });
    const action = screen.getByRole("button", { name: "Nueva" });
    expect(
      title.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});

describe("ScreenHeaderSkeleton", () => {
  it("no aporta encabezados, enlaces ni texto mientras carga", () => {
    const { container } = render(<ScreenHeaderSkeleton />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.textContent).toBe("");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});
