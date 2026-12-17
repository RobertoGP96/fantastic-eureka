import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardWidget } from "@/lib/dashboard-prefs";
// Solo los tipos: los módulos reales son server-only (Prisma).
import {
  DEBT_CARD_INCLUDE,
  PLAN_CARD_INCLUDE,
  type DebtCardData,
  type PlanCardData,
} from "@/lib/debt-cards";
import type { OpenDebtOverview } from "@/lib/debts";
import type { ActivePlanOverview } from "@/lib/plans";

// Los resúmenes piden sus datos a los loaders con cache(); las tarjetas, a
// Prisma a través de loadDebtCards / loadPlanCards. Aquí todo es de mentira.
const mocks = vi.hoisted(() => ({
  openDebtsOverview: vi.fn(),
  activePlansOverview: vi.fn(),
  debtFindMany: vi.fn(),
  planFindMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    debt: { findMany: mocks.debtFindMany },
    paymentPlan: { findMany: mocks.planFindMany },
  },
}));
vi.mock("@/lib/debts", () => ({ openDebtsOverview: mocks.openDebtsOverview }));
vi.mock("@/lib/plans", () => ({
  activePlansOverview: mocks.activePlansOverview,
}));
// dashboard-widgets.tsx (de donde sale WidgetPlaceholder) arrastra las
// métricas de Inicio: aquí no hacen falta.
vi.mock("@/lib/metrics", () => ({
  activityMapData: vi.fn(),
  incomeCardData: vi.fn(),
}));

import {
  DebtCardWidget,
  DebtsSummaryWidget,
  PlanCardWidget,
  PlansSummaryWidget,
  loadDebtCards,
  loadPlanCards,
} from "./commitment-widgets";

// «Hoy» fijo: los badges cuentan los días contra el reloj.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
  vi.clearAllMocks();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CUP = { id: "cup", code: "CUP", decimalPlaces: 0 };
const USD = { id: "usd", code: "USD", decimalPlaces: 2 };
const inDays = (n: number) => new Date(2026, 11, 16 + n, 12, 0);

const widget = (over: Partial<DashboardWidget>): DashboardWidget => ({
  id: "w1",
  type: "debtsSummary",
  ...over,
});

/** Los encabezados de Inicio que los E2E usan para localizar secciones. */
function expectNoReservedHeading() {
  for (const heading of screen.queryAllByRole("heading")) {
    expect(heading.textContent).not.toMatch(/cuentas|próximos vencimientos/i);
  }
}

// ── Deudas ────────────────────────────────────────────────────────────────

const debt = (over: Partial<OpenDebtOverview> = {}): OpenDebtOverview => ({
  id: "d1",
  direction: "RECEIVABLE",
  description: "Préstamo moto",
  createdAt: new Date(2026, 0, 10),
  totalMinor: 3000,
  paidMinor: 1000,
  remainingMinor: 2000,
  pct: 33,
  currencyId: "cup",
  currency: CUP,
  contactId: "ana",
  contactName: "Ana Pérez",
  nextDueAt: null,
  ...over,
});

// Ya ordenadas por urgencia, como las entrega openDebtsOverview.
const DEBTS = [
  debt({ id: "d1", nextDueAt: inDays(0) }),
  debt({
    id: "d2",
    direction: "PAYABLE",
    contactName: "Banco Metropolitano",
    description: "Crédito",
    totalMinor: 50_000,
    paidMinor: 0,
    remainingMinor: 50_000,
    pct: 0,
    currencyId: "usd",
    currency: USD,
    nextDueAt: inDays(5),
  }),
  debt({ id: "d3", contactName: "Luis", description: "Venta", remainingMinor: 500, paidMinor: 2500, pct: 83 }),
  debt({ id: "d4", contactName: "Marta", description: "Adelanto", totalMinor: 700, paidMinor: 0, remainingMinor: 700, pct: 0 }),
];

async function renderDebtsSummary(over: Partial<DashboardWidget> = {}) {
  return render(
    await DebtsSummaryWidget({ userId: "u1", widget: widget(over) })
  );
}

describe("DebtsSummaryWidget", () => {
  it("pide las deudas del usuario al loader compartido", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary();
    expect(mocks.openDebtsOverview).toHaveBeenCalledExactlyOnceWith("u1");
  });

  it("titula «Deudas», cuenta las abiertas y enlaza a /deudas", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    const { container } = await renderDebtsSummary();

    expect(container.querySelectorAll("section")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 2, name: "Deudas" })
    ).toBeInTheDocument();
    expect(screen.getByText("4 abiertas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/deudas"
    );
    expectNoReservedHeading();
  });

  it("suma lo pendiente por moneda y dirección, sin convertir", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary({ rows: 0 });

    // 2 000 + 500 + 700 CUP por cobrar; 500.00 USD por pagar.
    const owedToMe = screen.getByText("Me deben").parentElement!;
    expect(owedToMe).toHaveTextContent("3 200 CUP");
    expect(owedToMe).not.toHaveTextContent("USD");
    expect(screen.getByText("Debo").parentElement!).toHaveTextContent(
      "500 USD"
    );
  });

  it("con «solo totales» no lista ninguna deuda", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary({ rows: 0 });
    expect(screen.getAllByRole("link")).toHaveLength(1); // «Ver todas»
  });

  it("lista las N más urgentes, cada una UN enlace con todo su texto", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary({ rows: 3 });

    // «Ver todas» + tres filas, en el orden en que llegan (urgencia).
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    ).toEqual(["/deudas", "/deudas/d1", "/deudas/d2", "/deudas/d3"]);

    const row = screen.getByRole("link", { name: /Ana Pérez/ });
    expect(row).toHaveTextContent("Préstamo moto");
    expect(row).toHaveTextContent("2 000 CUP");
    expect(row).toHaveTextContent("33%");
    expect(within(row).getByText("Vence hoy")).toBeInTheDocument();

    // Sin cuota no hay badge de vencimiento.
    const noPlan = screen.getByRole("link", { name: /Luis/ });
    expect(noPlan).toHaveTextContent("83%");
    expect(noPlan).not.toHaveTextContent(/Vence|En \d+ días/);
  });

  it("tiñe el avatar según quién debe (verde: me deben; acento: debo)", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary({ rows: 5 });

    const avatar = (name: RegExp) =>
      screen.getByRole("link", { name }).querySelector("[aria-hidden='true']")!;
    expect(avatar(/Ana Pérez/).className).toContain("bg-ok-bg");
    expect(avatar(/Banco Metropolitano/).className).toContain("bg-chip");
  });

  it("sin filtro, cada fila dice su dirección en texto (no solo con el tinte)", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary({ rows: 5 });

    expect(screen.getByRole("link", { name: /Ana Pérez/ })).toHaveTextContent(
      "Por cobrar · Préstamo moto"
    );
    expect(
      screen.getByRole("link", { name: /Banco Metropolitano/ })
    ).toHaveTextContent(/^.*Por pagar · /);

    // Filtrado ya lo dice el propio gadget: la fila no lo repite.
    cleanup();
    await renderDebtsSummary({ debtDirection: "receivable", rows: 5 });
    const row = screen.getByRole("link", { name: /Ana Pérez/ });
    expect(row).toHaveTextContent("Préstamo moto");
    expect(row).not.toHaveTextContent("Por cobrar");
  });

  it("filtrado solo cuenta esa dirección y enlaza a la lista filtrada", async () => {
    mocks.openDebtsOverview.mockResolvedValue(DEBTS);
    await renderDebtsSummary({ debtDirection: "payable", rows: 5 });

    expect(screen.getByText("1 abierta")).toBeInTheDocument();
    expect(screen.queryByText("Me deben")).not.toBeInTheDocument();
    expect(screen.getByText("Debo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/deudas?dir=pagar"
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByText("Ana Pérez")).not.toBeInTheDocument();

    cleanup();
    await renderDebtsSummary({ debtDirection: "receivable", rows: 0 });
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/deudas?dir=cobrar"
    );
    expect(screen.queryByText("Debo")).not.toBeInTheDocument();
  });

  it("no muta el array compartido del loader", async () => {
    const shared = [...DEBTS];
    mocks.openDebtsOverview.mockResolvedValue(shared);
    await renderDebtsSummary({ debtDirection: "receivable", rows: 3 });
    expect(shared).toEqual(DEBTS);
  });

  it("sin deudas pinta el marcador de posición, sin encabezado", async () => {
    mocks.openDebtsOverview.mockResolvedValue([]);
    await renderDebtsSummary();

    expect(screen.getByText("Sin deudas abiertas")).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nueva deuda" })).toHaveAttribute(
      "href",
      // El alta es un drawer de /deudas: la ruta /deudas/nueva ya no existe.
      "/deudas#panel=nueva-deuda"
    );
  });

  it("filtrado y sin deudas en esa dirección también es un vacío", async () => {
    mocks.openDebtsOverview.mockResolvedValue([DEBTS[0]]);
    await renderDebtsSummary({ debtDirection: "payable" });
    expect(screen.getByText("No debes nada")).toBeInTheDocument();
    expect(screen.queryByText("Ana Pérez")).not.toBeInTheDocument();
  });
});

const debtCard = (over: Partial<DebtCardData> = {}): DebtCardData => ({
  id: "d1",
  contactId: "ana",
  contactName: "Ana Pérez",
  description: "Préstamo moto",
  direction: "RECEIVABLE",
  status: "OPEN",
  currencyId: "cup",
  currency: CUP,
  totalMinor: 3000,
  paidMinor: 1000,
  remainingMinor: 2000,
  pct: 33,
  nextDueAt: inDays(0),
  ...over,
});

describe("DebtCardWidget", () => {
  it("abierta: contacto, dirección, pendiente, avance, cuota y abono", () => {
    const { container } = render(<DebtCardWidget debt={debtCard()} />);

    expect(screen.getByRole("link", { name: "Ana Pérez" })).toHaveAttribute(
      "href",
      "/deudas/d1"
    );
    expect(screen.getByText("Préstamo moto")).toBeInTheDocument();
    expect(screen.getByText("Por cobrar")).toBeInTheDocument();
    expect(screen.getByText("2 000 CUP")).toBeInTheDocument();
    // La frase entera en un solo elemento, como en /deudas.
    expect(
      screen.getByText("Abonado 1 000 CUP de 3 000 CUP (33%)")
    ).toBeInTheDocument();
    expect(screen.getByText("Próxima cuota · Vence hoy")).toBeInTheDocument();
    // Abre directamente el drawer de abono de la deuda.
    expect(
      screen.getByRole("link", { name: "Registrar abono" })
    ).toHaveAttribute("href", "/deudas/d1#panel=abono");
    expect(container.querySelectorAll("section")).toHaveLength(1);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("por pagar: badge y avatar en el tono de «debo»", () => {
    render(
      <DebtCardWidget debt={debtCard({ direction: "PAYABLE", nextDueAt: null })} />
    );
    expect(screen.getByText("Por pagar")).toBeInTheDocument();
    expect(screen.getByText("AP").className).toContain("bg-chip");
    expect(screen.queryByText(/Próxima cuota/)).not.toBeInTheDocument();
  });

  it("saldada: el estado sustituye a la cifra y no hay acciones", () => {
    render(
      <DebtCardWidget
        debt={debtCard({
          status: "PAID",
          paidMinor: 3000,
          remainingMinor: 0,
          pct: 100,
          nextDueAt: null,
        })}
      />
    );

    expect(screen.getByText("Saldada").className).toContain("text-ok");
    expect(screen.queryByText("0 CUP")).not.toBeInTheDocument();
    expect(
      screen.getByText("Abonado 3 000 CUP de 3 000 CUP (100%)")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Registrar abono" })
    ).not.toBeInTheDocument();
    // Cerrada: tono neutro, ya no hay nada por cobrar.
    expect(screen.getByText("AP").className).toContain("bg-subtle");
  });

  it("cancelada: lo dice, sin pendiente ni abono", () => {
    render(
      <DebtCardWidget debt={debtCard({ status: "CANCELLED", nextDueAt: null })} />
    );
    expect(screen.getByText("Cancelada")).toBeInTheDocument();
    expect(screen.queryByText("2 000 CUP")).not.toBeInTheDocument();
    expect(screen.queryByText("Saldada")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Registrar abono" })
    ).not.toBeInTheDocument();
  });

  it("si la deuda ya no existe manda a «Personalizar Inicio»", () => {
    render(<DebtCardWidget debt={undefined} />);
    expect(screen.getByText("Deuda no disponible")).toBeInTheDocument();
    expect(screen.getByText(/«Personalizar Inicio»/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("loadDebtCards", () => {
  it("una consulta para todas las tarjetas, acotada al usuario", async () => {
    mocks.debtFindMany.mockResolvedValue([]);

    expect(await loadDebtCards("u1", ["d1", "d2", "d1"])).toEqual(new Map());

    expect(mocks.debtFindMany).toHaveBeenCalledTimes(1);
    const args = mocks.debtFindMany.mock.calls[0][0];
    // Sin filtro de estado: una deuda saldada también resuelve.
    expect(args.where).toEqual({ userId: "u1", id: { in: ["d1", "d2"] } });
    // La misma consulta que las listas de /deudas.
    expect(args.include).toBe(DEBT_CARD_INCLUDE);
  });

  it("mapea como las listas: avance y próxima cuota", async () => {
    const row = (over: Record<string, unknown>) => ({
      id: "d1",
      direction: "RECEIVABLE",
      status: "OPEN",
      description: "Préstamo",
      totalMinor: 3000,
      currencyId: "cup",
      contact: { id: "ana", name: "Ana" },
      currency: { id: "cup", code: "CUP", decimalPlaces: 0 },
      payments: [{ amountMinor: 700 }, { amountMinor: 300 }],
      plans: [
        { installments: [{ dueAt: inDays(9), status: "PENDING" }] },
        { installments: [{ dueAt: inDays(2), status: "PENDING" }] },
      ],
      ...over,
    });
    mocks.debtFindMany.mockResolvedValue([
      row({}),
      row({ id: "d2", status: "PAID", plans: [] }),
    ]);

    const cards = await loadDebtCards("u1", ["d1", "d2"]);

    expect(cards.get("d1")).toEqual({
      id: "d1",
      contactId: "ana",
      contactName: "Ana",
      description: "Préstamo",
      direction: "RECEIVABLE",
      status: "OPEN",
      currencyId: "cup",
      currency: { code: "CUP", decimalPlaces: 0 },
      totalMinor: 3000,
      paidMinor: 1000,
      remainingMinor: 2000,
      pct: 33,
      nextDueAt: inDays(2),
    });
    expect(cards.get("d2")).toMatchObject({ status: "PAID", nextDueAt: null });
    expect(cards.get("otra")).toBeUndefined();
  });
});

// ── Mensualidades ─────────────────────────────────────────────────────────

const plan = (over: Partial<ActivePlanOverview> = {}): ActivePlanOverview => {
  const next =
    over.next === undefined
      ? { id: "i1", dueAt: inDays(4), amountMinor: 1000 }
      : over.next;
  return {
    id: "p1",
    kind: "PAY",
    description: "Renta",
    active: true,
    amountMinor: 1000,
    frequency: "MONTHLY",
    currencyId: "cup",
    currency: CUP,
    contactId: "juan",
    contactName: "Juan",
    debtId: null,
    ...over,
    next,
    nextDueAt: next?.dueAt ?? null,
  };
};

const PLANS = [
  plan({ id: "p1" }),
  plan({
    id: "p2",
    description: "Internet",
    amountMinor: 600,
    frequency: "WEEKLY",
    contactId: null,
    contactName: null,
    next: { id: "i2", dueAt: inDays(-2), amountMinor: 600 },
  }),
  plan({
    id: "p3",
    kind: "COLLECT",
    description: "Alquiler local",
    amountMinor: 20_000,
    currencyId: "usd",
    currency: USD,
    contactName: "Marta",
    next: { id: "i3", dueAt: inDays(0), amountMinor: 20_000 },
  }),
  // Sin cuota pendiente: cuenta en el total pero no en la lista.
  plan({ id: "p4", description: "Gimnasio", amountMinor: 300, next: null }),
];

async function renderPlansSummary(over: Partial<DashboardWidget> = {}) {
  return render(
    await PlansSummaryWidget({
      userId: "u1",
      widget: widget({ type: "plansSummary", ...over }),
    })
  );
}

describe("PlansSummaryWidget", () => {
  it("titula «Mensualidades» (nunca «Próximos vencimientos»)", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    const { container } = await renderPlansSummary();

    expect(mocks.activePlansOverview).toHaveBeenCalledExactlyOnceWith("u1");
    expect(container.querySelectorAll("section")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 2, name: "Mensualidades" })
    ).toBeInTheDocument();
    expect(screen.getByText("4 activas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/mensualidades"
    );
    expectNoReservedHeading();
  });

  it("suma el compromiso mensual por moneda, separando pago y cobro", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    await renderPlansSummary({ rows: 0 });

    // 1 000 + 300 mensuales + 600 semanales (×52/12 = 2 600) = 3 900 CUP.
    expect(screen.getByText("Pago al mes").parentElement!).toHaveTextContent(
      "3 900 CUP"
    );
    expect(screen.getByText("Cobro al mes").parentElement!).toHaveTextContent(
      "200 USD"
    );
    expect(screen.getAllByRole("link")).toHaveLength(1); // «Ver todas»
  });

  it("lista las próximas por urgencia, cada una UN enlace", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    await renderPlansSummary({ rows: 5 });

    // Vencida, hoy, en 4 días; la que no tiene cuota pendiente no sale.
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    ).toEqual([
      "/mensualidades",
      "/mensualidades/p2",
      "/mensualidades/p3",
      "/mensualidades/p1",
    ]);

    const row = screen.getByRole("link", { name: /Renta/ });
    expect(row).toHaveTextContent("Juan");
    expect(row).toHaveTextContent("1 000 CUP");
    expect(within(row).getByText("En 4 días")).toBeInTheDocument();
  });

  it("sin contacto lo dice, y la vencida va en rojo", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    await renderPlansSummary({ rows: 5 });

    const overdue = screen.getByRole("link", { name: /Internet/ });
    expect(overdue).toHaveTextContent("Sin contacto");
    expect(
      within(overdue).getByText("Vencida hace 2 días").className
    ).toContain("bg-danger-bg");
    expect(overdue.querySelector("svg")!.parentElement!.className).toContain(
      "bg-danger-bg"
    );
    // Al día: el tono sigue al tipo (cobro en verde, pago en acento).
    const tile = (name: RegExp) =>
      screen.getByRole("link", { name }).querySelector("svg")!.parentElement!;
    expect(tile(/Alquiler local/).className).toContain("bg-ok-bg");
    expect(tile(/Renta/).className).toContain("bg-chip");
  });

  it("sin filtro, cada fila dice si es pago o cobro en texto", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    await renderPlansSummary({ rows: 5 });

    expect(screen.getByRole("link", { name: /Renta/ })).toHaveTextContent(
      "Pago · Juan"
    );
    expect(screen.getByRole("link", { name: /Internet/ })).toHaveTextContent(
      "Pago · Sin contacto"
    );
    expect(
      screen.getByRole("link", { name: /Alquiler local/ })
    ).toHaveTextContent(/Cobro · /);

    // Filtrada ya lo dice el propio gadget: la fila no lo repite.
    cleanup();
    await renderPlansSummary({ planKind: "pay", rows: 5 });
    expect(screen.getByRole("link", { name: /Renta/ })).not.toHaveTextContent(
      "Pago ·"
    );
  });

  it("recorta a las N filas pedidas", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    await renderPlansSummary({ rows: 3 });
    expect(screen.getAllByRole("link")).toHaveLength(4);

    cleanup();
    await renderPlansSummary(); // por defecto, 3
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("filtrada solo cuenta ese tipo y enlaza a la lista filtrada", async () => {
    mocks.activePlansOverview.mockResolvedValue(PLANS);
    await renderPlansSummary({ planKind: "collect", rows: 5 });

    expect(screen.getByText("1 activa")).toBeInTheDocument();
    expect(screen.queryByText("Pago al mes")).not.toBeInTheDocument();
    expect(screen.getByText("Cobro al mes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/mensualidades?tipo=cobrar"
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);

    cleanup();
    await renderPlansSummary({ planKind: "pay", rows: 0 });
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/mensualidades?tipo=pagar"
    );
    expect(screen.queryByText("Cobro al mes")).not.toBeInTheDocument();
  });

  it("sin mensualidades pinta el marcador de posición", async () => {
    mocks.activePlansOverview.mockResolvedValue([]);
    await renderPlansSummary();

    expect(screen.getByText("Sin mensualidades activas")).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Nueva mensualidad" })
    ).toHaveAttribute("href", "/mensualidades#panel=nueva-mensualidad");
  });

  it("solo cuotas únicas sin pendiente: ni totales ni filas, pero no rompe", async () => {
    mocks.activePlansOverview.mockResolvedValue([
      plan({ frequency: "ONCE", next: null }),
    ]);
    await renderPlansSummary();
    expect(
      screen.getByText("Sin cuotas pendientes por ahora.")
    ).toBeInTheDocument();
  });
});

const planCard = (over: Partial<PlanCardData> = {}): PlanCardData => {
  const next =
    over.next === undefined
      ? { id: "i1", dueAt: inDays(4), amountMinor: 1000 }
      : over.next;
  return {
    id: "p1",
    description: "Renta",
    kind: "PAY",
    frequency: "MONTHLY",
    active: true,
    currencyId: "cup",
    amountMinor: 1000,
    currency: CUP,
    contactName: "Juan",
    settleAccountId: null,
    debtRemainingMinor: null,
    paidCount: 3,
    overdue: false,
    ...over,
    next,
    nextDueAt: next?.dueAt ?? null,
  };
};

describe("PlanCardWidget", () => {
  it("activa: descripción, tipo · frecuencia · contacto, cuota y vencimiento", () => {
    const { container } = render(<PlanCardWidget plan={planCard()} />);

    expect(screen.getByRole("link", { name: "Renta" })).toHaveAttribute(
      "href",
      "/mensualidades/p1"
    );
    expect(screen.getByText("Pago · Mensual · Juan")).toBeInTheDocument();
    expect(screen.getByText("1 000 CUP")).toBeInTheDocument();
    expect(screen.getByText("Próxima cuota · 20 dic 2026")).toBeInTheDocument();
    expect(screen.getByText("En 4 días")).toBeInTheDocument();
    expect(screen.getByText("3 saldadas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pagar" })).toHaveAttribute(
      "href",
      "/mensualidades/p1"
    );
    expect(screen.queryByText("Finalizada")).not.toBeInTheDocument();
    expect(container.querySelectorAll("section")).toHaveLength(1);
    // Solo lectura: nada de formularios de saldar dentro del gadget.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("de cobro: «Cobrar», sin contacto y en singular", () => {
    render(
      <PlanCardWidget
        plan={planCard({ kind: "COLLECT", contactName: null, paidCount: 1 })}
      />
    );
    expect(
      screen.getByText("Cobro · Mensual · Sin contacto")
    ).toBeInTheDocument();
    expect(screen.getByText("1 saldada")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cobrar" })).toBeInTheDocument();
  });

  it("vencida: tesela y badge en rojo", () => {
    const { container } = render(
      <PlanCardWidget
        plan={planCard({
          next: { id: "i1", dueAt: inDays(-1), amountMinor: 1000 },
          overdue: true,
        })}
      />
    );
    expect(screen.getByText("Vencida ayer").className).toContain(
      "bg-danger-bg"
    );
    expect(
      container.querySelector("svg")!.parentElement!.className
    ).toContain("bg-danger-bg");
  });

  it("finalizada: badge neutro, sin próxima cuota ni acción", () => {
    const { container } = render(
      <PlanCardWidget plan={planCard({ active: false, next: null })} />
    );
    expect(screen.getByText("Finalizada").className).toContain("bg-subtle");
    expect(screen.queryByText(/Próxima cuota/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sin cuota pendiente")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Pagar" })).not.toBeInTheDocument();
    expect(screen.getByText("3 saldadas")).toBeInTheDocument();
    expect(
      container.querySelector("svg")!.parentElement!.className
    ).toContain("bg-subtle");
  });

  it("activa sin cuota pendiente: lo dice y no ofrece pagar", () => {
    render(<PlanCardWidget plan={planCard({ next: null, paidCount: 0 })} />);
    expect(screen.getByText("Sin cuota pendiente")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Pagar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/saldada/)).not.toBeInTheDocument();
  });

  it("si la mensualidad ya no existe manda a «Personalizar Inicio»", () => {
    render(<PlanCardWidget plan={undefined} />);
    expect(screen.getByText("Mensualidad no disponible")).toBeInTheDocument();
    expect(screen.getByText(/«Personalizar Inicio»/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("loadPlanCards", () => {
  it("una consulta para todas las tarjetas, acotada al usuario", async () => {
    mocks.planFindMany.mockResolvedValue([]);

    expect(await loadPlanCards("u1", ["p1", "p1", "p2"])).toEqual(new Map());

    expect(mocks.planFindMany).toHaveBeenCalledTimes(1);
    const args = mocks.planFindMany.mock.calls[0][0];
    // Sin filtro de `active`: una mensualidad finalizada también resuelve.
    expect(args.where).toEqual({ userId: "u1", id: { in: ["p1", "p2"] } });
    // La misma consulta que las listas de /mensualidades.
    expect(args.include).toBe(PLAN_CARD_INCLUDE);
  });

  it("resuelve contacto efectivo, saldadas, vencida y próxima cuota", async () => {
    const row = (over: Record<string, unknown>) => ({
      id: "p1",
      kind: "PAY",
      description: "Renta",
      amountMinor: 1000,
      frequency: "MONTHLY",
      active: true,
      currencyId: "cup",
      accountId: null,
      currency: { id: "cup", code: "CUP", decimalPlaces: 0 },
      contact: null,
      debt: {
        id: "d1",
        totalMinor: 5000,
        accountId: "acc1",
        contact: { id: "ana", name: "Ana" },
        payments: [{ amountMinor: 2000 }],
      },
      // Como las entrega PLAN_CARD_INCLUDE: solo la próxima pendiente y el
      // conteo de saldadas.
      installments: [
        { id: "i2", dueAt: inDays(4), amountMinor: 900, status: "PENDING" },
      ],
      _count: { installments: 2 },
      ...over,
    });
    mocks.planFindMany.mockResolvedValue([
      row({}),
      row({
        id: "p2",
        active: false,
        debt: null,
        contact: { id: "juan", name: "Juan" },
        installments: [
          { id: "i9", dueAt: inDays(-3), amountMinor: 900, status: "PENDING" },
        ],
      }),
    ]);

    const cards = await loadPlanCards("u1", ["p1", "p2"]);

    expect(cards.get("p1")).toMatchObject({
      id: "p1",
      description: "Renta",
      active: true,
      currency: { code: "CUP", decimalPlaces: 0 },
      // Sin contacto propio hereda el de su deuda.
      contactName: "Ana",
      paidCount: 2,
      overdue: false,
      next: { id: "i2", dueAt: inDays(4), amountMinor: 900 },
    });
    // Finalizada: sigue resolviendo (la tarjeta lo dice) con su contacto.
    expect(cards.get("p2")).toMatchObject({
      contactName: "Juan",
      active: false,
      overdue: true,
    });
  });
});
