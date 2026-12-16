// La barra inferior de móvil solo tiene cuatro pestañas: las vistas sin
// pestaña propia deben encender la de su familia, o el usuario pierde la
// referencia de dónde está.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

import { BottomNav } from "./bottom-nav";

afterEach(cleanup);

/** Pinta la barra en una ruta y devuelve el rótulo de la pestaña activa. */
function activeTabAt(pathname: string): string[] {
  nav.pathname = pathname;
  render(<BottomNav />);
  const bar = screen.getByRole("navigation", { name: "Navegación principal" });
  return within(bar)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent ?? "");
}

describe("BottomNav", () => {
  it.each([
    "/deudas",
    "/deudas/nueva",
    "/mensualidades",
    "/mensualidades/abc123",
    "/contactos",
    "/contactos/nuevo",
    "/contactos/abc123",
  ])("«Deudas» es la pestaña activa en %s", (pathname) => {
    expect(activeTabAt(pathname)).toEqual(["Deudas"]);
  });

  it.each([
    ["/", "Inicio"],
    ["/cuentas/abc123", "Cuentas"],
    ["/movimientos", "Más"],
    ["/conteo", "Más"],
  ])("en %s la pestaña activa es «%s»", (pathname, label) => {
    expect(activeTabAt(pathname)).toEqual([label]);
  });

  it("el «+» central lleva a registrar y nunca se marca como página actual", () => {
    nav.pathname = "/registrar";
    render(<BottomNav />);
    const plus = screen.getByRole("link", { name: "Registrar movimiento" });
    expect(plus).toHaveAttribute("href", "/registrar");
    expect(plus).not.toHaveAttribute("aria-current");
    // En /registrar no hay pestaña encendida: el «+» no es una pestaña.
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.hasAttribute("aria-current"))
    ).toHaveLength(0);
  });
});
