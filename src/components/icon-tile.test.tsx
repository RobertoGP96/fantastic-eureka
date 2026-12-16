import { cleanup, render, screen } from "@testing-library/react";
import { ArrowDownLeft, ArrowUpRight, HandCoins } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import {
  IconTile,
  InitialsAvatar,
  debtIcon,
  debtTone,
  planIcon,
  planTone,
  type TileTone,
} from "./icon-tile";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

// El mapa de tonos es UNO para toda la familia «compromisos».
const TONE_CLASS: Record<TileTone, string> = {
  accent: "bg-chip",
  ok: "bg-ok-bg",
  danger: "bg-danger-bg",
  neutral: "bg-subtle",
};

describe("IconTile", () => {
  it("pinta el icono (decorativo) en una tesela cuadrada de acento", () => {
    const { container } = render(<IconTile icon={HandCoins} />);
    const tile = container.firstElementChild!;
    expect(tile.tagName).toBe("SPAN");
    expect(tile.className).toContain("rounded-xl");
    expect(tile.className).toContain("size-9");
    expect(tile.className).toContain(TONE_CLASS.accent);

    const icon = tile.querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    // Sin texto: la tesela no aporta nada al nombre accesible de su fila.
    expect(tile.textContent).toBe("");
  });

  it.each(Object.entries(TONE_CLASS) as [TileTone, string][])(
    "tono %s → %s",
    (tone, expected) => {
      const { container } = render(<IconTile icon={HandCoins} tone={tone} />);
      const tile = container.firstElementChild!;
      expect(tile.className).toContain(expected);
      for (const other of Object.values(TONE_CLASS)) {
        if (other !== expected) expect(tile.className).not.toContain(other);
      }
    }
  );

  it("tamaño md = 40 px y admite clases extra", () => {
    const { container } = render(
      <IconTile icon={HandCoins} size="md" className="mt-0.5" />
    );
    const tile = container.firstElementChild!;
    expect(tile.className).toContain("size-10");
    expect(tile.className).not.toContain("size-9");
    expect(tile.className).toContain("mt-0.5");
  });
});

describe("InitialsAvatar", () => {
  it("muestra las iniciales en un círculo neutro oculto a lectores", () => {
    render(<InitialsAvatar name="Juan Carlos Pérez" />);
    const avatar = screen.getByText("JP");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar.className).toContain("rounded-full");
    expect(avatar.className).toContain("size-9");
    expect(avatar.className).toContain(TONE_CLASS.neutral);
  });

  it("una sola palabra → sus dos primeras letras; vacío → «?»", () => {
    const { container, rerender } = render(<InitialsAvatar name="Ana" />);
    expect(container).toHaveTextContent("AN");
    rerender(<InitialsAvatar name="   " />);
    expect(container).toHaveTextContent("?");
  });

  it("aplica el tono pedido", () => {
    const { container } = render(
      <InitialsAvatar name="Ana Díaz" tone="ok" size="md" />
    );
    const avatar = container.firstElementChild!;
    expect(avatar.className).toContain(TONE_CLASS.ok);
    expect(avatar.className).not.toContain(TONE_CLASS.neutral);
    expect(avatar.className).toContain("size-10");
  });
});

describe("mapa de tonos", () => {
  it("deuda: me deben → ok, debo → accent (nunca ámbar), cerrada → neutral", () => {
    expect(debtTone("RECEIVABLE")).toBe("ok");
    expect(debtTone("PAYABLE")).toBe("accent");
    expect(debtTone("RECEIVABLE", "OPEN")).toBe("ok");
    expect(debtTone("RECEIVABLE", "PAID")).toBe("neutral");
    expect(debtTone("PAYABLE", "CANCELLED")).toBe("neutral");
  });

  it("mensualidad: cobro → ok, pago → accent, vencida → danger", () => {
    expect(planTone("COLLECT")).toBe("ok");
    expect(planTone("PAY")).toBe("accent");
    expect(planTone("COLLECT", { overdue: true })).toBe("danger");
    expect(planTone("PAY", { active: true, overdue: true })).toBe("danger");
    expect(planTone("PAY", { active: true, overdue: false })).toBe("accent");
  });

  it("mensualidad finalizada → neutral aunque le quedara una cuota vencida", () => {
    expect(planTone("COLLECT", { active: false })).toBe("neutral");
    expect(planTone("PAY", { active: false, overdue: true })).toBe("neutral");
  });

  it("la flecha sigue al dinero: entra (↙) o sale (↗)", () => {
    expect(debtIcon("RECEIVABLE")).toBe(ArrowDownLeft);
    expect(debtIcon("PAYABLE")).toBe(ArrowUpRight);
    expect(planIcon("COLLECT")).toBe(ArrowDownLeft);
    expect(planIcon("PAY")).toBe(ArrowUpRight);
  });
});
