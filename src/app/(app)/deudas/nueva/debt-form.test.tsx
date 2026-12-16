// Formulario de nueva deuda: el contacto (nuevo por nombre o uno existente)
// y los rótulos que fijan los tests E2E de /deudas/nueva.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  showToast: vi.fn(),
  createDebt: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/debt-actions", () => ({
  createDebt: mocks.createDebt,
}));

import { DebtForm } from "./debt-form";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.createDebt.mockResolvedValue({ success: true, data: { id: "d1" } });
});

afterEach(cleanup);

const CONTACTS = [
  { id: "c1", name: "Ana Pérez" },
  { id: "c2", name: "Luis Gómez" },
];
const CURRENCIES = [
  { id: "cup", code: "CUP" },
  { id: "usd", code: "USD" },
];

function renderForm(defaultContactId: string | null = null) {
  return render(
    <DebtForm
      contacts={CONTACTS}
      currencies={CURRENCIES}
      accounts={[]}
      defaultContactId={defaultContactId}
    />
  );
}

/** Selector que vive dentro del <label> con ese rótulo exacto. */
function comboboxOf(label: string) {
  const root = screen.getByText(label, { exact: true }).closest("label");
  return within(root!).getByRole("combobox");
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const submit = () => screen.getByRole("button", { name: /Crea/ });

describe("DebtForm", () => {
  it("abre en «+ Nuevo contacto» con el campo del nombre a la vista", () => {
    renderForm();
    expect(comboboxOf("Contacto")).toHaveTextContent("+ Nuevo contacto");
    expect(
      screen.getByPlaceholderText("Nombre del contacto")
    ).toBeInTheDocument();
  });

  it("conserva los rótulos y controles que usan los tests E2E", () => {
    renderForm();
    expect(screen.getByLabelText("Descripción")).toBeInTheDocument();
    expect(screen.getByLabelText("Monto total")).toBeInTheDocument();
    expect(comboboxOf("Moneda")).toHaveTextContent("CUP");

    // Checkbox NATIVO dentro de su label; al marcarlo aparece «Cuota».
    const plan = screen.getByText(/Con plan de cuotas/).closest("label");
    const checkbox = within(plan!).getByRole("checkbox");
    expect(checkbox.tagName).toBe("INPUT");
    expect(screen.queryByLabelText("Cuota")).toBeNull();
    fireEvent.click(checkbox);
    expect(screen.getByLabelText("Cuota")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Crear deuda" })).toHaveAttribute(
      "type",
      "submit"
    );
  });

  it("contacto nuevo: manda el nombre y ningún id, y va al detalle", async () => {
    renderForm();
    expect(submit()).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText("Nombre del contacto"), {
      target: { value: "Marta Ruiz" },
    });
    fill("Descripción", "Préstamo");
    fill("Monto total", "3000");
    fireEvent.click(submit());

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/deudas/d1"));
    const payload = mocks.createDebt.mock.calls[0][0];
    expect(payload).toMatchObject({
      direction: "RECEIVABLE",
      contactName: "Marta Ruiz",
      description: "Préstamo",
      total: "3000",
      currencyId: "cup",
    });
    expect(payload).not.toHaveProperty("contactId");
    // Mientras navega no se puede crear otra vez.
    expect(submit()).toBeDisabled();
  });

  it("sin nombre para el contacto nuevo no deja enviar", () => {
    renderForm();
    fill("Descripción", "Préstamo");
    fill("Monto total", "3000");
    expect(submit()).toBeDisabled();
  });

  it("con ?contacto= llega preseleccionado: manda su id y no pide nombre", async () => {
    renderForm("c2");
    expect(comboboxOf("Contacto")).toHaveTextContent("Luis Gómez");
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();

    fill("Descripción", "Mercancía");
    fill("Monto total", "1500");
    fireEvent.click(submit());

    await waitFor(() => expect(mocks.createDebt).toHaveBeenCalled());
    const payload = mocks.createDebt.mock.calls[0][0];
    expect(payload).toMatchObject({ contactId: "c2" });
    expect(payload).not.toHaveProperty("contactName");
  });

  it("un rechazo del servicio se anuncia y deja reintentar", async () => {
    mocks.createDebt.mockResolvedValue({
      success: false,
      error: "El total debe ser mayor que cero",
    });
    renderForm("c1");
    fill("Descripción", "Préstamo");
    fill("Monto total", "0");
    fireEvent.click(submit());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El total debe ser mayor que cero"
    );
    expect(submit()).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
