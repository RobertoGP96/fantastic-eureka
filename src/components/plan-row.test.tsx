import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanHistoryRow, PlanRow, type PlanRowData } from "./plan-row";

// PlanRow incrusta SettleInstallment (cliente): router, toast y server
// actions (que importan Prisma, server-only) van siempre mockeados.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/app/actions/plan-actions", () => ({
  settleInstallment: vi.fn(),
  skipInstallment: vi.fn(),
}));

// «Hoy» fijo: el badge de vencimiento cuenta los días contra el reloj.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CUP = { code: "CUP", decimalPlaces: 0 };
const ACCOUNTS = [
  { id: "a1", name: "Efectivo CUP" },
  { id: "a2", name: "Banco CUP" },
];

/** Cobro mensual de 1 000 CUP con una cuota saldada y la próxima en 30 días. */
function plan(overrides: Partial<PlanRowData> = {}): PlanRowData {
  return {
    id: "p1",
    description: "Renta local",
    kind: "COLLECT",
    frequency: "MONTHLY",
    active: true,
    amountMinor: 1000,
    currency: CUP,
    contactName: "Cliente Prueba",
    paidCount: 1,
    overdue: false,
    next: {
      id: "i2",
      dueAt: new Date(2026, 11, 16 + 30, 12, 0),
      amountMinor: 1000,
    },
    settleAmountMinor: 1000,
    settleAccountId: null,
    ...overrides,
  };
}

// Contrato de /mensualidades (e2e/deuda-plan.spec.ts): cada plan activo es un
// <article> con UN solo enlace, y el formulario de saldar va fuera de él.
describe("PlanRow", () => {
  it("es un <article> con exactamente un enlace al detalle", () => {
    render(<PlanRow row={plan()} />);
    const article = screen.getByRole("article");
    const links = within(article).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(
      within(article).getByRole("link", { name: /Renta local/ })
    ).toHaveAttribute("href", "/mensualidades/p1");
  });

  it("muestra contacto, frecuencia, saldadas, vencimiento y monto", () => {
    render(<PlanRow row={plan()} />);
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("Cliente Prueba");
    expect(link).toHaveTextContent("1 000 CUP");
    expect(screen.getByText("Mensual")).toBeInTheDocument();
    expect(screen.getByText("En 30 días")).toBeInTheDocument();
    // «1 saldada» literal, en un solo elemento.
    expect(screen.getByText("1 saldada")).toBeInTheDocument();
  });

  it("pluraliza las saldadas y las omite si no hay ninguna", () => {
    const { rerender } = render(<PlanRow row={plan({ paidCount: 3 })} />);
    expect(screen.getByText("3 saldadas")).toBeInTheDocument();

    rerender(<PlanRow row={plan({ paidCount: 0 })} />);
    expect(screen.queryByText(/saldada/)).toBeNull();
  });

  it("sin contacto lo dice", () => {
    render(<PlanRow row={plan({ contactName: null })} />);
    expect(screen.getByText("Sin contacto")).toBeInTheDocument();
  });

  it('secondary="contact" (por defecto): el contacto va de subtítulo', () => {
    render(<PlanRow row={plan({ kind: "PAY" })} />);
    expect(screen.getByText("Cliente Prueba").className).toContain(
      "text-muted"
    );
    expect(screen.queryByText("Pago")).toBeNull();
  });

  it('secondary="kind": «Pago» / «Cobro» en vez del contacto', () => {
    const { rerender } = render(
      <PlanRow row={plan({ kind: "PAY" })} secondary="kind" />
    );
    const link = screen.getByRole("link", { name: /Renta local/ });
    expect(screen.getByText("Pago").className).toContain("text-muted");
    // El contacto ya es el título de la página que usa esta variante.
    expect(screen.queryByText("Cliente Prueba")).toBeNull();
    // El resto de la fila no cambia.
    expect(link).toHaveAttribute("href", "/mensualidades/p1");
    expect(link).toHaveTextContent("1 000 CUP");
    expect(screen.getByText("Mensual")).toBeInTheDocument();
    expect(screen.getByText("1 saldada")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);

    rerender(<PlanRow row={plan()} secondary="kind" />);
    expect(screen.getByText("Cobro")).toBeInTheDocument();

    // Sin contacto tampoco aparece «Sin contacto»: el subtítulo es el tipo.
    rerender(<PlanRow row={plan({ contactName: null })} secondary="kind" />);
    expect(screen.queryByText("Sin contacto")).toBeNull();
    expect(screen.getByText("Cobro")).toBeInTheDocument();
  });

  it("sin cuota pendiente no pinta el badge de vencimiento", () => {
    render(
      <PlanRow row={plan({ next: null, settleAmountMinor: null })} />
    );
    expect(screen.queryByText(/En \d+ días|Vence|Vencida/)).toBeNull();
  });

  it("sin `settle` no hay formulario de saldar", () => {
    render(<PlanRow row={plan()} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("con `settle` el formulario va FUERA del enlace", () => {
    render(<PlanRow row={plan()} settle={{ accounts: ACCOUNTS }} />);
    const article = screen.getByRole("article");
    const link = within(article).getByRole("link");
    const button = within(article).getByRole("button", { name: "Cobrar" });
    expect(link.contains(button)).toBe(false);
    // Sigue habiendo un único enlace en el artículo.
    expect(within(article).getAllByRole("link")).toHaveLength(1);
    // Sin cuenta vinculada el selector está a la vista (un solo combobox).
    expect(within(article).getAllByRole("combobox")).toHaveLength(1);
  });

  it("propone el monto ya recortado al pendiente de la deuda", () => {
    render(
      <PlanRow
        row={plan({ kind: "PAY", settleAmountMinor: 400 })}
        settle={{ accounts: ACCOUNTS }}
      />
    );
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("400");
    expect(screen.getByRole("button", { name: "Pagar" })).toBeInTheDocument();
  });

  it("con cuenta vinculada el selector queda tras «Cambiar»", () => {
    render(
      <PlanRow
        row={plan({ settleAccountId: "a2" })}
        settle={{ accounts: ACCOUNTS }}
      />
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Banco CUP")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cambiar cuenta" })
    ).toHaveTextContent("Cambiar");
  });

  it("el formulario de saldar se nombra con la mensualidad de su fila", () => {
    render(<PlanRow row={plan()} settle={{ accounts: ACCOUNTS }} />);
    const group = screen.getByRole("group", { name: "Cuota de Renta local" });
    expect(
      within(group).getByRole("button", { name: "Cobrar" })
    ).toBeInTheDocument();
    // El nombre del grupo no añade enlaces: sigue habiendo uno por artículo.
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("`settle` sin cuota pendiente no pinta formulario", () => {
    render(
      <PlanRow
        row={plan({ next: null, settleAmountMinor: null })}
        settle={{ accounts: ACCOUNTS }}
      />
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("`settleColumn` reserva la columna del formulario aunque la fila no salde", () => {
    const { rerender } = render(<PlanRow row={plan()} settleColumn />);
    expect(screen.getByRole("article").className).toContain(
      "@4xl/main:grid-cols-[minmax(0,1fr)_20rem]"
    );

    rerender(<PlanRow row={plan()} />);
    expect(screen.getByRole("article").className).not.toContain("grid-cols");
  });

  it("el tono de la tesela sigue al tipo y a la cuota vencida", () => {
    const tileOf = () =>
      screen.getByRole("link").querySelector("svg")!.parentElement!;

    const { rerender } = render(<PlanRow row={plan()} />);
    expect(tileOf().className).toContain("bg-ok-bg");

    rerender(<PlanRow row={plan({ kind: "PAY" })} />);
    expect(tileOf().className).toContain("bg-chip");

    rerender(<PlanRow row={plan({ kind: "PAY", overdue: true })} />);
    expect(tileOf().className).toContain("bg-danger-bg");
  });
});

describe("PlanHistoryRow", () => {
  it("mensualidad finalizada: un enlace (sin <article>) con su resumen", () => {
    render(
      <PlanHistoryRow
        row={plan({
          kind: "PAY",
          active: false,
          paidCount: 2,
          next: null,
          settleAmountMinor: null,
        })}
      />
    );
    expect(screen.queryByRole("article")).toBeNull();
    const link = screen.getByRole("link", { name: /Renta local/ });
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(link).toHaveAttribute("href", "/mensualidades/p1");
    expect(
      screen.getByText("Pago · Cliente Prueba · 2 saldadas")
    ).toBeInTheDocument();
    expect(link).toHaveTextContent("1 000 CUP");
    expect(screen.getByText("Finalizada")).toBeInTheDocument();
    // Finalizada: tesela neutra, sea cobro o pago.
    expect(link.querySelector("svg")!.parentElement!.className).toContain(
      "bg-subtle"
    );
  });

  it("sin contacto no deja un separador suelto", () => {
    render(
      <PlanHistoryRow
        row={plan({ active: false, contactName: null, paidCount: 1 })}
      />
    );
    expect(screen.getByText("Cobro · 1 saldada")).toBeInTheDocument();
  });

  it('secondary="kind": el subtítulo no repite el contacto', () => {
    render(
      <PlanHistoryRow
        row={plan({ kind: "PAY", active: false, paidCount: 2, next: null })}
        secondary="kind"
      />
    );
    const link = screen.getByRole("link", { name: /Renta local/ });
    expect(screen.getByText("Pago · 2 saldadas")).toBeInTheDocument();
    expect(screen.queryByText(/Cliente Prueba/)).toBeNull();
    expect(link).toHaveAttribute("href", "/mensualidades/p1");
    expect(link).toHaveTextContent("1 000 CUP");
    expect(screen.getByText("Finalizada")).toBeInTheDocument();
  });
});
