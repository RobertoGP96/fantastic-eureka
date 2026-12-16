// Formulario de nueva mensualidad: contacto opcional (ninguno, uno nuevo por
// nombre o uno existente) y fecha de fin solo si la cuota se repite.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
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
  createPlan: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/plan-actions", () => ({
  createPlan: mocks.createPlan,
}));

import { PlanForm } from "./plan-form";

beforeAll(() => {
  // Radix Select coloca su lista con Popper y enfoca la opción activa: jsdom
  // no trae ni ResizeObserver ni scrollIntoView ni captura de puntero.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = vi.fn();
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.createPlan.mockResolvedValue({ success: true, data: { id: "p1" } });
});

afterEach(cleanup);

const CONTACTS = [
  { id: "c1", name: "Ana Pérez" },
  { id: "c2", name: "Luis Gómez" },
];
const CURRENCIES = [{ id: "cup", code: "CUP" }];

function renderForm(defaultContactId: string | null = null) {
  return render(
    <PlanForm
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

/** Elige una opción con el teclado (jsdom no tiene puntero real). */
function choose(label: string, option: string) {
  fireEvent.keyDown(comboboxOf(label), { key: "Enter" });
  fireEvent.keyDown(screen.getByRole("option", { name: option }), {
    key: "Enter",
  });
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const submit = () => screen.getByRole("button", { name: /Crea/ });

async function sentPayload() {
  await waitFor(() => expect(mocks.createPlan).toHaveBeenCalled());
  return mocks.createPlan.mock.calls[0][0];
}

describe("PlanForm", () => {
  it("abre en «Sin contacto» y así no manda contacto alguno", async () => {
    renderForm();
    expect(comboboxOf("Contacto (opcional)")).toHaveTextContent("Sin contacto");
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();

    fill("Descripción", "Renta");
    fill("Cuota", "1000");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload).toMatchObject({
      kind: "PAY",
      description: "Renta",
      amount: "1000",
      frequency: "MONTHLY",
      currencyId: "cup",
    });
    expect(payload).not.toHaveProperty("contactId");
    expect(payload).not.toHaveProperty("contactName");
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/mensualidades/p1")
    );
  });

  it("«+ Nuevo contacto» pide el nombre y lo manda como contactName", async () => {
    renderForm();
    choose("Contacto (opcional)", "+ Nuevo contacto");

    fill("Descripción", "Renta");
    fill("Cuota", "1000");
    // Elegido «nuevo», sin nombre no se puede enviar.
    expect(submit()).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Nombre del contacto"), {
      target: { value: "Casero" },
    });
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload).toMatchObject({ contactName: "Casero" });
    expect(payload).not.toHaveProperty("contactId");
  });

  it("con ?contacto= llega preseleccionado y manda su id", async () => {
    renderForm("c1");
    expect(comboboxOf("Contacto (opcional)")).toHaveTextContent("Ana Pérez");

    fill("Descripción", "Cuota del carro");
    fill("Cuota", "500");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload).toMatchObject({ contactId: "c1" });
    expect(payload).not.toHaveProperty("contactName");
  });

  it("una cuota única no ofrece fecha de fin ni la manda", async () => {
    renderForm();
    fill("Termina el (opcional)", "2027-06-30");

    choose("Frecuencia", "Única");
    expect(screen.queryByLabelText("Termina el (opcional)")).toBeNull();

    fill("Descripción", "Pago único");
    fill("Cuota", "200");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.frequency).toBe("ONCE");
    // El fin tecleado antes de elegir «Única» ya no vale.
    expect(payload.endAt).toBeUndefined();
  });

  it("un rechazo del servicio se anuncia y deja reintentar", async () => {
    mocks.createPlan.mockResolvedValue({
      success: false,
      error: "La cuota debe ser mayor que cero",
    });
    renderForm();
    fill("Descripción", "Renta");
    fill("Cuota", "0");
    fireEvent.click(submit());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La cuota debe ser mayor que cero"
    );
    expect(submit()).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
