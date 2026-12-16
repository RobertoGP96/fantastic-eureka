// Tests de los formularios de login y registro: rótulos que fija el E2E de
// registro, envío a través de runAction y botón bloqueado mientras navega.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  loginUser: vi.fn(),
  registerUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/auth-actions", () => ({
  loginUser: mocks.loginUser,
  registerUser: mocks.registerUser,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { LoginForm } from "./login/login-form";
import { RegisterForm } from "./registro/register-form";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value },
  });

describe("RegisterForm", () => {
  const fillAll = () => {
    // Rótulos EXACTOS: e2e/auth.setup.ts localiza los campos por ellos.
    fill("Nombre", "Ana");
    fill("Correo", "ana@caja.test");
    fill("Contraseña", "caja-2026");
    fill("Repetir", "caja-2026");
  };

  it("registra, va a Inicio y sigue bloqueado mientras navega", async () => {
    mocks.registerUser.mockResolvedValue({ success: true, data: { id: "u1" } });
    render(<RegisterForm />);
    fillAll();

    fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/"));
    expect(mocks.registerUser).toHaveBeenCalledWith({
      name: "Ana",
      email: "ana@caja.test",
      password: "caja-2026",
      confirm: "caja-2026",
    });
    // Un segundo toque no registra otra vez el mismo correo.
    expect(
      screen.getByRole("button", { name: "Creando cuenta…" })
    ).toBeDisabled();
  });

  it("sin red anuncia el fallo y deja reintentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.registerUser.mockRejectedValue(new Error("Failed to fetch"));
    render(<RegisterForm />);
    fillAll();

    fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      CONNECTION_ERROR
    );
    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Crear cuenta" })).toBeEnabled();
  });
});

describe("LoginForm", () => {
  it("un rechazo del servicio se anuncia y deja corregir", async () => {
    mocks.loginUser.mockResolvedValue({
      success: false,
      error: "Correo o contraseña incorrectos",
    });
    render(<LoginForm />);
    fill("Correo", "ana@caja.test");
    fill("Contraseña", "mal");

    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Correo o contraseña incorrectos"
    );
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();
  });

  it("al entrar va a Inicio y no admite un segundo envío", async () => {
    mocks.loginUser.mockResolvedValue({ success: true, data: { id: "u1" } });
    render(<LoginForm />);
    fill("Correo", "ana@caja.test");
    fill("Contraseña", "caja-2026");

    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/"));
    expect(screen.getByRole("button", { name: "Entrando…" })).toBeDisabled();
  });

  it("solo ofrece registrarse si el registro está abierto", () => {
    render(<LoginForm />);
    expect(screen.getByRole("link", { name: "Regístrate" })).toHaveAttribute(
      "href",
      "/auth/registro"
    );
    cleanup();

    render(<LoginForm registrationOpen={false} />);
    expect(screen.queryByRole("link", { name: "Regístrate" })).toBeNull();
  });
});
