// Migas del header de escritorio. La flecha «Volver» solo existe en móvil:
// en escritorio estas migas son la única pista de dónde cuelga la pantalla.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

import { AppBreadcrumb, buildCrumbs } from "./app-breadcrumb";

afterEach(cleanup);

const labels = (pathname: string) =>
  buildCrumbs(pathname).map((crumb) => crumb.label);

describe("buildCrumbs", () => {
  it("Inicio es la única miga de la portada", () => {
    expect(buildCrumbs("/")).toEqual([{ href: "/", label: "Inicio" }]);
  });

  it("rutas estáticas: una miga por segmento con su ruta acumulada", () => {
    expect(buildCrumbs("/cuentas/nueva")).toEqual([
      { href: "/", label: "Inicio" },
      { href: "/cuentas", label: "Cuentas" },
      { href: "/cuentas/nueva", label: "Nueva cuenta" },
    ]);
    expect(labels("/mensualidades/nueva")).toEqual([
      "Inicio",
      "Mensualidades",
      "Nueva mensualidad",
    ]);
  });

  it("contactos: lista, alta y detalle", () => {
    expect(labels("/contactos")).toEqual(["Inicio", "Contactos"]);
    expect(labels("/contactos/nuevo")).toEqual([
      "Inicio",
      "Contactos",
      "Nuevo contacto",
    ]);
    expect(buildCrumbs("/contactos/cm4x9abc")).toEqual([
      { href: "/", label: "Inicio" },
      { href: "/contactos", label: "Contactos" },
      { href: "/contactos/cm4x9abc", label: "Contacto" },
    ]);
  });

  it.each([
    ["/cuentas/cm4x9abc", "Cuenta"],
    ["/movimientos/cm4x9abc", "Movimiento"],
    ["/deudas/cm4x9abc", "Deuda"],
    ["/mensualidades/cm4x9abc", "Mensualidad"],
    ["/conteo/cm4x9abc", "Arqueo"],
    ["/monedas/cm4x9abc", "Moneda"],
  ])("el detalle %s se nombra «%s», no «Detalle»", (pathname, label) => {
    expect(labels(pathname).at(-1)).toBe(label);
  });

  it("«Editar» cuelga del detalle del movimiento", () => {
    expect(labels("/movimientos/cm4x9abc/editar")).toEqual([
      "Inicio",
      "Movimientos",
      "Movimiento",
      "Editar",
    ]);
  });

  it("un par de tasas es UNA miga con los dos códigos en mayúsculas", () => {
    expect(buildCrumbs("/tasas/usd/cup")).toEqual([
      { href: "/", label: "Inicio" },
      { href: "/tasas", label: "Tasas de cambio" },
      { href: "/tasas/usd/cup", label: "USD → CUP" },
    ]);
  });

  it("un segmento dinámico que no conoce cae en «Detalle»", () => {
    expect(labels("/categorias/cm4x9abc")).toEqual([
      "Inicio",
      "Categorías",
      "Detalle",
    ]);
  });
});

describe("AppBreadcrumb", () => {
  it("enlaza las migas anteriores y marca la última como página actual", () => {
    nav.pathname = "/contactos/cm4x9abc";
    render(<AppBreadcrumb />);

    const trail = screen.getByRole("navigation", { name: "breadcrumb" });
    expect(within(trail).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "href",
      "/"
    );
    expect(
      within(trail).getByRole("link", { name: "Contactos" })
    ).toHaveAttribute("href", "/contactos");

    const current = within(trail).getByText("Contacto");
    expect(current).toHaveAttribute("aria-current", "page");
    // La página actual no navega a ningún sitio.
    expect(current).not.toHaveAttribute("href");
  });
});
