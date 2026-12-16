import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanCardData } from "@/lib/debt-cards";
import { EndedPlanRow, PlanCard, planCanSettle } from "./plan-card";

// PlanCard incrusta SettleInstallment (cliente): router, toast y server
// actions (que importan Prisma, server-only) van siempre mockeados. La
// confirmación de «Omitir» es un drawer de vaul que aquí no se abre.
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
vi.mock("@/components/confirm-drawer", () => ({
  ConfirmDrawer: () => null,
}));

// «Hoy» fijo: el badge de vencimiento y la ventana de 7 días para saldar
// desde la lista cuentan los días contra el reloj.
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
  { id: "a1", name: "Efectivo CUP", currencyId: "cur-cup" },
  { id: "a2", name: "Banco CUP", currencyId: "cur-cup" },
  // De otra moneda: no debe ofrecerse para saldar una cuota en CUP.
  { id: "a3", name: "Efectivo USD", currencyId: "cur-usd" },
];

const inDays = (days: number) => new Date(2026, 11, 16 + days, 12, 0);

/** Cobro mensual de 1 000 CUP con una cuota saldada y la próxima en 30 días. */
function plan(overrides: Partial<PlanCardData> = {}): PlanCardData {
  const next = { id: "i2", dueAt: inDays(30), amountMinor: 1000 };
  return {
    id: "p1",
    description: "Renta local",
    kind: "COLLECT",
    frequency: "MONTHLY",
    active: true,
    currencyId: "cur-cup",
    currency: CUP,
    amountMinor: 1000,
    contactName: "Cliente Prueba",
    settleAccountId: null,
    debtRemainingMinor: null,
    next,
    nextDueAt: next.dueAt,
    paidCount: 1,
    overdue: false,
    ...overrides,
  };
}

/** Mismo plan con la cuota para hoy: entra en la ventana de saldar. */
function duePlan(overrides: Partial<PlanCardData> = {}): PlanCardData {
  const next = { id: "i2", dueAt: inDays(0), amountMinor: 1000 };
  return plan({ next, nextDueAt: next.dueAt, ...overrides });
}

const tileOf = () =>
  screen.getByRole("link").querySelector("svg")!.parentElement!;

// Contrato de /mensualidades (e2e/deuda-plan.spec.ts): cada plan activo es un
// <article> con UN solo enlace, y el formulario de saldar va fuera de él.
describe("PlanCard", () => {
  it("es un <article> con exactamente un enlace al detalle", () => {
    render(<PlanCard plan={plan()} accounts={ACCOUNTS} />);
    const article = screen.getByRole("article");
    expect(within(article).getAllByRole("link")).toHaveLength(1);
    expect(
      within(article).getByRole("link", { name: /Renta local/ })
    ).toHaveAttribute("href", "/mensualidades/p1");
  });

  it("muestra contacto, frecuencia, saldadas, vencimiento y monto", () => {
    render(<PlanCard plan={plan()} accounts={ACCOUNTS} />);
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("Cliente Prueba");
    expect(link).toHaveTextContent("1 000 CUP");
    expect(screen.getByText("Mensual")).toBeInTheDocument();
    expect(screen.getByText("En 30 días")).toBeInTheDocument();
    // «1 saldada» literal, en un solo elemento.
    expect(screen.getByText("1 saldada")).toBeInTheDocument();
  });

  it("pluraliza las saldadas y las omite si no hay ninguna", () => {
    const { rerender } = render(
      <PlanCard plan={plan({ paidCount: 3 })} accounts={ACCOUNTS} />
    );
    expect(screen.getByText("3 saldadas")).toBeInTheDocument();

    rerender(<PlanCard plan={plan({ paidCount: 0 })} accounts={ACCOUNTS} />);
    expect(screen.queryByText(/saldada/)).toBeNull();
  });

  it("sin contacto lo dice", () => {
    render(<PlanCard plan={plan({ contactName: null })} accounts={ACCOUNTS} />);
    expect(screen.getByText("Sin contacto")).toBeInTheDocument();
  });

  it("por defecto el contacto va de subtítulo", () => {
    render(<PlanCard plan={plan({ kind: "PAY" })} accounts={ACCOUNTS} />);
    expect(screen.getByText("Cliente Prueba").className).toContain(
      "text-muted"
    );
    expect(screen.queryByText("Pago")).toBeNull();
  });

  it("`hideContact`: «Pago» / «Cobro» en vez del contacto", () => {
    const { rerender } = render(
      <PlanCard plan={plan({ kind: "PAY" })} accounts={ACCOUNTS} hideContact />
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

    // Sin contacto tampoco aparece «Sin contacto»: el subtítulo es el tipo.
    rerender(
      <PlanCard plan={plan({ contactName: null })} accounts={ACCOUNTS} hideContact />
    );
    expect(screen.queryByText("Sin contacto")).toBeNull();
    expect(screen.getByText("Cobro")).toBeInTheDocument();
  });

  it("sin cuota pendiente no pinta badge de vencimiento ni formulario", () => {
    render(
      <PlanCard
        plan={plan({ next: null, nextDueAt: null })}
        accounts={ACCOUNTS}
      />
    );
    expect(screen.queryByText(/En \d+ días|Vence|Vencida/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("fuera de la ventana de 7 días no hay formulario de saldar", () => {
    const far = plan({ next: { id: "i2", dueAt: inDays(8), amountMinor: 1000 } });
    expect(planCanSettle(far)).toBe(false);
    render(<PlanCard plan={far} accounts={ACCOUNTS} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("dentro de la ventana (o vencida) el formulario va FUERA del enlace", () => {
    const due = duePlan();
    expect(planCanSettle(due)).toBe(true);
    expect(
      planCanSettle(
        plan({ next: { id: "i2", dueAt: inDays(7), amountMinor: 1000 } })
      )
    ).toBe(true);
    expect(
      planCanSettle(
        plan({ next: { id: "i2", dueAt: inDays(-3), amountMinor: 1000 } })
      )
    ).toBe(true);

    render(<PlanCard plan={due} accounts={ACCOUNTS} />);
    const article = screen.getByRole("article");
    const link = within(article).getByRole("link");
    const button = within(article).getByRole("button", { name: "Cobrar" });
    expect(link.contains(button)).toBe(false);
    expect(link).toHaveTextContent("Vence hoy");
    // Sigue habiendo un único enlace en el artículo.
    expect(within(article).getAllByRole("link")).toHaveLength(1);
    // Sin cuenta vinculada el selector está a la vista (un solo combobox),
    // arrancando en la primera cuenta de la moneda del plan.
    expect(within(article).getAllByRole("combobox")).toHaveLength(1);
    expect(within(article).getByRole("combobox")).toHaveTextContent(
      "Efectivo CUP"
    );
  });

  it("sin cuentas en la moneda del plan invita a crear una", () => {
    render(
      <PlanCard
        plan={duePlan({ kind: "PAY" })}
        accounts={ACCOUNTS.filter((account) => account.currencyId !== "cur-cup")}
      />
    );
    expect(
      screen.getByText(/crea una cuenta en cup para registrar el pago/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("propone la cuota tal cual, o recortada al pendiente de la deuda (nunca negativa)", () => {
    const { rerender } = render(
      <PlanCard plan={duePlan({ kind: "PAY" })} accounts={ACCOUNTS} />
    );
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("1000");
    expect(screen.getByRole("button", { name: "Pagar" })).toBeInTheDocument();

    // Un abono libre bajó el pendiente: el monto entra en la `key`, así que
    // el formulario se re-inicializa con la cifra nueva.
    rerender(
      <PlanCard
        plan={duePlan({ kind: "PAY", debtRemainingMinor: 400 })}
        accounts={ACCOUNTS}
      />
    );
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("400");

    rerender(
      <PlanCard
        plan={duePlan({ kind: "PAY", debtRemainingMinor: -50 })}
        accounts={ACCOUNTS}
      />
    );
    expect(screen.getByLabelText("Monto en CUP")).toHaveValue("0");
  });

  it("con cuenta vinculada el selector queda tras «Cambiar»", () => {
    render(
      <PlanCard plan={duePlan({ settleAccountId: "a2" })} accounts={ACCOUNTS} />
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Banco CUP")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cambiar cuenta" })
    ).toHaveTextContent("Cambiar");
  });

  it("el formulario de saldar se nombra con la mensualidad de su fila", () => {
    render(<PlanCard plan={duePlan()} accounts={ACCOUNTS} />);
    const group = screen.getByRole("group", { name: "Cuota de Renta local" });
    expect(
      within(group).getByRole("button", { name: "Cobrar" })
    ).toBeInTheDocument();
    // El nombre del grupo no añade enlaces: sigue habiendo uno por artículo.
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("`settleColumn` reserva la columna del formulario aunque la fila no salde", () => {
    const { rerender } = render(
      <PlanCard plan={plan()} accounts={ACCOUNTS} settleColumn />
    );
    expect(screen.getByRole("article").className).toContain(
      "@4xl/main:grid-cols-[minmax(0,1fr)_20rem]"
    );

    rerender(<PlanCard plan={plan()} accounts={ACCOUNTS} />);
    expect(screen.getByRole("article").className).not.toContain("grid-cols");
  });

  it("el tono de la tesela sigue al tipo y a la cuota vencida", () => {
    const { rerender } = render(<PlanCard plan={plan()} accounts={ACCOUNTS} />);
    expect(tileOf().className).toContain("bg-ok-bg");

    rerender(<PlanCard plan={plan({ kind: "PAY" })} accounts={ACCOUNTS} />);
    expect(tileOf().className).toContain("bg-chip");

    rerender(
      <PlanCard plan={plan({ kind: "PAY", overdue: true })} accounts={ACCOUNTS} />
    );
    expect(tileOf().className).toContain("bg-danger-bg");
  });
});

describe("EndedPlanRow", () => {
  it("mensualidad finalizada: un enlace (sin <article>) con su resumen", () => {
    render(
      <EndedPlanRow
        plan={plan({
          kind: "PAY",
          active: false,
          paidCount: 2,
          next: null,
          nextDueAt: null,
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
    expect(tileOf().className).toContain("bg-subtle");
  });

  it("sin contacto no deja un separador suelto", () => {
    render(
      <EndedPlanRow
        plan={plan({ active: false, contactName: null, paidCount: 1 })}
      />
    );
    expect(screen.getByText("Cobro · 1 saldada")).toBeInTheDocument();
  });

  it("`hideContact`: el subtítulo no repite el contacto", () => {
    render(
      <EndedPlanRow
        plan={plan({ kind: "PAY", active: false, paidCount: 2, next: null })}
        hideContact
      />
    );
    const link = screen.getByRole("link", { name: /Renta local/ });
    expect(screen.getByText("Pago · 2 saldadas")).toBeInTheDocument();
    expect(screen.queryByText(/Cliente Prueba/)).toBeNull();
    expect(link).toHaveAttribute("href", "/mensualidades/p1");
    expect(screen.getByText("Finalizada")).toBeInTheDocument();
  });
});
