import { describe, expect, it } from "vitest";
import {
  DASHBOARD_SECTIONS,
  DEFAULT_WIDGET_SIZE,
  MAX_WIDGETS,
  WIDGET_TYPES,
  WIDGET_TYPE_LABELS,
  defaultDashboardPrefs,
  defaultWidgetDraft,
  normalizeDashboardPrefs,
  parseDashboardPrefs,
  serializeDashboardPrefs,
  widgetDraftIssue,
  widgetLabel,
  widgetTypeBlocker,
  type DashboardWidget,
  type WidgetNames,
  type WidgetOptions,
} from "./dashboard-prefs";

describe("defaultDashboardPrefs", () => {
  it("incluye todas las secciones visibles en orden canónico, sin gadgets", () => {
    const prefs = defaultDashboardPrefs();
    expect(prefs.sections.map((s) => s.key)).toEqual(
      DASHBOARD_SECTIONS.map((s) => s.key)
    );
    expect(prefs.sections.every((s) => s.visible)).toBe(true);
    expect(prefs.widgets).toEqual([]);
    expect(prefs.accountIds).toBeNull();
  });

  it("incluye el panel de gadgets como sección fija", () => {
    expect(
      defaultDashboardPrefs().sections.some((s) => s.key === "widgetPanel")
    ).toBe(true);
  });

  it("rotula cada sección con el encabezado que pinta Inicio", () => {
    const labels = Object.fromEntries(
      DASHBOARD_SECTIONS.map((section) => [section.key, section.label])
    );
    // bento-panel.tsx y upcoming-installments.tsx: mismos textos.
    expect(labels.widgetPanel).toBe("Panel");
    expect(labels.upcomingInstallments).toBe("Próximos vencimientos");
    expect(labels.accounts).toBe("Cuentas");
  });
});

describe("catálogo de gadgets", () => {
  it("cada tipo tiene rótulo y tamaño por defecto", () => {
    expect(Object.keys(WIDGET_TYPE_LABELS)).toEqual([...WIDGET_TYPES]);
    expect(Object.keys(DEFAULT_WIDGET_SIZE).sort()).toEqual(
      [...WIDGET_TYPES].sort()
    );
  });

  it("los de compromisos van al final, resumen antes que tarjeta", () => {
    expect(Object.keys(WIDGET_TYPE_LABELS).slice(-4)).toEqual([
      "debtsSummary",
      "debtCard",
      "plansSummary",
      "planCard",
    ]);
    expect(WIDGET_TYPE_LABELS.debtsSummary).toBe("Resumen de deudas");
    expect(WIDGET_TYPE_LABELS.debtCard).toBe("Tarjeta de deuda");
    expect(WIDGET_TYPE_LABELS.plansSummary).toBe("Resumen de mensualidades");
    expect(WIDGET_TYPE_LABELS.planCard).toBe("Tarjeta de mensualidad");
  });
});

describe("normalizeDashboardPrefs", () => {
  it("respeta orden y visibilidad, y añade al final las secciones que falten", () => {
    const prefs = normalizeDashboardPrefs({
      sections: [
        { key: "accounts", visible: true },
        { key: "quickActions", visible: false },
      ],
    });
    expect(prefs.sections[0]).toEqual({ key: "accounts", visible: true });
    expect(prefs.sections[1]).toEqual({ key: "quickActions", visible: false });
    expect(prefs.sections).toHaveLength(DASHBOARD_SECTIONS.length);
    expect(prefs.sections.at(-1)?.visible).toBe(true);
  });

  it("acepta el formato v1 (solo sections) sin widgets ni accountIds", () => {
    const prefs = normalizeDashboardPrefs({
      sections: [{ key: "accounts", visible: false }],
    });
    expect(prefs.widgets).toEqual([]);
    expect(prefs.accountIds).toBeNull();
  });

  it("descarta claves desconocidas, duplicados y basura", () => {
    const prefs = normalizeDashboardPrefs({
      sections: [
        { key: "hacker", visible: false },
        { key: "accounts", visible: false },
        { key: "accounts", visible: true },
      ],
    });
    expect(prefs.sections.filter((s) => s.key === "accounts")).toEqual([
      { key: "accounts", visible: false },
    ]);
    expect(normalizeDashboardPrefs(null)).toEqual(defaultDashboardPrefs());
    expect(normalizeDashboardPrefs("x")).toEqual(defaultDashboardPrefs());
  });

  it("migra prefs v2: descarta claves widget:<id> sin perder los gadgets", () => {
    const prefs = normalizeDashboardPrefs({
      sections: [
        { key: "widget:w1", visible: false },
        { key: "accounts", visible: true },
      ],
      widgets: [{ id: "w1", type: "currencyTotals" }],
    });
    expect(prefs.sections.some((s) => s.key.startsWith("widget:"))).toBe(false);
    expect(prefs.widgets.map((w) => w.id)).toEqual(["w1"]);
  });

  it("normaliza gadgets con tamaño (default por tipo, inválido fuera)", () => {
    const prefs = normalizeDashboardPrefs({
      widgets: [
        { id: "w1", type: "accountCard", accountId: "a1", showMovements: true },
        { id: "w2", type: "currencyTotals", size: "lg" },
        { id: "w3", type: "ratePair", fromCurrencyId: "c1", toCurrencyId: "c2", size: "xxl" },
      ],
    });
    expect(prefs.widgets[0]).toEqual({
      id: "w1",
      type: "accountCard",
      size: "sm",
      accountId: "a1",
      showMovements: true,
      showDenominations: false,
    });
    expect(prefs.widgets[1].size).toBe("lg");
    expect(prefs.widgets[2].size).toBe("sm");
  });

  it("normaliza incomeCard: defaults, enums inválidos fuera y flags en false", () => {
    const prefs = normalizeDashboardPrefs({
      widgets: [
        { id: "w1", type: "incomeCard" },
        {
          id: "w2",
          type: "incomeCard",
          accountId: "a1",
          variant: "neon",
          metric: "net",
          defaultPeriod: "week",
          title: "Mi tarjeta",
          showTabs: false,
          showNet: false,
        },
      ],
    });
    expect(prefs.widgets[0]).toEqual({
      id: "w1",
      type: "incomeCard",
      size: "md",
      accountId: undefined,
      variant: "soft",
      metric: "income",
      defaultPeriod: "month",
      title: undefined,
      showTabs: true,
      showDelta: true,
      showIncome: true,
      showExpense: true,
      showNet: true,
    });
    expect(prefs.widgets[1]).toMatchObject({
      accountId: "a1",
      variant: "soft", // "neon" no existe → default
      metric: "net",
      defaultPeriod: "week",
      title: "Mi tarjeta",
      showTabs: false,
      showNet: false,
      showIncome: true,
    });
  });

  it("normaliza los resúmenes de deudas y mensualidades", () => {
    const prefs = normalizeDashboardPrefs({
      widgets: [
        { id: "d1", type: "debtsSummary" },
        {
          id: "d2",
          type: "debtsSummary",
          size: "lg",
          debtDirection: "payable",
          rows: 5,
          // Campos de otros tipos: no se cuelan en este.
          debtId: "x",
          planKind: "pay",
        },
        { id: "p1", type: "plansSummary" },
        { id: "p2", type: "plansSummary", planKind: "collect", rows: 0 },
      ],
    });
    expect(prefs.widgets).toEqual([
      { id: "d1", type: "debtsSummary", size: "md", debtDirection: "all", rows: 3 },
      { id: "d2", type: "debtsSummary", size: "lg", debtDirection: "payable", rows: 5 },
      { id: "p1", type: "plansSummary", size: "md", planKind: "all", rows: 3 },
      { id: "p2", type: "plansSummary", size: "md", planKind: "collect", rows: 0 },
    ]);
  });

  it("resúmenes: enum inválido → por defecto; filas solo 0, 3 o 5", () => {
    const rowsOf = (rows: unknown) =>
      normalizeDashboardPrefs({
        widgets: [{ id: "w", type: "debtsSummary", rows }],
      }).widgets[0].rows;
    expect(rowsOf(0)).toBe(0);
    expect(rowsOf(3)).toBe(3);
    expect(rowsOf(5)).toBe(5);
    for (const invalid of [1, 4, 10, -3, 3.5, "5", null, true]) {
      expect(rowsOf(invalid)).toBe(3);
    }

    const prefs = normalizeDashboardPrefs({
      widgets: [
        { id: "d", type: "debtsSummary", debtDirection: "RECEIVABLE" },
        { id: "p", type: "plansSummary", planKind: "todas" },
      ],
    });
    expect(prefs.widgets[0].debtDirection).toBe("all");
    expect(prefs.widgets[1].planKind).toBe("all");
  });

  it("normaliza las tarjetas de deuda y de mensualidad", () => {
    const prefs = normalizeDashboardPrefs({
      widgets: [
        { id: "d", type: "debtCard", debtId: "debt-1", rows: 5 },
        { id: "p", type: "planCard", planId: "plan-1", size: "md" },
      ],
    });
    expect(prefs.widgets).toEqual([
      { id: "d", type: "debtCard", size: "sm", debtId: "debt-1" },
      { id: "p", type: "planCard", size: "md", planId: "plan-1" },
    ]);
  });

  it("descarta gadgets inválidos", () => {
    const prefs = normalizeDashboardPrefs({
      widgets: [
        { id: "sin-cuenta", type: "accountCard" },
        { id: "mismo-par", type: "ratePair", fromCurrencyId: "c1", toCurrencyId: "c1" },
        { id: "tipo-raro", type: "hacker" },
        { id: "sin-deuda", type: "debtCard" },
        { id: "deuda-vacia", type: "debtCard", debtId: "" },
        { id: "deuda-numero", type: "debtCard", debtId: 7 },
        { id: "sin-plan", type: "planCard", debtId: "debt-1" },
        { id: "ok", type: "ratePair", fromCurrencyId: "c1", toCurrencyId: "c2" },
      ],
    });
    expect(prefs.widgets.map((w) => w.id)).toEqual(["ok"]);
  });

  it("es idempotente (el servicio normaliza dos veces)", () => {
    const once = normalizeDashboardPrefs({
      widgets: [
        { id: "a", type: "debtsSummary", debtDirection: "receivable", rows: 0 },
        { id: "b", type: "debtCard", debtId: "debt-1" },
        { id: "c", type: "plansSummary", planKind: "pay", rows: 5 },
        { id: "d", type: "planCard", planId: "plan-1" },
        { id: "e", type: "accountCard", accountId: "a1" },
      ],
    });
    expect(normalizeDashboardPrefs(once)).toEqual(once);
  });

  it(`no pasa de ${MAX_WIDGETS} gadgets`, () => {
    const widgets = Array.from({ length: MAX_WIDGETS + 3 }, (_, i) => ({
      id: `w${i}`,
      type: "debtsSummary",
    }));
    expect(normalizeDashboardPrefs({ widgets }).widgets).toHaveLength(
      MAX_WIDGETS
    );
  });

  it("normaliza accountIds: dedupe y null para 'todas'", () => {
    expect(
      normalizeDashboardPrefs({ accountIds: ["a", "b", "a"] }).accountIds
    ).toEqual(["a", "b"]);
    expect(normalizeDashboardPrefs({}).accountIds).toBeNull();
    expect(normalizeDashboardPrefs({ accountIds: [] }).accountIds).toEqual([]);
  });
});

describe("parseDashboardPrefs / serializeDashboardPrefs", () => {
  it("hace roundtrip", () => {
    const prefs = normalizeDashboardPrefs({
      sections: [{ key: "accounts", visible: false }],
      widgets: [
        { id: "w1", type: "currencyTotals" },
        { id: "w2", type: "incomeCard", variant: "dark", metric: "expense" },
        { id: "w3", type: "debtsSummary", debtDirection: "receivable", rows: 0 },
        { id: "w4", type: "debtCard", debtId: "debt-1" },
        { id: "w5", type: "plansSummary", planKind: "pay", rows: 5 },
        { id: "w6", type: "planCard", planId: "plan-1", size: "lg" },
      ],
      accountIds: ["a1"],
    });
    expect(prefs.widgets).toHaveLength(6);
    expect(parseDashboardPrefs(serializeDashboardPrefs(prefs))).toEqual(prefs);
  });

  it("null o JSON corrupto devuelven los valores por defecto", () => {
    expect(parseDashboardPrefs(null)).toEqual(defaultDashboardPrefs());
    expect(parseDashboardPrefs("{rota")).toEqual(defaultDashboardPrefs());
  });
});

// Lógica del personalizador («Personalizar Inicio»), sin React.
const OPTIONS: WidgetOptions = {
  accountIds: ["a1", "a2"],
  currencyIds: ["cup", "usd"],
  debtIds: ["debt-1"],
  planIds: ["plan-1"],
  eltoque: true,
};
const NOTHING: WidgetOptions = {
  accountIds: [],
  currencyIds: ["cup"],
  debtIds: [],
  planIds: [],
  eltoque: false,
};

describe("widgetTypeBlocker", () => {
  it("con algo que elegir, todos los tipos se pueden añadir", () => {
    for (const type of WIDGET_TYPES) {
      expect(widgetTypeBlocker(type, OPTIONS)).toBeNull();
    }
  });

  it("sin nada que elegir explica por qué no se puede", () => {
    expect(widgetTypeBlocker("accountCard", NOTHING)).toBe("Sin cuentas");
    expect(widgetTypeBlocker("ratePair", NOTHING)).toBe(
      "Hacen falta dos monedas"
    );
    expect(widgetTypeBlocker("debtCard", NOTHING)).toBe("Sin deudas abiertas");
    expect(widgetTypeBlocker("planCard", NOTHING)).toBe(
      "Sin mensualidades activas"
    );
    expect(widgetTypeBlocker("eltoqueRates", NOTHING)).toBe(
      "Sin configurar en el servidor"
    );
  });

  it("los resúmenes no dependen de que haya deudas o mensualidades", () => {
    expect(widgetTypeBlocker("debtsSummary", NOTHING)).toBeNull();
    expect(widgetTypeBlocker("plansSummary", NOTHING)).toBeNull();
    expect(widgetTypeBlocker("currencyTotals", NOTHING)).toBeNull();
  });
});

describe("defaultWidgetDraft", () => {
  it("cada tipo nace listo para añadirse y sobrevive a normalizar", () => {
    for (const type of WIDGET_TYPES) {
      const draft = defaultWidgetDraft(type, "nuevo", OPTIONS);
      expect(draft.size).toBe(DEFAULT_WIDGET_SIZE[type]);
      expect(widgetDraftIssue(draft)).toBeNull();
      expect(normalizeDashboardPrefs({ widgets: [draft] }).widgets).toEqual([
        // incomeCard guarda «todas las cuentas» y «sin título» como undefined.
        expect.objectContaining({ ...draft }),
      ]);
    }
  });

  it("preselecciona lo primero que hay para elegir", () => {
    expect(defaultWidgetDraft("accountCard", "w", OPTIONS).accountId).toBe("a1");
    expect(defaultWidgetDraft("ratePair", "w", OPTIONS)).toMatchObject({
      fromCurrencyId: "cup",
      toCurrencyId: "usd",
    });
    expect(defaultWidgetDraft("debtCard", "w", OPTIONS).debtId).toBe("debt-1");
    expect(defaultWidgetDraft("planCard", "w", OPTIONS).planId).toBe("plan-1");
    expect(defaultWidgetDraft("debtsSummary", "w", OPTIONS)).toMatchObject({
      debtDirection: "all",
      rows: 3,
    });
    expect(defaultWidgetDraft("plansSummary", "w", OPTIONS)).toMatchObject({
      planKind: "all",
      rows: 3,
    });
  });
});

describe("widgetDraftIssue", () => {
  const draft = (over: Partial<DashboardWidget>): DashboardWidget => ({
    id: "w",
    type: "debtCard",
    ...over,
  });

  it("dice qué falta por elegir", () => {
    expect(widgetDraftIssue(draft({ type: "accountCard" }))).toBe(
      "Elige una cuenta"
    );
    expect(
      widgetDraftIssue(
        draft({ type: "ratePair", fromCurrencyId: "c1", toCurrencyId: "c1" })
      )
    ).toBe("Elige dos monedas distintas");
    expect(widgetDraftIssue(draft({ type: "ratePair", fromCurrencyId: "c1" }))).toBe(
      "Elige dos monedas distintas"
    );
    expect(widgetDraftIssue(draft({ type: "debtCard" }))).toBe(
      "Elige una deuda"
    );
    expect(widgetDraftIssue(draft({ type: "planCard" }))).toBe(
      "Elige una mensualidad"
    );
  });

  it("coincide con lo que normalizar descartaría", () => {
    const incomplete = [
      draft({ type: "accountCard" }),
      draft({ type: "ratePair", fromCurrencyId: "c1", toCurrencyId: "c1" }),
      draft({ type: "debtCard" }),
      draft({ type: "planCard" }),
      draft({ type: "eltoqueRates", rateCodes: [] }),
    ];
    for (const widget of incomplete) {
      expect(widgetDraftIssue(widget)).not.toBeNull();
      expect(normalizeDashboardPrefs({ widgets: [widget] }).widgets).toEqual([]);
    }
  });
});

describe("widgetLabel", () => {
  const names: WidgetNames = {
    account: (id) => (id === "a1" ? "Efectivo" : undefined),
    currency: (id) => ({ cup: "CUP", usd: "USD" })[id],
    debt: (id) => (id === "debt-1" ? "Ana Pérez" : undefined),
    plan: (id) => (id === "plan-1" ? "Renta" : undefined),
  };
  const label = (widget: Omit<DashboardWidget, "id">) =>
    widgetLabel({ id: "w", ...widget }, names);

  it("rotula los gadgets de compromisos", () => {
    expect(label({ type: "debtsSummary" })).toBe("Deudas · Ambas");
    expect(label({ type: "debtsSummary", debtDirection: "receivable" })).toBe(
      "Deudas · Me deben"
    );
    expect(label({ type: "debtsSummary", debtDirection: "payable" })).toBe(
      "Deudas · Debo"
    );
    expect(label({ type: "debtCard", debtId: "debt-1" })).toBe(
      "Deuda · Ana Pérez"
    );
    expect(label({ type: "plansSummary" })).toBe("Mensualidades · Todas");
    expect(label({ type: "plansSummary", planKind: "pay" })).toBe(
      "Mensualidades · Que pago"
    );
    expect(label({ type: "plansSummary", planKind: "collect" })).toBe(
      "Mensualidades · Que cobro"
    );
    expect(label({ type: "planCard", planId: "plan-1" })).toBe(
      "Mensualidad · Renta"
    );
  });

  it("rotula las tasas de elTOQUE con sus nombres", () => {
    expect(label({ type: "eltoqueRates" })).toBe("elTOQUE · USD, EUR, Clásica");
    expect(label({ type: "eltoqueRates", rateCodes: ["USDT_TRC20"] })).toBe(
      "elTOQUE · USDT"
    );
  });

  it("lo que ya no existe sale como «no disponible»", () => {
    expect(label({ type: "debtCard", debtId: "otra" })).toBe(
      "Deuda · no disponible"
    );
    expect(label({ type: "planCard", planId: "otro" })).toBe(
      "Mensualidad · no disponible"
    );
    expect(label({ type: "accountCard", accountId: "otra" })).toBe(
      "Cuenta · no disponible"
    );
  });

  it("conserva los rótulos de los gadgets que ya existían", () => {
    expect(label({ type: "accountCard", accountId: "a1" })).toBe(
      "Cuenta · Efectivo"
    );
    expect(
      label({ type: "ratePair", fromCurrencyId: "usd", toCurrencyId: "cup" })
    ).toBe("Tasa USD → CUP");
    expect(
      label({ type: "ratePair", fromCurrencyId: "eur", toCurrencyId: "cup" })
    ).toBe("Tasa ? → CUP");
    expect(label({ type: "incomeCard" })).toBe("Resumen de ingresos");
    expect(label({ type: "incomeCard", accountId: "a1" })).toBe(
      "Resumen · Efectivo"
    );
    expect(label({ type: "incomeCard", accountId: "a1", title: "Mío" })).toBe(
      "Mío"
    );
    expect(label({ type: "currencyTotals" })).toBe("Totales por moneda");
    expect(label({ type: "activityMap" })).toBe("Mapa de actividad");
  });
});

describe("gadget de tasas de elTOQUE", () => {
  const codes = (rateCodes?: unknown) =>
    normalizeDashboardPrefs({
      widgets: [{ id: "w", type: "eltoqueRates", rateCodes }],
    }).widgets[0]?.rateCodes;

  it("sin lista usa las tasas por defecto", () => {
    expect(codes()).toEqual(["USD", "EUR", "CLA"]);
  });

  it("deja solo códigos conocidos, sin repetir y en el orden del catálogo", () => {
    expect(codes(["ZELLE", "MLC", "USD", "USD", 7])).toEqual(["USD", "ZELLE"]);
  });

  it("se descarta si no queda ninguna", () => {
    expect(codes([])).toBeUndefined();
    expect(codes(["MLC"])).toBeUndefined();
  });
});
