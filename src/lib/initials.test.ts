import { describe, expect, it } from "vitest";
import { initials } from "./initials";

describe("initials", () => {
  it("toma la primera letra de la primera y la última palabra", () => {
    expect(initials("Ana Pérez")).toBe("AP");
    // Tres o más palabras: nombre + último apellido, no las dos primeras.
    expect(initials("Juan Carlos Pérez")).toBe("JP");
    expect(initials("María de los Ángeles Díaz Soto")).toBe("MS");
  });

  it("con una sola palabra usa sus dos primeras letras", () => {
    expect(initials("Ana")).toBe("AN");
    expect(initials("X")).toBe("X");
  });

  it("devuelve el fallback si no hay nombre", () => {
    expect(initials("")).toBe("?");
    expect(initials("   \t\n ")).toBe("?");
    expect(initials("", "U")).toBe("U");
    expect(initials("  ", "U")).toBe("U");
  });

  it("ignora espacios sobrantes al principio, al final y entre palabras", () => {
    expect(initials("  Ana   Pérez  ")).toBe("AP");
    expect(initials("\tAna\n")).toBe("AN");
  });

  it("pasa a mayúsculas", () => {
    expect(initials("ana pérez")).toBe("AP");
    expect(initials("lolo")).toBe("LO");
  });

  it("respeta letras fuera de ASCII", () => {
    expect(initials("ñico Álvarez")).toBe("ÑÁ");
    expect(initials("Óscar")).toBe("ÓS");
    expect(initials("élite")).toBe("ÉL");
  });

  it("conserva el acento de un nombre en forma descompuesta (NFD)", () => {
    expect(initials("Ángel Núñez".normalize("NFD"))).toBe("ÁN");
  });

  it("no parte un emoji ni un carácter de dos unidades UTF-16", () => {
    expect(initials("😀 Ana")).toBe("😀A");
    expect(initials("😀😎")).toBe("😀😎");
    expect(initials("Ana 🏠")).toBe("A🏠");
  });
});
