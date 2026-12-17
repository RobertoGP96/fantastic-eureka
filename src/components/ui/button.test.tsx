import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button, buttonVariants } from "./button";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

function classes(value: string): string[] {
  return value.split(/\s+/);
}

describe("Button", () => {
  it("es type=button salvo que se pida submit", () => {
    const { rerender } = render(<Button>Guardar</Button>);
    expect(screen.getByRole("button", { name: "Guardar" })).toHaveAttribute(
      "type",
      "button"
    );
    rerender(<Button type="submit">Guardar</Button>);
    expect(screen.getByRole("button", { name: "Guardar" })).toHaveAttribute(
      "type",
      "submit"
    );
  });
});

// Cada tamaño declara las dos densidades: alto táctil y, con `dense:`, el
// compacto de escritorio.
describe("buttonVariants", () => {
  it("default: 44 px táctil, 36 px con ratón", () => {
    expect(classes(buttonVariants())).toEqual(
      expect.arrayContaining(["min-h-11", "dense:min-h-9"])
    );
  });

  it("sm: 40 px táctil (zona de toque alargada), 32 px con ratón", () => {
    const sm = classes(buttonVariants({ size: "sm" }));
    expect(sm).toEqual(
      expect.arrayContaining([
        "min-h-10",
        "dense:min-h-8",
        "after:-inset-y-0.75",
        "dense:after:hidden",
      ])
    );
    expect(sm).not.toContain("min-h-8");
  });

  it("icon: cuadrado de 44 px táctil y 36 px con ratón", () => {
    const icon = classes(buttonVariants({ size: "icon" }));
    expect(icon).toEqual(expect.arrayContaining(["size-11", "dense:size-9"]));
    expect(icon).not.toContain("size-10");
  });

  it("quien lo usa puede fijar su propio alto en las dos densidades", () => {
    // Patrón de las acciones de fila de /cuentas/grupos.
    const row = classes(
      buttonVariants({
        size: "sm",
        className: "min-h-11 min-w-11 dense:min-h-8 dense:min-w-0",
      })
    );
    expect(row).toContain("min-h-11");
    expect(row).not.toContain("min-h-10");
    expect(row.filter((c) => c === "dense:min-h-8")).toHaveLength(1);

    // Patrón del disparador del sidebar: un icono más pequeño siempre.
    const trigger = classes(
      buttonVariants({ size: "icon", className: "size-7 dense:size-7" })
    );
    expect(trigger).toEqual(expect.arrayContaining(["size-7", "dense:size-7"]));
    expect(trigger).not.toContain("size-11");
    expect(trigger).not.toContain("dense:size-9");
  });
});
