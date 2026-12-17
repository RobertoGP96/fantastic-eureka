import { describe, expect, it } from "vitest";
import { initials } from "./initials";

describe("initials", () => {
  it("usa la primera y la última palabra", () => {
    expect(initials("Ana María Pérez")).toBe("AP");
    expect(initials("juan gómez")).toBe("JG");
  });

  it("con una palabra toma sus dos primeras letras", () => {
    expect(initials("Juan")).toBe("JU");
    expect(initials("x")).toBe("X");
  });

  it("ignora espacios sobrantes", () => {
    expect(initials("   Luis    Alberto  ")).toBe("LA");
  });

  it("devuelve el comodín si no hay nombre", () => {
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
    expect(initials("", "U")).toBe("U");
  });

  it("no parte caracteres fuera del plano básico", () => {
    expect(initials("😀 Ñico")).toBe("😀Ñ");
    expect(initials("😀😎")).toBe("😀😎");
    expect(initials("Ana 🏠")).toBe("A🏠");
  });

  it("con tres o más palabras usa el nombre y el último apellido", () => {
    expect(initials("Juan Carlos Pérez")).toBe("JP");
    expect(initials("María de los Ángeles Díaz Soto")).toBe("MS");
  });

  it("respeta letras fuera de ASCII", () => {
    expect(initials("ñico Álvarez")).toBe("ÑÁ");
    expect(initials("Óscar")).toBe("ÓS");
    expect(initials("élite")).toBe("ÉL");
  });

  it("conserva el acento de un nombre en forma descompuesta (NFD)", () => {
    expect(initials("Ángel Núñez".normalize("NFD"))).toBe("ÁN");
  });

  it("ignora tabuladores y saltos de línea alrededor del nombre", () => {
    expect(initials("\tAna\n")).toBe("AN");
    expect(initials("   \t\n ", "U")).toBe("U");
  });
});
