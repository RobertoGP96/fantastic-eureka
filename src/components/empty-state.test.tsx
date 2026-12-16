import { cleanup, render, screen } from "@testing-library/react";
import { Wallet } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

function classes(element: Element): string[] {
  return (element.getAttribute("class") ?? "").split(/\s+/);
}

describe("EmptyState", () => {
  it("el título es un <p>, nunca un encabezado", () => {
    // auth.setup.ts exige UN solo encabezado «Cuentas» en Inicio: «Sin cuentas
    // todavía» no puede serlo.
    render(
      <EmptyState
        icon={Wallet}
        title="Sin cuentas todavía"
        description="Crea tu primera cuenta."
      />
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Sin cuentas todavía").tagName).toBe("P");
    expect(screen.getByText("Crea tu primera cuenta.").tagName).toBe("P");
  });

  it("no trae animación de entrada propia (la pone PageBody)", () => {
    const { container, rerender } = render(
      <EmptyState icon={Wallet} title="Vacío" description="Nada" />
    );
    expect(classes(container.firstElementChild!)).not.toContain("anim-fade-up");

    rerender(
      <EmptyState icon={Wallet} title="Vacío" description="Nada" compact />
    );
    expect(classes(container.firstElementChild!)).not.toContain("anim-fade-up");
  });

  it("solo pinta la llamada a la acción con rótulo y destino", () => {
    const { rerender } = render(
      <EmptyState
        icon={Wallet}
        title="Vacío"
        description="Nada"
        ctaLabel="Crear cuenta"
      />
    );
    expect(screen.queryByRole("link")).toBeNull();

    rerender(
      <EmptyState
        icon={Wallet}
        title="Vacío"
        description="Nada"
        ctaLabel="Crear cuenta"
        ctaHref="/cuentas/nueva"
      />
    );
    expect(screen.getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
      "href",
      "/cuentas/nueva"
    );
  });

  it("compact reduce el aire y conserva los mismos textos", () => {
    const { container, rerender } = render(
      <EmptyState icon={Wallet} title="Sin abonos" description="Aún nada." />
    );
    const full = classes(container.firstElementChild!);
    expect(full).toEqual(expect.arrayContaining(["px-6", "py-10"]));

    rerender(
      <EmptyState
        icon={Wallet}
        title="Sin abonos"
        description="Aún nada."
        compact
      />
    );
    const compact = classes(container.firstElementChild!);
    expect(compact).toEqual(expect.arrayContaining(["px-4", "py-6"]));
    expect(compact).not.toContain("py-10");
    expect(screen.getByText("Sin abonos").tagName).toBe("P");
    expect(screen.getByText("Aún nada.")).toBeInTheDocument();
  });

  it("className ajusta el marco desde fuera", () => {
    const { container } = render(
      <EmptyState
        icon={Wallet}
        title="Vacío"
        description="Nada"
        compact
        className="border-0 py-4"
      />
    );
    const root = classes(container.firstElementChild!);
    expect(root).toEqual(expect.arrayContaining(["border-0", "py-4"]));
    expect(root).not.toContain("py-6");
    expect(root).not.toContain("border");
  });
});
