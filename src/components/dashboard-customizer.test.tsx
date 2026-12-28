import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
  MAX_WIDGETS,
  defaultDashboardPrefs,
  type DashboardPrefs,
  type DashboardWidget,
} from "@/lib/dashboard-prefs";

const mocks = vi.hoisted(() => ({
  saveDashboardPrefs: vi.fn(),
  refresh: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/dashboard-actions", () => ({
  saveDashboardPrefs: mocks.saveDashboardPrefs,
}));
// El drawer real (vaul + matchMedia) no existe en jsdom y no es lo que se
// prueba aquí: se sustituye por un diálogo plano que respeta `open`.
vi.mock("@/components/form-drawer", () => ({
  FormDrawer: ({
    open,
    onClose,
    title,
    busy,
    children,
  }: {
    open: boolean;
    onClose: () => void;
    title: string;
    busy?: boolean;
    children: React.ReactNode;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {/* Como el real: mientras está ocupado no se puede cerrar. */}
        <button type="button" disabled={busy} onClick={onClose}>
          Cerrar
        </button>
        {children}
      </div>
    ) : null,
  FormDrawerBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  FormDrawerFooter: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import {
  DashboardCustomizer,
  type CustomizerDebt,
  type CustomizerPlan,
} from "./dashboard-customizer";

// jsdom no trae estas APIs y el listado de Radix Select las usa al abrirse.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ACCOUNTS = [
  { id: "a1", name: "Efectivo", type: "CASH", currencyCode: "CUP" },
  { id: "a2", name: "Caja", type: "CASH_BOX", currencyCode: "CUP" },
];
const CURRENCIES = [
  { id: "cup", code: "CUP" },
  { id: "usd", code: "USD" },
];
const DEBTS: CustomizerDebt[] = [
  { id: "d1", label: "Ana Pérez · Préstamo moto", contactName: "Ana Pérez" },
  { id: "d2", label: "Luis · Venta", contactName: "Luis" },
];
const PLANS: CustomizerPlan[] = [
  { id: "p1", label: "Renta · Juan", description: "Renta" },
];

const prefsWith = (widgets: DashboardWidget[] = []): DashboardPrefs => ({
  ...defaultDashboardPrefs(),
  widgets,
});

function customizer(
  props: Partial<React.ComponentProps<typeof DashboardCustomizer>> = {}
) {
  return (
    <DashboardCustomizer
      prefs={prefsWith()}
      accounts={ACCOUNTS}
      currencies={CURRENCIES}
      debts={DEBTS}
      plans={PLANS}
      eltoque
      {...props}
    />
  );
}

/** Monta el personalizador y abre su drawer. */
function open(
  props: Partial<React.ComponentProps<typeof DashboardCustomizer>> = {}
) {
  const view = render(customizer(props));
  fireEvent.click(screen.getByRole("button", { name: "Personalizar Inicio" }));
  return { ...view, sheet: screen.getByRole("dialog") };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
// «Guardar» o, mientras se envía, «Guardando…».
const saveButton = () => button(/^Guarda/);

/** Abre un selector por su rótulo y elige una opción con el teclado. */
async function choose(label: string, option: string | RegExp) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: label }), {
    key: "Enter",
  });
  fireEvent.keyDown(await screen.findByRole("option", { name: option }), {
    key: "Enter",
  });
}

describe("DashboardCustomizer: secciones", () => {
  it("las rotula con el encabezado que pinta Inicio", () => {
    const { sheet } = open();
    expect(sheet).toHaveAccessibleName("Personalizar Inicio");
    for (const name of [
      "Accesos rápidos",
      "Panel",
      "Ingresos vs gastos",
      "Top gastos del mes",
      "Próximos vencimientos",
      "Cuentas",
    ]) {
      expect(button(`Ocultar ${name}`)).toBeInTheDocument();
    }
    expect(screen.queryByText("Próximas cuotas")).not.toBeInTheDocument();
    expect(screen.queryByText("Panel de gadgets")).not.toBeInTheDocument();
  });

  it("una sección oculta lo dice con texto, sin atenuar la fila con opacidad", () => {
    open();
    fireEvent.click(button("Ocultar Cuentas"));

    const row = button("Mostrar Cuentas").parentElement!;
    expect(within(row).getByText("Oculta")).toBeInTheDocument();
    for (const node of [row, ...row.querySelectorAll("div")]) {
      expect(node.className).not.toMatch(/(^|\s)opacity-/);
    }
  });

  it("avisa de las secciones que hoy no tienen datos", () => {
    open({ emptySections: ["widgetPanel", "upcomingInstallments"] });
    expect(screen.getAllByText("Sin datos por ahora")).toHaveLength(2);
    expect(
      within(button("Ocultar Panel").parentElement!).getByText(
        "Sin datos por ahora"
      )
    ).toBeInTheDocument();
  });

  it("los controles de fila son de 44 px en táctil y compactos con ratón", () => {
    open();
    for (const control of [
      button("Ocultar Panel"),
      button("Subir Panel"),
      button("Bajar Panel"),
    ]) {
      expect(control.className.split(/\s+/)).toEqual(
        expect.arrayContaining(["size-11", "dense:size-9"])
      );
    }
    expect(button("Subir Accesos rápidos")).toBeDisabled();
    expect(button("Bajar Cuentas")).toBeDisabled();
  });

  it("subir y bajar cambian el orden que se guarda", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open();
    fireEvent.click(button("Subir Cuentas"));
    fireEvent.click(saveButton());

    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    const saved = mocks.saveDashboardPrefs.mock.calls[0][0] as DashboardPrefs;
    expect(saved.sections.map((section) => section.key).slice(-2)).toEqual([
      "accounts",
      "upcomingInstallments",
    ]);
  });
});

describe("DashboardCustomizer: cuentas visibles", () => {
  it("cada cuenta es una casilla que expone su estado", () => {
    open();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((box) => box.textContent)).toEqual([
      "Efectivo · CUP",
      "Caja · CUP",
    ]);
    for (const box of boxes) expect(box).toBeChecked();
    expect(button("Marcar todas")).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: "Caja · CUP" }));
    expect(screen.getByRole("checkbox", { name: "Caja · CUP" })).not.toBeChecked();
    expect(button("Marcar todas")).toBeEnabled();
  });

  it("guarda la lista explícita, y null cuando vuelven a estar todas", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Caja · CUP" }));
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mocks.saveDashboardPrefs).toHaveBeenCalledWith(
        expect.objectContaining({ accountIds: ["a1"] })
      )
    );

    cleanup();
    mocks.saveDashboardPrefs.mockClear();
    open({ prefs: { ...prefsWith(), accountIds: ["a1"] } });
    fireEvent.click(button("Marcar todas"));
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mocks.saveDashboardPrefs).toHaveBeenCalledWith(
        expect.objectContaining({ accountIds: null })
      )
    );
  });
});

describe("DashboardCustomizer: añadir gadgets", () => {
  it("ofrece los cuatro gadgets de compromisos y cuenta los que hay", () => {
    open();
    for (const name of [
      "Resumen de deudas",
      "Tarjeta de deuda",
      "Resumen de mensualidades",
      "Tarjeta de mensualidad",
    ]) {
      expect(button(name)).toBeEnabled();
    }
    expect(screen.getByText(`0 / ${MAX_WIDGETS}`)).toBeInTheDocument();
  });

  it("sin nada que elegir desactiva el botón y dice por qué", () => {
    open({
      accounts: [],
      currencies: [CURRENCIES[0]],
      // Una deuda ya cerrada no cuenta: no se ofrece para un gadget nuevo.
      debts: [{ ...DEBTS[0], closed: true }],
      plans: [],
    });

    expect(button(/Tarjeta de deuda/)).toBeDisabled();
    expect(button(/Tarjeta de deuda/)).toHaveTextContent("Sin deudas abiertas");
    expect(button(/Tarjeta de mensualidad/)).toBeDisabled();
    expect(button(/Tarjeta de mensualidad/)).toHaveTextContent(
      "Sin mensualidades activas"
    );
    expect(button(/Tarjeta de cuenta/)).toHaveTextContent("Sin cuentas");
    expect(button(/Tasa de cambio/)).toHaveTextContent(
      "Hacen falta dos monedas"
    );
    // Los resúmenes no dependen de que haya deudas o mensualidades.
    expect(button("Resumen de deudas")).toBeEnabled();
    expect(button("Resumen de mensualidades")).toBeEnabled();
  });

  it("al llegar al límite ya no ofrece añadir", () => {
    open({
      prefs: prefsWith(
        Array.from({ length: MAX_WIDGETS }, (_, i) => ({
          id: `w${i}`,
          type: "currencyTotals" as const,
          size: "md" as const,
        }))
      ),
    });
    expect(
      screen.getByText(`${MAX_WIDGETS} / ${MAX_WIDGETS}`)
    ).toBeInTheDocument();
    expect(screen.getByText(/Límite de 12 gadgets alcanzado/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Resumen de deudas" })
    ).not.toBeInTheDocument();
  });

  it("resumen de deudas: campos con rótulo, aviso junto a «Guardar» y alta", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open();
    fireEvent.click(button("Resumen de deudas"));

    // Cada selector se llama como su rótulo visible.
    expect(screen.getByRole("combobox", { name: "Deudas" })).toHaveTextContent(
      "Ambas"
    );
    expect(screen.getByRole("combobox", { name: "Lista" })).toHaveTextContent(
      "3 deudas"
    );
    expect(screen.getByRole("combobox", { name: "Tamaño" })).toHaveTextContent(
      "Mediano"
    );

    // Con un gadget a medio configurar «Guardar» no actúa, y se dice por qué.
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveAccessibleDescription(
      /Añade o cancela el gadget/
    );

    await choose("Deudas", "Me deben");
    await choose("Lista", "5 deudas");
    fireEvent.click(button("Añadir"));

    expect(button("Editar Deudas · Me deben")).toBeInTheDocument();
    expect(screen.getByText(`1 / ${MAX_WIDGETS}`)).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
    expect(screen.queryByText(/Añade o cancela/)).not.toBeInTheDocument();

    fireEvent.click(saveButton());
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    const saved = mocks.saveDashboardPrefs.mock.calls[0][0] as DashboardPrefs;
    expect(saved.widgets).toEqual([
      {
        id: expect.any(String),
        type: "debtsSummary",
        size: "md",
        debtDirection: "receivable",
        rows: 5,
      },
    ]);
    expect(mocks.showToast).toHaveBeenCalledWith("Inicio actualizado");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("resumen de mensualidades: tipo y «solo totales»", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open();
    fireEvent.click(button("Resumen de mensualidades"));
    await choose("Mensualidades", "Que pago");
    await choose("Lista", "Solo totales");
    fireEvent.click(button("Añadir"));

    expect(button("Editar Mensualidades · Que pago")).toBeInTheDocument();
    fireEvent.click(saveButton());
    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    expect(mocks.saveDashboardPrefs.mock.calls[0][0].widgets[0]).toMatchObject({
      type: "plansSummary",
      planKind: "pay",
      rows: 0,
    });
  });

  it("tarjeta de deuda: elige entre las abiertas", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open();
    fireEvent.click(button("Tarjeta de deuda"));

    expect(screen.getByRole("combobox", { name: "Deuda" })).toHaveTextContent(
      "Ana Pérez · Préstamo moto"
    );
    await choose("Deuda", "Luis · Venta");
    fireEvent.click(button("Añadir"));

    expect(button("Editar Deuda · Luis")).toBeInTheDocument();
    fireEvent.click(saveButton());
    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    expect(mocks.saveDashboardPrefs.mock.calls[0][0].widgets[0]).toMatchObject({
      type: "debtCard",
      size: "sm",
      debtId: "d2",
    });
  });

  it("tarjeta de mensualidad: elige entre las activas", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open();
    fireEvent.click(button("Tarjeta de mensualidad"));
    expect(
      screen.getByRole("combobox", { name: "Mensualidad" })
    ).toHaveTextContent("Renta · Juan");
    fireEvent.click(button("Añadir"));

    expect(button("Editar Mensualidad · Renta")).toBeInTheDocument();
    fireEvent.click(saveButton());
    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    expect(mocks.saveDashboardPrefs.mock.calls[0][0].widgets[0]).toMatchObject({
      type: "planCard",
      planId: "p1",
    });
  });

  it("cancelar el alta no añade nada y devuelve los botones", () => {
    open();
    fireEvent.click(button("Tarjeta de deuda"));
    fireEvent.click(button("Cancelar"));
    expect(screen.getByText(`0 / ${MAX_WIDGETS}`)).toBeInTheDocument();
    expect(button("Tarjeta de deuda")).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("los campos de un gadget que ya existía conservan su rótulo", () => {
    open();
    fireEvent.click(button("Resumen de ingresos"));
    for (const label of ["Cuenta", "Estilo", "Gráfico", "Empieza en", "Tamaño"]) {
      expect(screen.getByRole("combobox", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByLabelText("Título (opcional)")).toHaveAttribute(
      "maxlength",
      "40"
    );
    expect(
      screen.getByRole("checkbox", { name: "Pie: neto" })
    ).toBeChecked();
  });
});

describe("DashboardCustomizer: editar y ordenar gadgets", () => {
  const widgets: DashboardWidget[] = [
    { id: "w1", type: "debtCard", size: "sm", debtId: "d1" },
    { id: "w2", type: "plansSummary", size: "md", planKind: "collect", rows: 3 },
    { id: "w3", type: "planCard", size: "sm", planId: "borrado" },
  ];

  it("rotula cada gadget; lo que ya no existe sale «no disponible»", () => {
    open({ prefs: prefsWith(widgets) });
    expect(button("Editar Deuda · Ana Pérez")).toHaveTextContent(
      "Tamaño pequeño"
    );
    expect(button("Editar Mensualidades · Que cobro")).toBeInTheDocument();
    expect(button("Editar Mensualidad · no disponible")).toBeInTheDocument();
    expect(screen.getByText(`3 / ${MAX_WIDGETS}`)).toBeInTheDocument();
  });

  it("una deuda ya saldada conserva su nombre pero no se ofrece de nuevo", () => {
    open({
      prefs: prefsWith(widgets),
      debts: [{ ...DEBTS[0], closed: true }, DEBTS[1]],
    });
    fireEvent.click(button("Editar Deuda · Ana Pérez"));
    expect(screen.getByRole("combobox", { name: "Deuda" })).toHaveTextContent(
      "Ana Pérez · Préstamo moto (cerrada)"
    );
  });

  it("el formulario se abre junto al gadget que se edita", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open({ prefs: prefsWith(widgets) });

    const trigger = button("Editar Mensualidades · Que cobro");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    // Dentro del mismo elemento de la lista, no en un bloque aparte.
    const item = trigger.parentElement!.parentElement!;
    const kind = within(item).getByRole("combobox", { name: "Mensualidades" });
    expect(kind).toHaveTextContent("Que cobro");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveAccessibleDescription(
      /Aplica o cancela los cambios/
    );

    await choose("Mensualidades", "Todas");
    await choose("Tamaño", "Grande");
    fireEvent.click(button("Aplicar"));

    expect(button("Editar Mensualidades · Todas")).toHaveTextContent(
      "Tamaño grande"
    );
    fireEvent.click(saveButton());
    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    expect(mocks.saveDashboardPrefs.mock.calls[0][0].widgets).toEqual([
      widgets[0],
      { id: "w2", type: "plansSummary", size: "lg", planKind: "all", rows: 3 },
      widgets[2],
    ]);
  });

  it("volver a pulsar el gadget cierra su formulario sin cambios", () => {
    open({ prefs: prefsWith(widgets) });
    fireEvent.click(button("Editar Deuda · Ana Pérez"));
    expect(screen.getByRole("combobox", { name: "Deuda" })).toBeInTheDocument();
    fireEvent.click(button("Editar Deuda · Ana Pérez"));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("mover y eliminar cambian lo que se guarda", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open({ prefs: prefsWith(widgets) });

    fireEvent.click(button("Bajar Deuda · Ana Pérez"));
    fireEvent.click(button("Eliminar Mensualidad · no disponible"));
    expect(screen.getByText(`2 / ${MAX_WIDGETS}`)).toBeInTheDocument();

    fireEvent.click(saveButton());
    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    expect(
      (mocks.saveDashboardPrefs.mock.calls[0][0] as DashboardPrefs).widgets.map(
        (widget) => widget.id
      )
    ).toEqual(["w2", "w1"]);
  });

  it("eliminar el gadget que se está editando cancela la edición", () => {
    open({ prefs: prefsWith(widgets) });
    fireEvent.click(button("Editar Deuda · Ana Pérez"));
    fireEvent.click(button("Eliminar Deuda · Ana Pérez"));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });
});

describe("DashboardCustomizer: guardar", () => {
  it("mientras guarda el botón queda desactivado (sin doble envío)", async () => {
    let finish: (value: { success: true; data: undefined }) => void = () => {};
    mocks.saveDashboardPrefs.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    open();
    fireEvent.click(saveButton());
    fireEvent.click(saveButton());

    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveTextContent("Guardando…");
    expect(mocks.saveDashboardPrefs).toHaveBeenCalledTimes(1);

    finish({ success: true, data: undefined });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
  });

  it("un rechazo del servidor se muestra como alerta y deja reintentar", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({
      success: false,
      error: "Preferencias inválidas",
    });
    open();
    fireEvent.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Preferencias inválidas"
    );
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveTextContent("Guardar");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("sin red no se queda en «Guardando…»: avisa y deja reintentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.saveDashboardPrefs.mockRejectedValue(new TypeError("Failed to fetch"));
    open();
    fireEvent.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_ERROR);
    expect(saveButton()).toBeEnabled();
  });

  it("al reabrir parte de lo guardado, sin el error ni los cambios anteriores", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({
      success: false,
      error: "Preferencias inválidas",
    });
    open();
    fireEvent.click(button("Ocultar Cuentas"));
    fireEvent.click(saveButton());
    await screen.findByRole("alert");

    fireEvent.click(button("Cerrar"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    fireEvent.click(button("Personalizar Inicio"));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(button("Ocultar Cuentas")).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("«Restablecer» vuelve a los valores por defecto (y se guardan así)", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true, data: undefined });
    open({
      prefs: {
        ...prefsWith([{ id: "w1", type: "debtsSummary", size: "md" }]),
        accountIds: ["a1"],
      },
    });
    fireEvent.click(button("Restablecer"));
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(mocks.saveDashboardPrefs).toHaveBeenCalledWith(
        defaultDashboardPrefs()
      )
    );
  });
});

describe("DashboardCustomizer: tasas de elTOQUE", () => {
  const check = (name: string) => screen.getByRole("checkbox", { name });

  it("se eligen las tasas y se guardan en el orden del catálogo", async () => {
    mocks.saveDashboardPrefs.mockResolvedValue({ success: true });
    open();
    fireEvent.click(button("Tasas elTOQUE"));
    expect(check("USD · Dólar")).toBeChecked();
    fireEvent.click(check("BTC · Bitcoin"));
    fireEvent.click(check("Zelle · Pago en USD"));
    fireEvent.click(check("EUR · Euro"));
    fireEvent.click(button("Añadir"));
    fireEvent.click(saveButton());

    await waitFor(() => expect(mocks.saveDashboardPrefs).toHaveBeenCalled());
    expect(mocks.saveDashboardPrefs.mock.calls[0][0].widgets).toEqual([
      expect.objectContaining({
        type: "eltoqueRates",
        rateCodes: ["USD", "CLA", "ZELLE", "BTC"],
      }),
    ]);
  });

  it("sin ninguna tasa no se puede añadir", () => {
    open();
    fireEvent.click(button("Tasas elTOQUE"));
    for (const name of ["USD · Dólar", "EUR · Euro", "Clásica · Tarjeta en USD"]) {
      fireEvent.click(check(name));
    }
    expect(screen.getByText("Elige al menos una tasa.")).toBeInTheDocument();
    expect(button("Añadir")).toBeDisabled();
  });

  it("sin Clave API en el servidor el botón explica por qué no se puede", () => {
    open({ eltoque: false });
    expect(button(/Tasas elTOQUE/)).toBeDisabled();
    expect(button(/Tasas elTOQUE/)).toHaveTextContent(
      "Sin configurar en el servidor"
    );
  });
});
