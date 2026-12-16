import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "./sheet";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

function openSheet(props: React.ComponentProps<typeof SheetContent> = {}) {
  render(
    <Sheet open>
      <SheetContent {...props}>
        <SheetHeader>
          <SheetTitle>Personalizar Inicio</SheetTitle>
          <SheetDescription>Ordena y oculta secciones.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  );
  const dialog = screen.getByRole("dialog", { name: "Personalizar Inicio" });
  return {
    dialog,
    classes: (dialog.getAttribute("class") ?? "").split(/\s+/),
  };
}

describe("SheetContent", () => {
  it("flota con la sombra de diálogo y el borde del sistema", () => {
    const { classes } = openSheet();
    expect(classes).toEqual(
      expect.arrayContaining(["shadow-modal", "border-line", "bg-background"])
    );
    expect(classes).not.toContain("shadow-lg");
  });

  it("la hoja inferior redondea solo las esquinas de arriba", () => {
    expect(openSheet({ side: "bottom" }).classes).toContain("rounded-t-3xl");
    cleanup();
    expect(openSheet({ side: "right" }).classes).not.toContain("rounded-t-3xl");
  });

  it("el botón de cerrar tiene nombre, zona de toque y anillo de foco", () => {
    openSheet({ side: "bottom" });
    const close = screen.getByRole("button", { name: "Cerrar" });
    const classes = (close.getAttribute("class") ?? "").split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "size-11",
        "dense:size-9",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ])
    );
    // Sin atenuar con opacidad: el contraste lo da la tinta `muted`.
    expect(classes.some((c) => c.startsWith("opacity-"))).toBe(false);
  });

  it("showCloseButton={false} lo quita", () => {
    openSheet({ showCloseButton: false });
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
  });
});
