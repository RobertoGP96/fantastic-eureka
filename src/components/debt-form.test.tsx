// Alta de deuda: qué contacto se manda (nuevo por nombre, existente o el fijo
// de su ficha) y los rótulos que usan los E2E. Se monta SIN drawer: el
// contexto neutro de `useFormDrawer` hace que `closeAndGo` sea `router.push`.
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
  useRouter: () => ({ push: mocks.push }),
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

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

const CONTACTS = [
  { id: "c1", name: "Ana Pérez" },
  { id: "c2", name: "Luis Gómez" },
];

function renderForm(fixedContact?: { id: string; name: string }) {
  return render(
    <DebtForm
      contacts={CONTACTS}
      currencies={[
        { id: "cup", code: "CUP" },
        { id: "usd", code: "USD" },
      ]}
      accounts={[]}
      fixedContact={fixedContact}
    />
  );
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fillContact = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText("Nombre del contacto"), {
    target: { value },
  });
const submit = () => screen.getByRole("button", { name: /^Crea/ });

async function sentPayload() {
  await waitFor(() => expect(mocks.createDebt).toHaveBeenCalledTimes(1));
  return mocks.createDebt.mock.calls[0][0];
}

describe("DebtForm", () => {
  it("conserva los rótulos y controles que usan los tests E2E", () => {
    renderForm();
    expect(screen.getByLabelText("Descripción")).toBeInTheDocument();
    expect(screen.getByLabelText("Monto total")).toBeInTheDocument();
    const currency = screen.getByText("Moneda", { exact: true }).closest("label");
    expect(within(currency!).getByRole("combobox")).toHaveTextContent("CUP");

    // Checkbox NATIVO dentro de su label; al marcarlo aparece «Cuota».
    const checkbox = screen.getByRole("checkbox", { name: /Con plan de cuotas/ });
    expect(checkbox.tagName).toBe("INPUT");
    expect(screen.queryByLabelText("Cuota")).toBeNull();
    fireEvent.click(checkbox);
    expect(screen.getByLabelText("Cuota")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Crear deuda" })).toHaveAttribute(
      "type",
      "submit"
    );
  });

  it("contacto nuevo: manda el nombre y ningún id, va al detalle y sigue bloqueado", async () => {
    renderForm();
    fillContact("Marta Ruiz");
    fill("Descripción", "Préstamo");
    fill("Monto total", "3000");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload).toMatchObject({
      direction: "RECEIVABLE",
      contactName: "Marta Ruiz",
      description: "Préstamo",
      total: "3000",
      currencyId: "cup",
    });
    expect(payload.contactId).toBeUndefined();
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/deudas/d1"));
    expect(submit()).toBeDisabled();
  });

  it("un nombre que ya existe manda SU id, sin duplicar a la persona", async () => {
    renderForm();
    fillContact("luis gomez");
    fill("Descripción", "Mercancía");
    fill("Monto total", "1500");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.contactId).toBe("c2");
    expect(payload.contactName).toBeUndefined();
  });

  it("desde la ficha del contacto va fijo: manda su id y no pide nombre", async () => {
    renderForm(CONTACTS[0]);
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();
    fill("Descripción", "Mercancía");
    fill("Monto total", "1500");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.contactId).toBe("c1");
    expect(payload.contactName).toBeUndefined();
  });

  it("sin contacto, o con plan pero sin cuota, no deja enviar", () => {
    renderForm();
    fill("Descripción", "Préstamo");
    fill("Monto total", "3000");
    expect(submit()).toBeDisabled();

    fillContact("Marta Ruiz");
    expect(submit()).toBeEnabled();

    fireEvent.click(screen.getByRole("checkbox", { name: /Con plan de cuotas/ }));
    expect(submit()).toBeDisabled();
    fill("Cuota", "500");
    expect(submit()).toBeEnabled();
  });

  it("un rechazo del servicio se anuncia y deja reintentar", async () => {
    mocks.createDebt.mockResolvedValue({
      success: false,
      error: "El total debe ser mayor que cero",
    });
    renderForm(CONTACTS[0]);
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
