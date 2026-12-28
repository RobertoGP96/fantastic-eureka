// Alta de mensualidad: contacto opcional (ninguno, nuevo por nombre o el fijo
// de su ficha) y fecha de fin solo si la cuota se repite. Se monta SIN
// drawer: el contexto neutro hace que `closeAndGo` sea `router.push`.
import {
  afterAll,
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
  useRouter: () => ({ push: mocks.push }),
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
  // no trae ni ResizeObserver ni scrollIntoView.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.createPlan.mockResolvedValue({ success: true, data: { id: "p1" } });
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

const CONTACTS = [{ id: "c1", name: "Ana Pérez" }];

function renderForm(fixedContact?: { id: string; name: string }) {
  return render(
    <PlanForm
      contacts={CONTACTS}
      currencies={[{ id: "cup", code: "CUP" }]}
      accounts={[]}
      fixedContact={fixedContact}
    />
  );
}

/** Elige una opción con el teclado (jsdom no tiene puntero real). */
function choose(label: string, option: string) {
  const root = screen.getByText(label, { exact: true }).closest("label");
  fireEvent.keyDown(within(root!).getByRole("combobox"), { key: "Enter" });
  fireEvent.keyDown(screen.getByRole("option", { name: option }), {
    key: "Enter",
  });
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => screen.getByRole("button", { name: /^Crea/ });

async function sentPayload() {
  await waitFor(() => expect(mocks.createPlan).toHaveBeenCalledTimes(1));
  return mocks.createPlan.mock.calls[0][0];
}

describe("PlanForm", () => {
  it("el contacto es opcional: sin él no manda ninguno y va al detalle", async () => {
    renderForm();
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
    expect(payload.contactId).toBeUndefined();
    expect(payload.contactName).toBeUndefined();
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/mensualidades/p1")
    );
    // Mientras navega no se puede crear otra vez.
    expect(submit()).toBeDisabled();
  });

  it("un nombre nuevo viaja como contactName", async () => {
    renderForm();
    fireEvent.change(screen.getByPlaceholderText("Nombre del contacto"), {
      target: { value: "Casero" },
    });
    fill("Descripción", "Renta");
    fill("Cuota", "1000");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.contactName).toBe("Casero");
    expect(payload.contactId).toBeUndefined();
  });

  it("desde la ficha del contacto va fijo: manda su id y no pide nombre", async () => {
    renderForm(CONTACTS[0]);
    expect(screen.queryByPlaceholderText("Nombre del contacto")).toBeNull();
    fill("Descripción", "Cuota del carro");
    fill("Cuota", "500");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.contactId).toBe("c1");
    expect(payload.contactName).toBeUndefined();
  });

  it("si la cuota se repite, manda la fecha de fin", async () => {
    renderForm();
    fill("Descripción", "Renta");
    fill("Cuota", "1000");
    fill("Termina el (opcional)", "2027-06-30");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.endAt).toEqual(new Date("2027-06-30T12:00:00"));
  });

  it("una cuota única no ofrece fecha de fin ni manda la ya tecleada", async () => {
    renderForm();
    fill("Termina el (opcional)", "2027-06-30");
    choose("Frecuencia", "Única");
    expect(screen.queryByLabelText("Termina el (opcional)")).toBeNull();

    fill("Descripción", "Pago único");
    fill("Cuota", "200");
    fireEvent.click(submit());

    const payload = await sentPayload();
    expect(payload.frequency).toBe("ONCE");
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
