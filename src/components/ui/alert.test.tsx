import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Alert, FormError } from "./alert";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

describe("Alert", () => {
  it("por defecto es un error y se anuncia", () => {
    render(<Alert>No se pudo guardar</Alert>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No se pudo guardar");
    expect(alert.getAttribute("class")).toContain("bg-danger-bg");
  });

  it("warn también se anuncia", () => {
    render(<Alert tone="warn">Faltan tasas</Alert>);
    expect(screen.getByRole("alert")).toHaveTextContent("Faltan tasas");
  });

  it("ok y neutral no interrumpen al lector de pantalla", () => {
    const { rerender } = render(<Alert tone="ok">Guardado</Alert>);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Guardado")).toBeInTheDocument();

    rerender(<Alert tone="neutral">Nota</Alert>);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Nota")).toBeInTheDocument();
  });

  it("cada tono tiene su par fondo/tinta", () => {
    const { rerender } = render(<Alert tone="danger">a</Alert>);
    const seen = new Set<string>();
    for (const tone of ["danger", "warn", "ok", "neutral"] as const) {
      rerender(<Alert tone={tone}>a</Alert>);
      seen.add(screen.getByText("a").getAttribute("class") ?? "");
    }
    expect(seen.size).toBe(4);
  });

  it("respeta className", () => {
    render(<Alert className="mt-2 text-xs">Error</Alert>);
    const classes = screen.getByRole("alert").getAttribute("class") ?? "";
    expect(classes).toContain("mt-2");
    expect(classes).toContain("text-xs");
    expect(classes).not.toContain("text-sm");
  });
});

describe("FormError", () => {
  it("no pinta nada sin mensaje", () => {
    const { container, rerender } = render(<FormError />);
    expect(container).toBeEmptyDOMElement();

    for (const empty of [null, undefined, "", false]) {
      rerender(<FormError>{empty}</FormError>);
      expect(container).toBeEmptyDOMElement();
    }
  });

  it("con mensaje es un role=alert de error", () => {
    render(<FormError>El monto es obligatorio</FormError>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("El monto es obligatorio");
    expect(alert.getAttribute("class")).toContain("text-danger");
  });

  it("aparece al pasar de vacío a un mensaje", () => {
    const { rerender } = render(<FormError>{null}</FormError>);
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<FormError>Sin conexión</FormError>);
    expect(screen.getByRole("alert")).toHaveTextContent("Sin conexión");
  });
});
