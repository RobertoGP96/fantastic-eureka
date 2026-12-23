import { describe, expect, it } from "vitest";
import { popoverSide } from "./popover-side";

const viewport = { width: 1280, height: 720 };
const button = (top: number, left: number) => ({
  top,
  bottom: top + 36,
  left,
  right: left + 100,
});

describe("popoverSide", () => {
  it("prefiere abajo y, si no cabe, arriba", () => {
    expect(popoverSide(button(100, 600), viewport)).toBe("bottom");
    expect(popoverSide(button(660, 600), viewport)).toBe("top");
  });

  it("a media altura se abre hacia el lado con sitio", () => {
    expect(popoverSide(button(340, 300), viewport)).toBe("right");
    expect(popoverSide(button(340, 1100), viewport)).toBe("left");
  });

  it("sin sitio a los lados elige el hueco vertical mayor", () => {
    const narrow = { width: 768, height: 720 };
    expect(popoverSide(button(300, 330), narrow)).toBe("bottom");
    expect(popoverSide(button(400, 330), narrow)).toBe("top");
  });
});
