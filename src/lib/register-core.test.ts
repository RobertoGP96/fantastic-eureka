import { describe, expect, it } from "vitest";
import { registerHref, resolveRegisterMode } from "./register-core";

describe("resolveRegisterMode", () => {
  it("respeta un tipo válido", () => {
    expect(resolveRegisterMode("ingreso", 1)).toBe("ingreso");
    expect(resolveRegisterMode("transferencia", 2)).toBe("transferencia");
  });

  it("cae a gasto si falta, es desconocido o no se puede transferir", () => {
    expect(resolveRegisterMode(undefined, 3)).toBe("gasto");
    expect(resolveRegisterMode("otro", 3)).toBe("gasto");
    expect(resolveRegisterMode("transferencia", 1)).toBe("gasto");
  });
});

describe("registerHref", () => {
  it("solo lleva los parámetros indicados", () => {
    expect(registerHref()).toBe("/registrar");
    expect(registerHref({ mode: "gasto" })).toBe("/registrar?tipo=gasto");
    expect(registerHref({ accountId: "a1" })).toBe("/registrar?cuenta=a1");
  });
});
