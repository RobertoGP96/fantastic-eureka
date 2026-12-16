import { cleanup, render, screen } from "@testing-library/react";
import Link from "next/link";
import { afterEach, describe, expect, it } from "vitest";
import { Card } from "./card";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

describe("Card", () => {
  it("interactive + asChild: el enlace ES la tarjeta y lleva el anillo de foco", () => {
    render(
      <Card asChild interactive>
        <Link href="/conteo/c1" className="flex items-center gap-3">
          Caja chica
        </Link>
      </Card>
    );
    const link = screen.getByRole("link", { name: "Caja chica" });
    expect(link).toHaveAttribute("data-slot", "card");
    const classes = (link.getAttribute("class") ?? "").split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "border",
        "hover:border-brand-soft",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
        "focus-visible:outline-none",
        "flex",
        "gap-3",
      ])
    );
  });

  it("una tarjeta normal no declara foco ni sombra", () => {
    render(<Card data-testid="card">Contenido</Card>);
    const classes = screen.getByTestId("card").getAttribute("class") ?? "";
    expect(classes).not.toContain("focus-visible:");
    expect(classes).not.toContain("shadow");
  });
});
