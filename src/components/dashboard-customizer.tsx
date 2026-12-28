"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  PencilLine,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  FormDrawer,
  FormDrawerBody,
  FormDrawerFooter,
} from "@/components/form-drawer";
import { Field, FormError } from "@/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { saveDashboardPrefs } from "@/app/actions/dashboard-actions";
import {
  DASHBOARD_SECTIONS,
  DEBT_SUMMARY_DIRECTIONS,
  DEBT_SUMMARY_DIRECTION_LABELS,
  DEFAULT_SUMMARY_ROWS,
  DEFAULT_WIDGET_SIZE,
  MAX_WIDGETS,
  PLAN_SUMMARY_KINDS,
  PLAN_SUMMARY_KIND_LABELS,
  SUMMARY_ROWS,
  WIDGET_SIZES,
  WIDGET_SIZE_LABELS,
  WIDGET_TYPE_LABELS,
  defaultDashboardPrefs,
  defaultWidgetDraft,
  widgetDraftIssue,
  widgetLabel,
  widgetTypeBlocker,
  type DashboardPrefs,
  type DashboardSectionPref,
  type DashboardWidget,
  type DebtSummaryDirection,
  type IncomeCardMetric,
  type IncomeCardPeriod,
  type IncomeCardVariant,
  type PlanSummaryKind,
  type SummaryRows,
  type WidgetNames,
  type WidgetOptions,
  type WidgetSize,
  type WidgetType,
} from "@/lib/dashboard-prefs";
import {
  DEFAULT_ELTOQUE_CODES,
  ELTOQUE_RATES,
  pickEltoqueCodes,
} from "@/lib/eltoque-core";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

export interface CustomizerAccount {
  id: string;
  name: string;
  type: string;
  currencyCode: string;
}

export interface CustomizerCurrency {
  id: string;
  code: string;
}

export interface CustomizerDebt {
  id: string;
  /** «Contacto · descripción»: el texto de la opción. */
  label: string;
  contactName: string;
  /** Ya saldada o cancelada: solo rotula un gadget que la sigue mostrando. */
  closed?: boolean;
}

export interface CustomizerPlan {
  id: string;
  /** «Descripción · contacto»: el texto de la opción. */
  label: string;
  description: string;
  /** Ya finalizada: solo rotula un gadget que la sigue mostrando. */
  closed?: boolean;
}

const SECTION_LABELS = new Map<string, string>(
  DASHBOARD_SECTIONS.map((s) => [s.key, s.label])
);

const newWidgetId = () =>
  `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// «Todas las cuentas» del resumen de ingresos: Radix Select no admite "".
const ALL_ACCOUNTS = "all";

const SAVE_HINT_ID = "dashboard-customizer-save-hint";

const GROUP_TITLE = "text-sm font-semibold text-heading";

// Lista del personalizador: UNA tarjeta con filas divididas, como el resto.
const LIST = "divide-y divide-line-2 overflow-hidden";

// Mismo anillo que los campos, hacia dentro: las filas van a ras de una
// tarjeta con overflow-hidden que recortaría uno exterior.
const FOCUS_INSET =
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

const VARIANT_LABELS: Record<IncomeCardVariant, string> = {
  soft: "Claro",
  dark: "Oscuro",
};
const METRIC_LABELS: Record<IncomeCardMetric, string> = {
  income: "Ingresos",
  expense: "Gastos",
  net: "Neto",
};
const PERIOD_LABELS: Record<IncomeCardPeriod, string> = {
  day: "Día",
  week: "Semana",
  month: "Mes",
};

interface Option {
  value: string;
  label: string;
}

const toOptions = <V extends string>(
  labels: Record<V, string>,
  order: readonly V[]
): Option[] => order.map((value) => ({ value, label: labels[value] }));

/** Opciones de «Lista» de un resumen: «Solo totales», «3 deudas», «5 deudas». */
const rowsOptions = (plural: string): Option[] =>
  SUMMARY_ROWS.map((rows) => ({
    value: String(rows),
    label: rows === 0 ? "Solo totales" : `${rows} ${plural}`,
  }));

/**
 * Casilla de verificación como fila pulsable entera (44 px en táctil).
 * `inset`: fila a ras dentro de una lista; sin él, opción suelta de un
 * formulario.
 */
function CheckRow({
  checked,
  label,
  onToggle,
  inset = false,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  inset?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className={cn(
        "flex min-h-11 w-full items-center gap-3 text-left transition-colors dense:min-h-9",
        inset
          ? cn("px-4 hover:bg-subtle/60", FOCUS_INSET)
          : "rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-5 flex-none items-center justify-center rounded-md border transition-colors",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input bg-card text-transparent"
        )}
      >
        <Check className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-soft">
        {label}
      </span>
    </button>
  );
}

/**
 * Selector con rótulo. Si el valor actual ya no está entre las opciones (la
 * cuenta se archivó, la deuda se saldó…) se añade como opción propia con
 * `missingLabel`: sin ella el selector se quedaba en blanco con un valor que
 * el usuario no veía.
 */
function Choice({
  label,
  value,
  onChange,
  options,
  placeholder,
  missingLabel = "No disponible",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
  placeholder?: string;
  missingLabel?: string;
}) {
  const missing =
    value !== "" && !options.some((option) => option.value === value);
  return (
    <Field label={label}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger variant="form" className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {missing && <SelectItem value={value}>{missingLabel}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted">{children}</p>;
}

/** Campos propios de cada tipo de gadget (el tamaño es común y va aparte). */
function WidgetFields({
  draft,
  onChange,
  accounts,
  currencies,
  debts,
  plans,
}: {
  draft: DashboardWidget;
  onChange: (patch: Partial<DashboardWidget>) => void;
  accounts: readonly CustomizerAccount[];
  currencies: readonly CustomizerCurrency[];
  debts: readonly CustomizerDebt[];
  plans: readonly CustomizerPlan[];
}) {
  const accountOptions = accounts.map((account) => ({
    value: account.id,
    label: `${account.name} · ${account.currencyCode}`,
  }));
  const currencyOptions = currencies.map((currency) => ({
    value: currency.id,
    label: currency.code,
  }));

  switch (draft.type) {
    case "accountCard": {
      const account = accounts.find((a) => a.id === draft.accountId);
      return (
        <>
          <Choice
            label="Cuenta"
            value={draft.accountId ?? ""}
            onChange={(accountId) => onChange({ accountId })}
            options={accountOptions}
            placeholder="Elige cuenta"
            missingLabel="Cuenta no disponible"
          />
          <div>
            <CheckRow
              checked={draft.showMovements === true}
              label="Mostrar los últimos movimientos"
              onToggle={() =>
                onChange({ showMovements: !draft.showMovements })
              }
            />
            {account?.type === "CASH_BOX" && (
              <CheckRow
                checked={draft.showDenominations === true}
                label="Mostrar denominaciones en caja"
                onToggle={() =>
                  onChange({ showDenominations: !draft.showDenominations })
                }
              />
            )}
          </div>
        </>
      );
    }
    case "currencyTotals":
      return (
        <Hint>Muestra la suma de saldos por cada divisa, sin conversión.</Hint>
      );
    case "ratePair":
      return (
        <div className="grid grid-cols-2 gap-3">
          <Choice
            label="Moneda origen"
            value={draft.fromCurrencyId ?? ""}
            onChange={(fromCurrencyId) => onChange({ fromCurrencyId })}
            options={currencyOptions}
            placeholder="Origen"
            missingLabel="Moneda oculta"
          />
          <Choice
            label="Moneda destino"
            value={draft.toCurrencyId ?? ""}
            onChange={(toCurrencyId) => onChange({ toCurrencyId })}
            options={currencyOptions.filter(
              (option) => option.value !== draft.fromCurrencyId
            )}
            placeholder="Destino"
            missingLabel={
              draft.toCurrencyId === draft.fromCurrencyId
                ? "Elige otra"
                : "Moneda oculta"
            }
          />
        </div>
      );
    case "eltoqueRates": {
      const codes: readonly string[] = draft.rateCodes ?? DEFAULT_ELTOQUE_CODES;
      return (
        <>
          <Hint>
            Tasas del mercado informal que publica elTOQUE, en CUP. Son
            informativas: no cambian tus saldos ni tus tasas.
          </Hint>
          <div role="group" aria-label="Tasas">
            {ELTOQUE_RATES.map(({ code, label, name }) => (
              <CheckRow
                key={code}
                checked={codes.includes(code)}
                label={`${label} · ${name}`}
                onToggle={() =>
                  onChange({
                    rateCodes: pickEltoqueCodes(
                      codes.includes(code)
                        ? codes.filter((other) => other !== code)
                        : [...codes, code]
                    ),
                  })
                }
              />
            ))}
          </div>
        </>
      );
    }
    case "incomeCard":
      return (
        <>
          <Choice
            label="Cuenta"
            value={draft.accountId ?? ALL_ACCOUNTS}
            onChange={(value) =>
              onChange({
                accountId: value === ALL_ACCOUNTS ? undefined : value,
              })
            }
            options={[
              {
                value: ALL_ACCOUNTS,
                label: "Todas las cuentas (moneda base)",
              },
              ...accountOptions,
            ]}
            missingLabel="Cuenta no disponible"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Choice
              label="Estilo"
              value={draft.variant ?? "soft"}
              onChange={(value) =>
                onChange({ variant: value as IncomeCardVariant })
              }
              options={toOptions(VARIANT_LABELS, ["soft", "dark"])}
            />
            <Choice
              label="Gráfico"
              value={draft.metric ?? "income"}
              onChange={(value) =>
                onChange({ metric: value as IncomeCardMetric })
              }
              options={toOptions(METRIC_LABELS, ["income", "expense", "net"])}
            />
          </div>
          <Choice
            label="Empieza en"
            value={draft.defaultPeriod ?? "month"}
            onChange={(value) =>
              onChange({ defaultPeriod: value as IncomeCardPeriod })
            }
            options={toOptions(PERIOD_LABELS, ["day", "week", "month"])}
          />
          <Field label="Título (opcional)">
            <Input
              type="text"
              value={draft.title ?? ""}
              onChange={(event) => onChange({ title: event.target.value })}
              maxLength={40}
              placeholder="Automático"
            />
          </Field>
          <div>
            <CheckRow
              checked={draft.showTabs !== false}
              label="Tabs de periodo (Día / Semana / Mes)"
              onToggle={() => onChange({ showTabs: draft.showTabs === false })}
            />
            <CheckRow
              checked={draft.showDelta !== false}
              label="Variación vs el periodo anterior"
              onToggle={() =>
                onChange({ showDelta: draft.showDelta === false })
              }
            />
            <CheckRow
              checked={draft.showIncome !== false}
              label="Pie: total de ingresos"
              onToggle={() =>
                onChange({ showIncome: draft.showIncome === false })
              }
            />
            <CheckRow
              checked={draft.showExpense !== false}
              label="Pie: total de gastos"
              onToggle={() =>
                onChange({ showExpense: draft.showExpense === false })
              }
            />
            <CheckRow
              checked={draft.showNet !== false}
              label="Pie: neto"
              onToggle={() => onChange({ showNet: draft.showNet === false })}
            />
          </div>
        </>
      );
    case "activityMap":
      return (
        <Hint>
          Muestra cuántos movimientos registraste cada día del último año.
        </Hint>
      );
    case "debtsSummary":
      return (
        <>
          <Hint>
            Lo pendiente por moneda y las deudas con el vencimiento más
            cercano.
          </Hint>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Choice
              label="Deudas"
              value={draft.debtDirection ?? "all"}
              onChange={(value) =>
                onChange({ debtDirection: value as DebtSummaryDirection })
              }
              options={toOptions(
                DEBT_SUMMARY_DIRECTION_LABELS,
                DEBT_SUMMARY_DIRECTIONS
              )}
            />
            <Choice
              label="Lista"
              value={String(draft.rows ?? DEFAULT_SUMMARY_ROWS)}
              onChange={(value) =>
                onChange({ rows: Number(value) as SummaryRows })
              }
              options={rowsOptions("deudas")}
            />
          </div>
        </>
      );
    case "debtCard": {
      const current = debts.find((debt) => debt.id === draft.debtId);
      return (
        <Choice
          label="Deuda"
          value={draft.debtId ?? ""}
          onChange={(debtId) => onChange({ debtId })}
          options={debts
            .filter((debt) => !debt.closed)
            .map((debt) => ({ value: debt.id, label: debt.label }))}
          placeholder="Elige deuda"
          missingLabel={
            current ? `${current.label} (cerrada)` : "Deuda no disponible"
          }
        />
      );
    }
    case "plansSummary":
      return (
        <>
          <Hint>
            El compromiso de cada mes por moneda y las próximas cuotas.
          </Hint>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Choice
              label="Mensualidades"
              value={draft.planKind ?? "all"}
              onChange={(value) =>
                onChange({ planKind: value as PlanSummaryKind })
              }
              options={toOptions(PLAN_SUMMARY_KIND_LABELS, PLAN_SUMMARY_KINDS)}
            />
            <Choice
              label="Lista"
              value={String(draft.rows ?? DEFAULT_SUMMARY_ROWS)}
              onChange={(value) =>
                onChange({ rows: Number(value) as SummaryRows })
              }
              options={rowsOptions("mensualidades")}
            />
          </div>
        </>
      );
    case "planCard": {
      const current = plans.find((plan) => plan.id === draft.planId);
      return (
        <Choice
          label="Mensualidad"
          value={draft.planId ?? ""}
          onChange={(planId) => onChange({ planId })}
          options={plans
            .filter((plan) => !plan.closed)
            .map((plan) => ({ value: plan.id, label: plan.label }))}
          placeholder="Elige mensualidad"
          missingLabel={
            current
              ? `${current.label} (finalizada)`
              : "Mensualidad no disponible"
          }
        />
      );
    }
    default: {
      // Un tipo de gadget nuevo sin sus campos aquí no compila.
      const unhandled: never = draft.type;
      return unhandled;
    }
  }
}

// Personalización de Inicio: orden/visibilidad de secciones, gadgets del
// panel bento (alta con configuración, tamaño y orden) y qué cuentas lista
// la sección Cuentas. Se guarda en User.dashboardPrefs vía saveDashboardPrefs.
//
// Es el único sitio donde se personaliza Inicio. Vive en un FormDrawer (hoja
// inferior en móvil, panel lateral en escritorio): cabecera y pie quedan
// fijos y solo el cuerpo hace scroll, así «Guardar» está siempre a mano. El
// drawer es un portal: aquí dentro NO llegan las variantes `@…/main`, de ahí
// que las rejillas usen `sm:` (viewport).
export function DashboardCustomizer({
  prefs,
  accounts,
  currencies,
  debts,
  plans,
  eltoque,
  emptySections = [],
}: {
  prefs: DashboardPrefs;
  accounts: CustomizerAccount[];
  currencies: CustomizerCurrency[];
  /** Deudas para las «Tarjetas de deuda» (las abiertas se ofrecen). */
  debts: CustomizerDebt[];
  /** Mensualidades para las «Tarjetas de mensualidad» (las activas se ofrecen). */
  plans: CustomizerPlan[];
  /** Hay Clave API de elTOQUE: sin ella su gadget no se puede añadir. */
  eltoque: boolean;
  /** Secciones que ahora mismo no tienen datos que pintar en Inicio. */
  emptySections?: readonly string[];
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [open, setOpen] = useState(false);
  const [sections, setSections] = useState<DashboardSectionPref[]>(
    prefs.sections
  );
  const [widgets, setWidgets] = useState<DashboardWidget[]>(prefs.widgets);
  const [accountIds, setAccountIds] = useState<string[] | null>(
    prefs.accountIds
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Gadget en configuración: uno nuevo (su id aún no está en `widgets`) o la
  // copia de trabajo de uno existente. Nada llega a `widgets` hasta «Añadir»
  // / «Aplicar».
  const [draft, setDraft] = useState<DashboardWidget | null>(null);
  const draftId = draft?.id ?? null;
  const editing = draft !== null && widgets.some((w) => w.id === draft.id);
  const draftIssue = draft ? widgetDraftIssue(draft) : null;
  const atLimit = widgets.length >= MAX_WIDGETS;

  const options = useMemo<WidgetOptions>(
    () => ({
      accountIds: accounts.map((account) => account.id),
      currencyIds: currencies.map((currency) => currency.id),
      debtIds: debts.filter((debt) => !debt.closed).map((debt) => debt.id),
      planIds: plans.filter((plan) => !plan.closed).map((plan) => plan.id),
      eltoque,
    }),
    [accounts, currencies, debts, plans, eltoque]
  );

  const names = useMemo<WidgetNames>(() => {
    const accountName = new Map(accounts.map((a) => [a.id, a.name]));
    const currencyCode = new Map(currencies.map((c) => [c.id, c.code]));
    const debtContact = new Map(debts.map((d) => [d.id, d.contactName]));
    const planDescription = new Map(plans.map((p) => [p.id, p.description]));
    return {
      account: (id) => accountName.get(id),
      currency: (id) => currencyCode.get(id),
      debt: (id) => debtContact.get(id),
      plan: (id) => planDescription.get(id),
    };
  }, [accounts, currencies, debts, plans]);

  // El formulario se abre junto a lo que se edita; en una lista larga puede
  // quedar bajo el pie fijo, así que se trae a la vista. (jsdom no implementa
  // scrollIntoView: de ahí el `?.`.)
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (draftId) formRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [draftId]);

  const openSheet = (next: boolean) => {
    // Mientras se guarda no se cierra: el resultado llega a este drawer.
    if (!next && saving) return;
    // Al abrir se parte SIEMPRE del estado guardado (props del servidor) y
    // sin restos de un intento anterior (error, «Guardando…»).
    if (next) {
      setSections(prefs.sections);
      setWidgets(prefs.widgets);
      setAccountIds(prefs.accountIds);
      setDraft(null);
      setError(null);
      setSaving(false);
    }
    setOpen(next);
  };

  const toggle = (key: string) => {
    setSections((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, visible: !item.visible } : item
      )
    );
  };

  const move = (index: number, delta: -1 | 1) => {
    setSections((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = prev.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    setWidgets((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = prev.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeWidget = (id: string) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
    // Si se borra el gadget en edición, la edición se cancela.
    if (id === draftId) setDraft(null);
  };

  const startAdd = (type: WidgetType) => {
    setDraft(defaultWidgetDraft(type, newWidgetId(), options));
  };

  /** Abre (o cierra, si ya estaba abierto) el formulario de un gadget. */
  const startEdit = (widget: DashboardWidget) => {
    setDraft(draftId === widget.id ? null : { ...widget });
  };

  const patchDraft = (patch: Partial<DashboardWidget>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const confirmDraft = () => {
    if (!draft || draftIssue) return;
    if (!editing && atLimit) return;
    const title = draft.title?.trim();
    const next: DashboardWidget = {
      ...draft,
      size: draft.size ?? DEFAULT_WIDGET_SIZE[draft.type],
      title: title ? title.slice(0, 40) : undefined,
    };
    setWidgets((prev) =>
      editing ? prev.map((w) => (w.id === next.id ? next : w)) : [...prev, next]
    );
    setDraft(null);
  };

  const toggleAccount = (id: string) => {
    setAccountIds((prev) => {
      const current = prev ?? accounts.map((a) => a.id);
      const next = current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id];
      // Todas marcadas = «todas» (null): así una cuenta creada después
      // aparece sola, en vez de quedar fuera de una lista explícita.
      return accounts.every((a) => next.includes(a.id)) ? null : next;
    });
  };

  const reset = () => {
    const defaults = defaultDashboardPrefs();
    setSections(defaults.sections);
    setWidgets(defaults.widgets);
    setAccountIds(defaults.accountIds);
    setDraft(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    // runAction: sin red el await lanzaba y el botón se quedaba para siempre
    // en «Guardando…».
    const result = await runAction(() =>
      saveDashboardPrefs({ sections, widgets, accountIds })
    );
    if (result.success) {
      // `saving` sigue en true mientras el drawer se cierra (sin segundo
      // envío); se limpia al volver a abrirlo. Este refresh es el de siempre
      // del personalizador: su estado vive en la página, no en el drawer.
      setOpen(false);
      showToast("Inicio actualizado");
      router.refresh();
    } else {
      setSaving(false);
      setError(result.error);
    }
  };

  // Formulario del gadget en configuración. Se pinta bajo la fila que se
  // edita o, si es un alta, en el bloque «Añadir gadget».
  const draftForm = draft && (
    <div ref={formRef} className="flex scroll-my-3 flex-col gap-3">
      <WidgetFields
        draft={draft}
        onChange={patchDraft}
        accounts={accounts}
        currencies={currencies}
        debts={debts}
        plans={plans}
      />
      <Choice
        label="Tamaño"
        value={draft.size ?? DEFAULT_WIDGET_SIZE[draft.type]}
        onChange={(value) => patchDraft({ size: value as WidgetSize })}
        options={toOptions(WIDGET_SIZE_LABELS, WIDGET_SIZES)}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {draftIssue && (
          <p className="mr-auto text-xs font-medium text-warn">
            {draftIssue}.
          </p>
        )}
        <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
          Cancelar
        </Button>
        <Button size="sm" onClick={confirmDraft} disabled={draftIssue !== null}>
          {editing ? "Aplicar" : "Añadir"}
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <button
        type="button"
        aria-label="Personalizar Inicio"
        onClick={() => openSheet(true)}
        className="flex size-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-card text-ink-soft transition-colors hover:bg-subtle hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:w-auto md:px-3 dense:h-9"
      >
        <SlidersHorizontal className="size-[18px]" />
        <span className="hidden text-sm font-medium md:inline">
          Personalizar
        </span>
      </button>
      {/* `busy` impide cerrarlo (overlay, Escape, Atrás) con el guardado en
          curso. */}
      <FormDrawer
        open={open}
        onClose={() => openSheet(false)}
        title="Personalizar Inicio"
        description="Ordena y oculta secciones, y arma tu panel de gadgets."
        busy={saving}
      >
        <FormDrawerBody className="gap-6">
          <section className="flex flex-col gap-2">
            <h3 className={GROUP_TITLE}>Secciones</h3>
            <Card padding="none" className={LIST}>
              {sections.map((item, index) => {
                const name = SECTION_LABELS.get(item.key) ?? item.key;
                // Estado en texto y con tokens (nada de atenuar la fila con
                // opacidad): oculta, o visible pero sin nada que pintar hoy.
                const note = !item.visible
                  ? "Oculta"
                  : emptySections.includes(item.key)
                    ? "Sin datos por ahora"
                    : null;
                return (
                  <div key={item.key} className="flex items-center gap-1 p-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => toggle(item.key)}
                      aria-label={
                        item.visible ? `Ocultar ${name}` : `Mostrar ${name}`
                      }
                      className={cn(
                        "flex-none",
                        item.visible ? "text-brand-ink" : "text-muted"
                      )}
                    >
                      {item.visible ? <Eye /> : <EyeOff />}
                    </Button>
                    <div className="min-w-0 flex-1 px-1">
                      <div
                        className={cn(
                          "truncate text-sm font-medium",
                          item.visible ? "text-heading" : "text-muted"
                        )}
                      >
                        {name}
                      </div>
                      {note && (
                        <div className="truncate text-[11px] text-muted">
                          {note}
                        </div>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      aria-label={`Subir ${name}`}
                      className="flex-none"
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => move(index, 1)}
                      disabled={index === sections.length - 1}
                      aria-label={`Bajar ${name}`}
                      className="flex-none"
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                );
              })}
            </Card>
          </section>

          {/* Gadgets del panel bento: configuración, tamaño, orden y baja */}
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className={GROUP_TITLE}>Gadgets del panel</h3>
              <span className="money flex-none text-xs text-muted">
                {widgets.length} / {MAX_WIDGETS}
              </span>
            </div>
            {widgets.length > 0 && (
              <>
                <Hint>
                  Elige un gadget para configurarlo. En escritorio también
                  puedes reordenarlos arrastrándolos en el propio panel.
                </Hint>
                <Card padding="none" className={LIST}>
                  {widgets.map((widget, index) => {
                    const name = widgetLabel(widget, names);
                    const isEditing = draftId === widget.id;
                    return (
                      <div key={widget.id}>
                        <div className="flex items-center gap-1 p-1">
                          {/* El nombre ES el botón de editar: cuatro iconos de
                              44 px no dejaban sitio al rótulo en un móvil. */}
                          <button
                            type="button"
                            onClick={() => startEdit(widget)}
                            aria-expanded={isEditing}
                            aria-label={`Editar ${name}`}
                            className={cn(
                              "group/edit flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 text-left transition-colors hover:bg-subtle dense:min-h-9",
                              FOCUS_INSET
                            )}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-heading">
                                {name}
                              </span>
                              <span className="block truncate text-[11px] text-muted">
                                Tamaño{" "}
                                {WIDGET_SIZE_LABELS[
                                  widget.size ?? DEFAULT_WIDGET_SIZE[widget.type]
                                ].toLowerCase()}
                              </span>
                            </span>
                            <PencilLine
                              className={cn(
                                "size-4 flex-none",
                                isEditing
                                  ? "text-brand-ink"
                                  : "text-muted group-hover/edit:text-heading"
                              )}
                            />
                          </button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => moveWidget(index, -1)}
                            disabled={index === 0}
                            aria-label={`Subir ${name}`}
                            className="flex-none"
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => moveWidget(index, 1)}
                            disabled={index === widgets.length - 1}
                            aria-label={`Bajar ${name}`}
                            className="flex-none"
                          >
                            <ArrowDown />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeWidget(widget.id)}
                            aria-label={`Eliminar ${name}`}
                            className="flex-none hover:text-danger"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        {isEditing && (
                          <div className="border-t border-line-2 bg-subtle/50 px-4 py-4">
                            {draftForm}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </Card>
              </>
            )}

            {/* Alta de gadgets */}
            <h4 className="mt-2 text-xs font-medium text-muted">
              Añadir gadget
            </h4>
            {draft && !editing ? (
              <Card padding="sm" className="flex flex-col gap-3">
                <div className="text-sm font-semibold text-heading">
                  {WIDGET_TYPE_LABELS[draft.type]}
                </div>
                {draftForm}
              </Card>
            ) : draft ? (
              // Editando un gadget el borrador es uno solo: elegir aquí otro
              // tipo lo sustituía y la edición se perdía sin aviso.
              <Hint>
                Termina de editar el gadget de arriba para añadir otro.
              </Hint>
            ) : atLimit ? (
              <Hint>
                Límite de {MAX_WIDGETS} gadgets alcanzado: elimina alguno para
                añadir otro.
              </Hint>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(WIDGET_TYPE_LABELS) as WidgetType[]).map(
                  (type) => {
                    // Sin nada que elegir (p. ej. ninguna deuda abierta) el
                    // botón se desactiva y dice por qué.
                    const blocker = widgetTypeBlocker(type, options);
                    return (
                      <button
                        key={type}
                        type="button"
                        disabled={blocker !== null}
                        onClick={() => startAdd(type)}
                        className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 py-2 text-left text-xs font-semibold text-ink-soft transition-colors hover:border-brand-soft hover:text-brand-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none disabled:pointer-events-none disabled:border-line-2 disabled:bg-subtle disabled:text-muted"
                      >
                        <Plus className="size-3.5 flex-none" />
                        <span className="min-w-0">
                          <span className="block">
                            {WIDGET_TYPE_LABELS[type]}
                          </span>
                          {blocker && (
                            <span className="block text-[11px] font-normal">
                              {blocker}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            )}
          </section>

          {/* Cuentas visibles en la sección Cuentas */}
          {accounts.length > 0 && (
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className={GROUP_TITLE}>Cuentas visibles</h3>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setAccountIds(null)}
                  disabled={accountIds === null}
                  className="-my-1 flex-none"
                >
                  Marcar todas
                </Button>
              </div>
              <Hint>Qué cuentas lista la sección «Cuentas» de Inicio.</Hint>
              <Card padding="none" className={LIST}>
                {accounts.map((account) => (
                  <CheckRow
                    key={account.id}
                    inset
                    checked={
                      accountIds === null || accountIds.includes(account.id)
                    }
                    label={`${account.name} · ${account.currencyCode}`}
                    onToggle={() => toggleAccount(account.id)}
                  />
                ))}
              </Card>
            </section>
          )}
        </FormDrawerBody>

        {/* Pie fijo. El motivo por el que «Guardar» está desactivado va
            escrito (un `title` no se ve en táctil) y el error también va
            aquí: al final de un cuerpo largo quedaba fuera de la vista. */}
        <FormDrawerFooter className="flex-col">
          {draft && (
            <p id={SAVE_HINT_ID} className="text-xs text-muted">
              {editing
                ? "Aplica o cancela los cambios del gadget que estás editando para poder guardar."
                : "Añade o cancela el gadget que estás configurando para poder guardar."}
            </p>
          )}
          <FormError>{error}</FormError>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              onClick={reset}
              disabled={saving}
              className="flex-none"
            >
              <RotateCcw className="size-4" />
              Restablecer
            </Button>
            <Button
              onClick={() => void save()}
              // Con un gadget a medio configurar, «Guardar» lo descartaba en
              // silencio: primero hay que añadirlo o cancelarlo.
              disabled={saving || draft !== null}
              aria-describedby={draft ? SAVE_HINT_ID : undefined}
              className="flex-1"
            >
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </FormDrawerFooter>
      </FormDrawer>
    </>
  );
}
