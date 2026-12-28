// Preferencias de la vista de Inicio: qué secciones se muestran, en qué
// orden, qué cuentas lista la sección Cuentas y qué gadgets añadió el
// usuario. Lógica pura sin React ni Prisma para poder testearla; se
// persisten serializadas en `User.dashboardPrefs` (null = defaults).
import {
  DEFAULT_ELTOQUE_CODES,
  ELTOQUE_RATES,
  pickEltoqueCodes,
  type EltoqueCode,
} from "@/lib/eltoque-core";

/**
 * Secciones fijas del dashboard en su orden por defecto. El rótulo es el
 * MISMO texto del encabezado que pinta Inicio: en el personalizador se
 * muestra u oculta algo que el usuario reconoce en pantalla.
 */
export const DASHBOARD_SECTIONS = [
  { key: "quickActions", label: "Accesos rápidos" },
  { key: "widgetPanel", label: "Panel" },
  { key: "monthlyChart", label: "Ingresos vs gastos" },
  { key: "topCategories", label: "Top gastos del mes" },
  { key: "upcomingInstallments", label: "Próximos vencimientos" },
  { key: "accounts", label: "Cuentas" },
] as const;

export type DashboardSectionKey = (typeof DASHBOARD_SECTIONS)[number]["key"];

/** Tipos de gadget instanciables (varios por tipo, cada uno con su config). */
export const WIDGET_TYPES = [
  "accountCard",
  "currencyTotals",
  "ratePair",
  "eltoqueRates",
  "incomeCard",
  "activityMap",
  "debtsSummary",
  "debtCard",
  "plansSummary",
  "planCard",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

// El orden de las claves es el de los botones «Añadir gadget».
export const WIDGET_TYPE_LABELS: Record<WidgetType, string> = {
  accountCard: "Tarjeta de cuenta",
  currencyTotals: "Totales por moneda",
  ratePair: "Tasa de cambio",
  eltoqueRates: "Tasas elTOQUE",
  incomeCard: "Resumen de ingresos",
  activityMap: "Mapa de actividad",
  debtsSummary: "Resumen de deudas",
  debtCard: "Tarjeta de deuda",
  plansSummary: "Resumen de mensualidades",
  planCard: "Tarjeta de mensualidad",
};

/** Tamaño del gadget dentro del panel bento (columnas que ocupa). */
export const WIDGET_SIZES = ["sm", "md", "lg"] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];

export const WIDGET_SIZE_LABELS: Record<WidgetSize, string> = {
  sm: "Pequeño",
  md: "Mediano",
  lg: "Grande",
};

export const DEFAULT_WIDGET_SIZE: Record<WidgetType, WidgetSize> = {
  accountCard: "sm",
  currencyTotals: "md",
  ratePair: "sm",
  eltoqueRates: "sm",
  incomeCard: "md",
  // Un año de semanas pide ancho: por defecto ocupa la fila entera.
  activityMap: "lg",
  debtsSummary: "md",
  debtCard: "sm",
  plansSummary: "md",
  planCard: "sm",
};

// Configuración del gadget «Resumen de ingresos» (tarjeta con gráfico).
export const INCOME_CARD_VARIANTS = ["soft", "dark"] as const;
export type IncomeCardVariant = (typeof INCOME_CARD_VARIANTS)[number];

export const INCOME_CARD_METRICS = ["income", "expense", "net"] as const;
export type IncomeCardMetric = (typeof INCOME_CARD_METRICS)[number];

export const INCOME_CARD_PERIODS = ["day", "week", "month"] as const;
export type IncomeCardPeriod = (typeof INCOME_CARD_PERIODS)[number];

// Configuración de los gadgets de compromisos. Los rótulos son los que ya
// usan /deudas («Me deben» / «Debo») y /mensualidades («Que pago» / «Que
// cobro»).
export const DEBT_SUMMARY_DIRECTIONS = [
  "all",
  "receivable",
  "payable",
] as const;
export type DebtSummaryDirection = (typeof DEBT_SUMMARY_DIRECTIONS)[number];

export const DEBT_SUMMARY_DIRECTION_LABELS: Record<
  DebtSummaryDirection,
  string
> = {
  all: "Ambas",
  receivable: "Me deben",
  payable: "Debo",
};

export const PLAN_SUMMARY_KINDS = ["all", "pay", "collect"] as const;
export type PlanSummaryKind = (typeof PLAN_SUMMARY_KINDS)[number];

export const PLAN_SUMMARY_KIND_LABELS: Record<PlanSummaryKind, string> = {
  all: "Todas",
  pay: "Que pago",
  collect: "Que cobro",
};

/** Filas bajo los totales de un resumen (0 = solo los totales). */
export const SUMMARY_ROWS = [0, 3, 5] as const;
export type SummaryRows = (typeof SUMMARY_ROWS)[number];
export const DEFAULT_SUMMARY_ROWS: SummaryRows = 3;

export interface DashboardWidget {
  id: string;
  type: WidgetType;
  /** Columnas que ocupa en el panel bento. */
  size?: WidgetSize;
  /** accountCard: cuenta de la tarjeta. incomeCard: filtro (sin valor = todas). */
  accountId?: string;
  /** accountCard: incluir los últimos movimientos. */
  showMovements?: boolean;
  /** accountCard: incluir denominaciones disponibles (solo cajas). */
  showDenominations?: boolean;
  /** ratePair: par origen→destino. */
  fromCurrencyId?: string;
  toCurrencyId?: string;
  /** eltoqueRates: tasas que muestra (códigos de la API de elTOQUE). */
  rateCodes?: EltoqueCode[];
  /** incomeCard: variante visual. */
  variant?: IncomeCardVariant;
  /** incomeCard: serie que dibuja el gráfico. */
  metric?: IncomeCardMetric;
  /** incomeCard: periodo inicial de los tabs. */
  defaultPeriod?: IncomeCardPeriod;
  /** incomeCard: título propio (sin valor = automático). */
  title?: string;
  /** incomeCard: mostrar los tabs Día/Semana/Mes. */
  showTabs?: boolean;
  /** incomeCard: variación vs el periodo anterior. */
  showDelta?: boolean;
  /** incomeCard: métricas del pie de la tarjeta. */
  showIncome?: boolean;
  showExpense?: boolean;
  showNet?: boolean;
  /** debtsSummary: qué deudas resume. */
  debtDirection?: DebtSummaryDirection;
  /** plansSummary: qué mensualidades resume. */
  planKind?: PlanSummaryKind;
  /** debtsSummary / plansSummary: filas bajo los totales (0 = solo totales). */
  rows?: SummaryRows;
  /** debtCard: la deuda de la tarjeta. */
  debtId?: string;
  /** planCard: la mensualidad de la tarjeta. */
  planId?: string;
}

export interface DashboardSectionPref {
  /** Clave fija o "widget:<id>" para gadgets. */
  key: string;
  visible: boolean;
}

export interface DashboardPrefs {
  sections: DashboardSectionPref[];
  widgets: DashboardWidget[];
  /** Cuentas visibles en la sección Cuentas; null = todas. */
  accountIds: string[] | null;
}

export const MAX_WIDGETS = 12;

const FIXED_KEYS = new Set<string>(DASHBOARD_SECTIONS.map((s) => s.key));
const WIDGET_TYPE_SET = new Set<string>(WIDGET_TYPES);

/** Todas las secciones visibles, sin gadgets, en el orden canónico. */
export function defaultDashboardPrefs(): DashboardPrefs {
  return {
    sections: DASHBOARD_SECTIONS.map((s) => ({ key: s.key, visible: true })),
    widgets: [],
    accountIds: null,
  };
}

/** Valor si pertenece a la lista de opciones; undefined si no. */
function pick<T extends string>(list: readonly T[], v: unknown): T | undefined {
  return typeof v === "string" && (list as readonly string[]).includes(v)
    ? (v as T)
    : undefined;
}

/** `pick` para las filas de un resumen: son números, no cadenas. */
function pickRows(v: unknown): SummaryRows {
  return (SUMMARY_ROWS as readonly unknown[]).includes(v)
    ? (v as SummaryRows)
    : DEFAULT_SUMMARY_ROWS;
}

function normalizeWidget(item: unknown): DashboardWidget | null {
  if (!item || typeof item !== "object") return null;
  const raw = item as Record<string, unknown>;
  if (typeof raw.id !== "string" || raw.id.length === 0 || raw.id.length > 40) {
    return null;
  }
  if (typeof raw.type !== "string" || !WIDGET_TYPE_SET.has(raw.type)) {
    return null;
  }
  const type = raw.type as WidgetType;
  const str = (v: unknown) =>
    typeof v === "string" && v.length > 0 && v.length <= 40 ? v : undefined;
  const size = pick(WIDGET_SIZES, raw.size) ?? DEFAULT_WIDGET_SIZE[type];

  if (type === "accountCard") {
    const accountId = str(raw.accountId);
    if (!accountId) return null;
    return {
      id: raw.id,
      type,
      size,
      accountId,
      showMovements: raw.showMovements === true,
      showDenominations: raw.showDenominations === true,
    };
  }
  if (type === "ratePair") {
    const fromCurrencyId = str(raw.fromCurrencyId);
    const toCurrencyId = str(raw.toCurrencyId);
    if (!fromCurrencyId || !toCurrencyId || fromCurrencyId === toCurrencyId) {
      return null;
    }
    return { id: raw.id, type, size, fromCurrencyId, toCurrencyId };
  }
  if (type === "eltoqueRates") {
    // Sin la clave, las de por defecto; con una lista en la que no queda
    // ninguna conocida, el gadget no tendría nada que pintar.
    const rateCodes = Array.isArray(raw.rateCodes)
      ? pickEltoqueCodes(raw.rateCodes)
      : [...DEFAULT_ELTOQUE_CODES];
    if (rateCodes.length === 0) return null;
    return { id: raw.id, type, size, rateCodes };
  }
  if (type === "incomeCard") {
    return {
      id: raw.id,
      type,
      size,
      accountId: str(raw.accountId),
      variant: pick(INCOME_CARD_VARIANTS, raw.variant) ?? "soft",
      metric: pick(INCOME_CARD_METRICS, raw.metric) ?? "income",
      defaultPeriod: pick(INCOME_CARD_PERIODS, raw.defaultPeriod) ?? "month",
      title: str(raw.title),
      showTabs: raw.showTabs !== false,
      showDelta: raw.showDelta !== false,
      showIncome: raw.showIncome !== false,
      showExpense: raw.showExpense !== false,
      showNet: raw.showNet !== false,
    };
  }
  if (type === "debtsSummary") {
    return {
      id: raw.id,
      type,
      size,
      debtDirection: pick(DEBT_SUMMARY_DIRECTIONS, raw.debtDirection) ?? "all",
      rows: pickRows(raw.rows),
    };
  }
  if (type === "debtCard") {
    const debtId = str(raw.debtId);
    if (!debtId) return null;
    return { id: raw.id, type, size, debtId };
  }
  if (type === "plansSummary") {
    return {
      id: raw.id,
      type,
      size,
      planKind: pick(PLAN_SUMMARY_KINDS, raw.planKind) ?? "all",
      rows: pickRows(raw.rows),
    };
  }
  if (type === "planCard") {
    const planId = str(raw.planId);
    if (!planId) return null;
    return { id: raw.id, type, size, planId };
  }
  return { id: raw.id, type, size };
}

/**
 * Normaliza preferencias de origen no confiable: descarta claves y gadgets
 * inválidos o duplicados, y añade al final (visibles) las secciones fijas
 * que falten — así unas preferencias de una versión vieja no ocultan
 * secciones nuevas. Los gadgets viven en el panel bento y su orden es el
 * del array `widgets`; las claves "widget:<id>" de versiones anteriores
 * (gadgets como secciones sueltas) se descartan sin perder los gadgets.
 */
export function normalizeDashboardPrefs(raw: unknown): DashboardPrefs {
  const source = (raw ?? {}) as {
    sections?: unknown;
    widgets?: unknown;
    accountIds?: unknown;
  };

  const widgets: DashboardWidget[] = [];
  const widgetIds = new Set<string>();
  if (Array.isArray(source.widgets)) {
    for (const item of source.widgets) {
      if (widgets.length >= MAX_WIDGETS) break;
      const widget = normalizeWidget(item);
      if (!widget || widgetIds.has(widget.id)) continue;
      widgetIds.add(widget.id);
      widgets.push(widget);
    }
  }

  const sections: DashboardSectionPref[] = [];
  const seen = new Set<string>();
  if (Array.isArray(source.sections)) {
    for (const item of source.sections) {
      if (!item || typeof item !== "object") continue;
      const { key, visible } = item as { key?: unknown; visible?: unknown };
      if (typeof key !== "string" || seen.has(key)) continue;
      if (!FIXED_KEYS.has(key)) continue;
      seen.add(key);
      sections.push({ key, visible: visible !== false });
    }
  }
  for (const section of DASHBOARD_SECTIONS) {
    if (!seen.has(section.key)) {
      sections.push({ key: section.key, visible: true });
    }
  }

  let accountIds: string[] | null = null;
  if (Array.isArray(source.accountIds)) {
    const ids: string[] = [];
    for (const id of source.accountIds as unknown[]) {
      if (ids.length >= 100) break;
      if (
        typeof id === "string" &&
        id.length > 0 &&
        id.length <= 40 &&
        !ids.includes(id)
      ) {
        ids.push(id);
      }
    }
    accountIds = ids;
  }

  return { sections, widgets, accountIds };
}

/** Lee las preferencias desde el JSON guardado en User.dashboardPrefs. */
export function parseDashboardPrefs(
  stored: string | null | undefined
): DashboardPrefs {
  if (!stored) return defaultDashboardPrefs();
  try {
    return normalizeDashboardPrefs(JSON.parse(stored));
  } catch {
    return defaultDashboardPrefs();
  }
}

/** Serializa preferencias (ya normalizadas) para guardarlas en la BD. */
export function serializeDashboardPrefs(prefs: DashboardPrefs): string {
  return JSON.stringify(prefs);
}

// ── Alta y edición de gadgets (lógica del personalizador, sin React) ──────

/** Lo que el usuario tiene para elegir al configurar un gadget. */
export interface WidgetOptions {
  accountIds: readonly string[];
  currencyIds: readonly string[];
  /** Deudas abiertas. */
  debtIds: readonly string[];
  /** Mensualidades activas. */
  planIds: readonly string[];
  /** El servidor tiene Clave API de elTOQUE. */
  eltoque: boolean;
}

/**
 * Por qué NO se puede añadir un gadget de este tipo (no hay nada que
 * elegir), o null si se puede. El texto acompaña al botón deshabilitado.
 */
export function widgetTypeBlocker(
  type: WidgetType,
  options: WidgetOptions
): string | null {
  switch (type) {
    case "accountCard":
      return options.accountIds.length === 0 ? "Sin cuentas" : null;
    case "ratePair":
      return options.currencyIds.length < 2 ? "Hacen falta dos monedas" : null;
    case "eltoqueRates":
      return options.eltoque ? null : "Sin configurar en el servidor";
    case "debtCard":
      return options.debtIds.length === 0 ? "Sin deudas abiertas" : null;
    case "planCard":
      return options.planIds.length === 0 ? "Sin mensualidades activas" : null;
    default:
      return null;
  }
}

/** Gadget nuevo con la configuración inicial de su tipo (lista para editar). */
export function defaultWidgetDraft(
  type: WidgetType,
  id: string,
  options: WidgetOptions
): DashboardWidget {
  const base = { id, type, size: DEFAULT_WIDGET_SIZE[type] };
  switch (type) {
    case "accountCard":
      return {
        ...base,
        accountId: options.accountIds[0],
        showMovements: false,
        showDenominations: false,
      };
    case "ratePair":
      return {
        ...base,
        fromCurrencyId: options.currencyIds[0],
        toCurrencyId: options.currencyIds[1],
      };
    case "eltoqueRates":
      return { ...base, rateCodes: [...DEFAULT_ELTOQUE_CODES] };
    case "incomeCard":
      return {
        ...base,
        variant: "soft",
        metric: "income",
        defaultPeriod: "month",
        showTabs: true,
        showDelta: true,
        showIncome: true,
        showExpense: true,
        showNet: true,
      };
    case "debtsSummary":
      return { ...base, debtDirection: "all", rows: DEFAULT_SUMMARY_ROWS };
    case "debtCard":
      return { ...base, debtId: options.debtIds[0] };
    case "plansSummary":
      return { ...base, planKind: "all", rows: DEFAULT_SUMMARY_ROWS };
    case "planCard":
      return { ...base, planId: options.planIds[0] };
    default:
      return base;
  }
}

/**
 * Qué le falta a un gadget a medio configurar, o null si ya se puede añadir.
 * Son los mismos casos en los que `normalizeDashboardPrefs` lo descartaría.
 */
export function widgetDraftIssue(widget: DashboardWidget): string | null {
  switch (widget.type) {
    case "accountCard":
      return widget.accountId ? null : "Elige una cuenta";
    case "ratePair":
      return widget.fromCurrencyId &&
        widget.toCurrencyId &&
        widget.fromCurrencyId !== widget.toCurrencyId
        ? null
        : "Elige dos monedas distintas";
    case "eltoqueRates":
      return widget.rateCodes?.length === 0
        ? "Elige al menos una tasa"
        : null;
    case "debtCard":
      return widget.debtId ? null : "Elige una deuda";
    case "planCard":
      return widget.planId ? null : "Elige una mensualidad";
    default:
      return null;
  }
}

/** Nombres con los que rotular un gadget; undefined = ya no está disponible. */
export interface WidgetNames {
  account: (id: string) => string | undefined;
  /** Código de la moneda. */
  currency: (id: string) => string | undefined;
  /** Contacto de la deuda. */
  debt: (id: string) => string | undefined;
  /** Descripción de la mensualidad. */
  plan: (id: string) => string | undefined;
}

const UNAVAILABLE = "no disponible";

/** Rótulo de un gadget en la lista del personalizador. */
export function widgetLabel(
  widget: DashboardWidget,
  names: WidgetNames
): string {
  const account = widget.accountId ? names.account(widget.accountId) : undefined;
  switch (widget.type) {
    case "accountCard":
      return `Cuenta · ${account ?? UNAVAILABLE}`;
    case "ratePair": {
      const from = names.currency(widget.fromCurrencyId ?? "") ?? "?";
      const to = names.currency(widget.toCurrencyId ?? "") ?? "?";
      return `Tasa ${from} → ${to}`;
    }
    case "eltoqueRates": {
      const codes = widget.rateCodes ?? DEFAULT_ELTOQUE_CODES;
      const labels = ELTOQUE_RATES.filter((rate) => codes.includes(rate.code));
      return `elTOQUE · ${labels.map((rate) => rate.label).join(", ")}`;
    }
    case "incomeCard":
      if (widget.title) return widget.title;
      return account ? `Resumen · ${account}` : "Resumen de ingresos";
    case "debtsSummary":
      return `Deudas · ${
        DEBT_SUMMARY_DIRECTION_LABELS[widget.debtDirection ?? "all"]
      }`;
    case "debtCard":
      return `Deuda · ${names.debt(widget.debtId ?? "") ?? UNAVAILABLE}`;
    case "plansSummary":
      return `Mensualidades · ${
        PLAN_SUMMARY_KIND_LABELS[widget.planKind ?? "all"]
      }`;
    case "planCard":
      return `Mensualidad · ${names.plan(widget.planId ?? "") ?? UNAVAILABLE}`;
    default:
      return WIDGET_TYPE_LABELS[widget.type];
  }
}
