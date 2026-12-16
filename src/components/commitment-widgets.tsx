import type { ReactNode } from "react";
import Link from "next/link";
import {
  CalendarClock,
  HandCoins,
  Plus,
  type LucideIcon,
} from "lucide-react";
import { WidgetPlaceholder } from "@/components/dashboard-widgets";
import { DueBadge } from "@/components/due-badge";
import {
  IconTile,
  InitialsAvatar,
  debtIcon,
  debtTone,
  planIcon,
  planTone,
  type TileTone,
} from "@/components/icon-tile";
import { ProgressBar } from "@/components/progress-bar";
import { SectionHeader } from "@/components/section-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type {
  DashboardWidget,
  DebtSummaryDirection,
  PlanSummaryKind,
} from "@/lib/dashboard-prefs";
import { DEFAULT_SUMMARY_ROWS } from "@/lib/dashboard-prefs";
import { daysUntil } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { openDebtsOverview, type OpenDebtOverview } from "@/lib/debts";
import {
  abonadoLabel,
  debtProgress,
  pendingByCurrency,
  sumAmounts,
} from "@/lib/debts-core";
import {
  DEBT_DIRECTION_LABELS,
  DEBT_STATUS_LABELS,
  FREQUENCY_LABELS,
  PLAN_KIND_LABELS,
  type DebtDirection,
  type DebtStatus,
  type Frequency,
  type PlanKind,
} from "@/lib/domain";
import { fmtDate, fmtMinor, type DisplayCurrency } from "@/lib/format";
import { activePlansOverview, type ActivePlanOverview } from "@/lib/plans";
import {
  monthlyCommitmentByCurrency,
  nextPending,
  planContactName,
  upcomingPlans,
} from "@/lib/plans-core";
import { cn } from "@/lib/utils";

// Gadgets de Inicio para deudas y mensualidades (server components):
// «Resumen de deudas», «Tarjeta de deuda», «Resumen de mensualidades» y
// «Tarjeta de mensualidad». Son de SOLO lectura: enlazan a la deuda o a la
// mensualidad, que es donde se abona o se salda la cuota.
//
//  - Los resúmenes piden sus datos a los loaders con cache() (openDebtsOverview
//    / activePlansOverview): varios gadgets, y el personalizador, comparten
//    una sola consulta por render.
//  - Las tarjetas reciben su fila ya cargada: la página hace UNA consulta para
//    todas las tarjetas de cada tipo (loadDebtCards / loadPlanCards).
//
// Usan el mismo mapa de tonos que /deudas y /mensualidades (icon-tile.tsx) y
// se adaptan al ancho de SU celda del panel (`@…/widget:`), no al de la
// página. DueBadge resuelve «hoy» al pintar: por eso son de servidor.
//
// Contratos E2E de Inicio: ningún encabezado de aquí puede contener «Cuentas»
// ni «Próximos vencimientos» (los tests localizan esas secciones por él).

// ── Piezas compartidas ────────────────────────────────────────────────────

// Fila-enlace dentro de la tarjeta del gadget (que ya trae su padding). El
// radio y el anillo solo aparecen con foco, separados del texto por el offset.
const ROW_LINK =
  "transition-colors hover:bg-subtle/60 focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none";

// Tinta del icono de cada total: la del tono de sus filas (así el bloque de
// totales hace también de leyenda de los colores de la lista).
const TONE_INK: Record<TileTone, string> = {
  ok: "text-ok",
  accent: "text-brand-ink",
  danger: "text-danger",
  neutral: "text-ink-soft",
};

interface TotalGroup {
  label: string;
  icon: LucideIcon;
  tone: TileTone;
  /** Un total por moneda, de mayor a menor. NO se suman entre sí. */
  totals: { amountMinor: number; currency: DisplayCurrency }[];
}

/** Rellena cada total con su moneda (los helpers puros solo dan el id). */
function withCurrency(
  totals: readonly { currencyId: string; amountMinor: number }[],
  rows: readonly { currencyId: string; currency: DisplayCurrency }[]
): TotalGroup["totals"] {
  const currencyById = new Map(rows.map((row) => [row.currencyId, row.currency]));
  return totals.flatMap((total) => {
    const currency = currencyById.get(total.currencyId);
    return currency ? [{ amountMinor: total.amountMinor, currency }] : [];
  });
}

/**
 * Totales por moneda de un resumen. En un gadget estrecho cada grupo es una
 * fila (rótulo a la izquierda, importes a la derecha): partir 300 px en dos
 * teselas cortaba los importes largos entre la cifra y el código. Con sitio
 * pasan a dos teselas lado a lado, y `stacked` las vuelve a apilar cuando el
 * gadget es tan ancho que los totales van en una columna junto a la lista.
 */
function TotalsBlock({
  groups,
  stacked,
}: {
  groups: readonly TotalGroup[];
  stacked: boolean;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 gap-2",
        groups.length > 1 && "@sm/widget:grid-cols-2",
        stacked && "@3xl/widget:grid-cols-1"
      )}
    >
      {groups.map((group) => {
        const Icon = group.icon;
        return (
          <div
            key={group.label}
            className="flex items-baseline justify-between gap-3 rounded-xl bg-subtle px-3 py-2.5 @sm/widget:block"
          >
            <div className="flex-none text-[11px] font-medium text-muted">
              <Icon
                className={cn(
                  "mr-1 inline size-3 align-[-0.125em]",
                  TONE_INK[group.tone]
                )}
              />
              {group.label}
            </div>
            <div className="min-w-0 text-right @sm/widget:mt-0.5 @sm/widget:text-left">
              {group.totals.map((total, index) => (
                <div
                  key={total.currency.code}
                  className={
                    index === 0
                      ? "money text-base font-semibold text-heading"
                      : "money text-sm font-medium text-ink-soft"
                  }
                >
                  {fmtMinor(total.amountMinor, total.currency)}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Marco común de los dos resúmenes: título con «Ver todas», totales y lista.
 * Estrecho o mediano: totales arriba y lista debajo. Muy ancho (gadget grande
 * en escritorio): totales en una columna a la izquierda y la lista al lado.
 */
function SummaryCard({
  title,
  count,
  href,
  groups,
  emptyNote,
  rows,
}: {
  title: string;
  /** «3 abiertas», «1 activa»: cuántas resume el gadget. */
  count: string;
  href: string;
  groups: readonly TotalGroup[];
  /** Texto si no hay totales ni filas que mostrar. */
  emptyNote: string;
  /** Las filas (ninguna si el gadget es «solo totales»). */
  rows: readonly ReactNode[];
}) {
  const hasTotals = groups.length > 0;
  const hasRows = rows.length > 0;
  const split = hasTotals && hasRows;

  return (
    <Card asChild className="h-full">
      <section>
        <SectionHeader
          size="sm"
          title={title}
          description={count}
          action={{ href, label: "Ver todas" }}
        />
        <div
          className={cn(
            "flex flex-col gap-3",
            split &&
              "@3xl/widget:grid @3xl/widget:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @3xl/widget:items-start @3xl/widget:gap-x-6"
          )}
        >
          {hasTotals && <TotalsBlock groups={groups} stacked={split} />}
          {hasRows && (
            // Los márgenes negativos compensan el padding vertical de la
            // primera y la última fila: la lista queda a ras del marco.
            <div
              className={cn(
                "min-w-0 divide-y divide-line-2",
                split
                  ? "-mb-2.5 border-t border-line-2 pt-1 @3xl/widget:-mt-2.5 @3xl/widget:border-t-0 @3xl/widget:pt-0"
                  : "-my-2.5"
              )}
            >
              {rows}
            </div>
          )}
          {!hasTotals && !hasRows && (
            <p className="text-sm text-muted">{emptyNote}</p>
          )}
        </div>
      </section>
    </Card>
  );
}

// ── Resumen de deudas ─────────────────────────────────────────────────────

const DEBT_FILTER: Record<
  DebtSummaryDirection,
  { direction: DebtDirection | null; href: string }
> = {
  all: { direction: null, href: "/deudas" },
  receivable: { direction: "RECEIVABLE", href: "/deudas?dir=cobrar" },
  payable: { direction: "PAYABLE", href: "/deudas?dir=pagar" },
};

// Mismas palabras que los KPI de /deudas.
const DEBT_TOTAL_LABELS: Record<DebtDirection, string> = {
  RECEIVABLE: "Me deben",
  PAYABLE: "Debo",
};

const DEBT_EMPTY: Record<
  DebtSummaryDirection,
  { title: string; description: string }
> = {
  all: {
    title: "Sin deudas abiertas",
    description: "Las que registres aparecerán aquí con su avance.",
  },
  receivable: {
    title: "Nadie te debe",
    description: "No tienes deudas por cobrar abiertas.",
  },
  payable: {
    title: "No debes nada",
    description: "No tienes deudas por pagar abiertas.",
  },
};

// Fila de deuda en un gadget con sitio (mediano o grande): las mismas piezas
// pasan a una rejilla de cuatro columnas — avatar, quién, avance y pendiente —
// para que el avance no sea una barra de 600 px bajo cada nombre y las cifras
// queden alineadas de una fila a otra (la última columna tiene un mínimo).
// Los envoltorios de línea se «disuelven» (contents) y cada pieza se coloca
// en su celda: así cada dato sigue siendo UN solo nodo en los dos diseños.
const DEBT_LINE_WIDE =
  "@md/widget:grid @md/widget:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(7.5rem,auto)] @md/widget:items-center @md/widget:gap-x-4 @md/widget:gap-y-0.5";

/**
 * Fila de una deuda abierta: UN solo enlace a /deudas/[id] con todo su texto
 * dentro (contacto, descripción, pendiente, avance y próxima cuota). En un
 * gadget estrecho son tres renglones: quién + pendiente, descripción +
 * vencimiento y el avance debajo.
 */
function DebtLine({
  debt,
  showDirection,
}: {
  debt: OpenDebtOverview;
  /** Gadget sin filtrar: la dirección va también en texto, no solo en el
   *  tinte del avatar (los dos tonos apenas se distinguen). */
  showDirection: boolean;
}) {
  const subtitle = showDirection
    ? `${DEBT_DIRECTION_LABELS[debt.direction as DebtDirection] ?? debt.direction} · ${debt.description}`
    : debt.description;
  return (
    <Link
      href={`/deudas/${debt.id}`}
      className={cn("flex items-start gap-3 py-2.5", DEBT_LINE_WIDE, ROW_LINK)}
    >
      <InitialsAvatar
        name={debt.contactName}
        tone={debtTone(debt.direction)}
        className="@md/widget:row-span-2"
      />
      <div className="min-w-0 flex-1 @md/widget:contents">
        <div className="flex items-baseline justify-between gap-3 @md/widget:contents">
          <div className="min-w-0 truncate text-sm font-medium text-heading @md/widget:col-start-2 @md/widget:row-start-1">
            {debt.contactName}
          </div>
          <div className="money flex-none text-right text-[15px] font-semibold whitespace-nowrap text-heading @md/widget:col-start-4 @md/widget:row-start-1">
            {fmtMinor(debt.remainingMinor, debt.currency)}
          </div>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-3 @md/widget:contents">
          <div className="min-w-0 truncate text-xs text-muted @md/widget:col-start-2 @md/widget:row-start-2">
            {subtitle}
          </div>
          {debt.nextDueAt && (
            <DueBadge
              dueAt={debt.nextDueAt}
              icon={false}
              className="flex-none @md/widget:col-start-4 @md/widget:row-start-2 @md/widget:justify-self-end"
            />
          )}
        </div>
        {/* La barra es decorativa (aria-hidden): el % va también en texto. */}
        <div className="mt-2 flex items-center gap-2 @md/widget:col-start-3 @md/widget:row-span-2 @md/widget:row-start-1 @md/widget:mt-0">
          <ProgressBar percent={debt.pct} className="h-1 min-w-0 flex-1" />
          <div className="money w-8 flex-none text-right text-[11px] font-medium text-muted">
            {debt.pct}%
          </div>
        </div>
      </div>
    </Link>
  );
}

/**
 * «Resumen de deudas»: pendiente por moneda («Me deben» / «Debo», sin
 * conversión) y las deudas abiertas más urgentes. Con filtro solo cuenta esa
 * dirección, y «Ver todas» abre /deudas ya filtrada.
 */
export async function DebtsSummaryWidget({
  userId,
  widget,
}: {
  userId: string;
  widget: DashboardWidget;
}) {
  const filterKey = widget.debtDirection ?? "all";
  const { direction, href } = DEBT_FILTER[filterKey];
  // El array viene de un loader con cache(): se filtra y recorta, no se muta.
  const all = await openDebtsOverview(userId);
  const debts = direction
    ? all.filter((debt) => debt.direction === direction)
    : all;

  if (debts.length === 0) {
    return (
      <WidgetPlaceholder
        icon={HandCoins}
        {...DEBT_EMPTY[filterKey]}
        ctaLabel="Nueva deuda"
        ctaHref="/deudas/nueva"
      />
    );
  }

  const directions: DebtDirection[] = direction
    ? [direction]
    : ["RECEIVABLE", "PAYABLE"];
  const groups = directions
    .map(
      (dir): TotalGroup => ({
        label: DEBT_TOTAL_LABELS[dir],
        icon: debtIcon(dir),
        tone: debtTone(dir),
        totals: withCurrency(pendingByCurrency(debts, dir), debts),
      })
    )
    .filter((group) => group.totals.length > 0);

  return (
    <SummaryCard
      title="Deudas"
      count={`${debts.length} ${debts.length === 1 ? "abierta" : "abiertas"}`}
      href={href}
      groups={groups}
      emptyNote="Nada pendiente por ahora."
      // Ya llegan ordenadas por urgencia (vencimiento más cercano primero).
      rows={debts
        .slice(0, widget.rows ?? DEFAULT_SUMMARY_ROWS)
        .map((debt) => (
          <DebtLine
            key={debt.id}
            debt={debt}
            showDirection={direction === null}
          />
        ))}
    />
  );
}

// ── Tarjeta de deuda ──────────────────────────────────────────────────────

export interface DebtCardData {
  id: string;
  contactName: string;
  description: string;
  direction: string;
  status: string;
  currency: DisplayCurrency;
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  pct: number;
  /** Próxima cuota pendiente; null si no hay plan o la deuda está cerrada. */
  nextDueAt: Date | null;
}

/**
 * Deudas de las «Tarjetas de deuda» de Inicio: UNA consulta para todas, sea
 * cual sea su estado (una deuda saldada sigue resolviendo y la tarjeta lo
 * dice). Acotada al usuario: un id ajeno simplemente no aparece.
 */
export async function loadDebtCards(
  userId: string,
  ids: readonly string[]
): Promise<Map<string, DebtCardData>> {
  const debts = await prisma.debt.findMany({
    where: { userId, id: { in: [...new Set(ids)] } },
    select: {
      id: true,
      direction: true,
      status: true,
      description: true,
      totalMinor: true,
      contact: { select: { name: true } },
      currency: { select: { code: true, decimalPlaces: true } },
      payments: { select: { amountMinor: true } },
      // Solo hace falta la primera cuota pendiente de cada plan activo.
      plans: {
        where: { active: true },
        select: {
          installments: {
            where: { status: "PENDING" },
            select: { dueAt: true, status: true },
            orderBy: { dueAt: "asc" },
            take: 1,
          },
        },
      },
    },
  });

  return new Map(
    debts.map((debt): [string, DebtCardData] => {
      const next =
        debt.status === "OPEN"
          ? nextPending(debt.plans.flatMap((plan) => plan.installments))
          : null;
      return [
        debt.id,
        {
          id: debt.id,
          contactName: debt.contact.name,
          description: debt.description,
          direction: debt.direction,
          status: debt.status,
          currency: debt.currency,
          totalMinor: debt.totalMinor,
          ...debtProgress(debt.totalMinor, sumAmounts(debt.payments)),
          nextDueAt: next?.dueAt ?? null,
        },
      ];
    })
  );
}

/**
 * «Tarjeta de deuda»: una deuda concreta con su pendiente, el avance del
 * abonado y la próxima cuota. Cerrada, la cifra pasa a ser su estado
 * («Saldada» / «Cancelada»): nunca las dos cosas.
 */
export function DebtCardWidget({ debt }: { debt: DebtCardData | undefined }) {
  if (!debt) {
    return (
      <WidgetPlaceholder
        icon={HandCoins}
        title="Deuda no disponible"
        description="Ya no existe. Elige otra o quita este gadget desde «Personalizar Inicio»."
      />
    );
  }

  const open = debt.status === "OPEN";
  const href = `/deudas/${debt.id}`;

  return (
    <Card asChild className="h-full">
      <section>
        {/* Con sitio, la cifra sube a la derecha de la cabecera. */}
        <div className="@md/widget:flex @md/widget:items-center @md/widget:justify-between @md/widget:gap-4">
          <div className="flex min-w-0 items-center gap-3 @md/widget:flex-1">
            <InitialsAvatar
              name={debt.contactName}
              tone={debtTone(debt.direction, debt.status)}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <Link
                href={href}
                className="block truncate text-sm font-semibold text-heading hover:text-brand-ink"
              >
                {debt.contactName}
              </Link>
              <div className="truncate text-xs text-muted">
                {debt.description}
              </div>
            </div>
            <Badge className="flex-none">
              {DEBT_DIRECTION_LABELS[debt.direction as DebtDirection] ??
                debt.direction}
            </Badge>
          </div>
          <div
            className={cn(
              "money mt-3 text-xl font-semibold tracking-tight @md/widget:mt-0 @md/widget:flex-none",
              open
                ? "text-heading"
                : debt.status === "PAID"
                  ? "text-ok"
                  : "text-muted"
            )}
          >
            {open
              ? fmtMinor(debt.remainingMinor, debt.currency)
              : (DEBT_STATUS_LABELS[debt.status as DebtStatus] ?? debt.status)}
          </div>
        </div>

        {/* La frase entera en UN elemento, como en /deudas y en su detalle. */}
        <div className="mt-1 text-xs text-muted @md/widget:mt-3">
          {abonadoLabel(
            fmtMinor(debt.paidMinor, debt.currency),
            fmtMinor(debt.totalMinor, debt.currency),
            debt.pct
          )}
        </div>
        <ProgressBar percent={debt.pct} className="mt-2" />

        {open && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {debt.nextDueAt && (
              <DueBadge
                dueAt={debt.nextDueAt}
                prefix="Próxima cuota"
                className="whitespace-normal"
              />
            )}
            <Link
              href={href}
              className={buttonVariants({ variant: "chip", size: "sm" })}
            >
              <Plus className="size-3.5" />
              Registrar abono
            </Link>
          </div>
        )}
      </section>
    </Card>
  );
}

// ── Resumen de mensualidades ──────────────────────────────────────────────

const PLAN_FILTER: Record<
  PlanSummaryKind,
  { kind: PlanKind | null; href: string }
> = {
  all: { kind: null, href: "/mensualidades" },
  pay: { kind: "PAY", href: "/mensualidades?tipo=pagar" },
  collect: { kind: "COLLECT", href: "/mensualidades?tipo=cobrar" },
};

// Mismas palabras que los KPI de /mensualidades.
const PLAN_TOTAL_LABELS: Record<PlanKind, string> = {
  PAY: "Pago al mes",
  COLLECT: "Cobro al mes",
};

const PLAN_EMPTY: Record<
  PlanSummaryKind,
  { title: string; description: string }
> = {
  all: {
    title: "Sin mensualidades activas",
    description: "Crea una y aquí verás sus próximos vencimientos.",
  },
  pay: {
    title: "Sin pagos fijos",
    description: "No tienes mensualidades que pagar activas.",
  },
  collect: {
    title: "Sin cobros fijos",
    description: "No tienes mensualidades que cobrar activas.",
  },
};

/** «1 saldada» / «3 saldadas», como en /mensualidades. */
function paidLabel(count: number): string {
  return `${count} saldada${count === 1 ? "" : "s"}`;
}

/**
 * Fila de una mensualidad: UN solo enlace a /mensualidades/[id] con la
 * descripción, el contacto, el monto de la próxima cuota y su vencimiento.
 */
function PlanLine({
  plan,
  showKind,
}: {
  plan: ActivePlanOverview;
  /** Gadget sin filtrar: «Pago» / «Cobro» también en texto, no solo en la
   *  flecha y el tinte de la tesela. */
  showKind: boolean;
}) {
  const { next } = plan;
  const contact = plan.contactName ?? "Sin contacto";
  const subtitle = showKind
    ? `${PLAN_KIND_LABELS[plan.kind as PlanKind] ?? plan.kind} · ${contact}`
    : contact;
  return (
    <Link
      href={`/mensualidades/${plan.id}`}
      className={cn("flex items-center gap-3 py-2.5", ROW_LINK)}
    >
      <IconTile
        icon={planIcon(plan.kind)}
        tone={planTone(plan.kind, {
          overdue: next !== null && daysUntil(next.dueAt) < 0,
        })}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0 truncate text-sm font-medium text-heading">
            {plan.description}
          </div>
          <div className="money flex-none text-[15px] font-semibold whitespace-nowrap text-heading">
            {fmtMinor(next?.amountMinor ?? plan.amountMinor, plan.currency)}
          </div>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-3">
          <div className="min-w-0 truncate text-xs text-muted">
            {subtitle}
          </div>
          {next && (
            <DueBadge dueAt={next.dueAt} icon={false} className="flex-none" />
          )}
        </div>
      </div>
    </Link>
  );
}

/**
 * «Resumen de mensualidades»: compromiso mensual por moneda («Pago al mes» /
 * «Cobro al mes», equivalente mensual de cada frecuencia) y las próximas
 * cuotas por urgencia. Con filtro solo cuenta ese tipo.
 */
export async function PlansSummaryWidget({
  userId,
  widget,
}: {
  userId: string;
  widget: DashboardWidget;
}) {
  const filterKey = widget.planKind ?? "all";
  const { kind, href } = PLAN_FILTER[filterKey];
  // El array viene de un loader con cache(): se filtra y recorta, no se muta.
  const all = await activePlansOverview(userId);
  const plans = kind ? all.filter((plan) => plan.kind === kind) : all;

  if (plans.length === 0) {
    return (
      <WidgetPlaceholder
        icon={CalendarClock}
        {...PLAN_EMPTY[filterKey]}
        ctaLabel="Nueva mensualidad"
        ctaHref="/mensualidades/nueva"
      />
    );
  }

  const kinds: PlanKind[] = kind ? [kind] : ["PAY", "COLLECT"];
  const groups = kinds
    .map(
      (planKind): TotalGroup => ({
        label: PLAN_TOTAL_LABELS[planKind],
        icon: planIcon(planKind),
        tone: planTone(planKind),
        totals: withCurrency(
          monthlyCommitmentByCurrency(
            plans.filter((plan) => plan.kind === planKind)
          ),
          plans
        ),
      })
    )
    .filter((group) => group.totals.length > 0);

  return (
    <SummaryCard
      title="Mensualidades"
      count={`${plans.length} ${plans.length === 1 ? "activa" : "activas"}`}
      href={href}
      groups={groups}
      emptyNote="Sin cuotas pendientes por ahora."
      rows={upcomingPlans(
        plans,
        kind,
        widget.rows ?? DEFAULT_SUMMARY_ROWS
      ).map((plan) => (
        <PlanLine key={plan.id} plan={plan} showKind={kind === null} />
      ))}
    />
  );
}

// ── Tarjeta de mensualidad ────────────────────────────────────────────────

export interface PlanCardData {
  id: string;
  description: string;
  kind: string;
  frequency: string;
  active: boolean;
  amountMinor: number;
  currency: DisplayCurrency;
  /** Contacto efectivo: el del plan o el de su deuda. */
  contactName: string | null;
  /** Cuotas ya saldadas. */
  paidCount: number;
  next: { dueAt: Date; amountMinor: number } | null;
}

/**
 * Mensualidades de las «Tarjetas de mensualidad» de Inicio: UNA consulta para
 * todas (activas o finalizadas), con su próxima cuota pendiente y el número
 * de cuotas saldadas. Acotada al usuario.
 */
export async function loadPlanCards(
  userId: string,
  ids: readonly string[]
): Promise<Map<string, PlanCardData>> {
  const plans = await prisma.paymentPlan.findMany({
    where: { userId, id: { in: [...new Set(ids)] } },
    select: {
      id: true,
      kind: true,
      description: true,
      amountMinor: true,
      frequency: true,
      active: true,
      currency: { select: { code: true, decimalPlaces: true } },
      contact: { select: { name: true } },
      debt: { select: { contact: { select: { name: true } } } },
      installments: {
        where: { status: "PENDING" },
        select: { dueAt: true, amountMinor: true },
        orderBy: { dueAt: "asc" },
        take: 1,
      },
      _count: { select: { installments: { where: { status: "PAID" } } } },
    },
  });

  return new Map(
    plans.map((plan): [string, PlanCardData] => [
      plan.id,
      {
        id: plan.id,
        description: plan.description,
        kind: plan.kind,
        frequency: plan.frequency,
        active: plan.active,
        amountMinor: plan.amountMinor,
        currency: plan.currency,
        contactName: planContactName(plan),
        paidCount: plan._count.installments,
        // Una mensualidad finalizada no tiene «próxima cuota» que anunciar.
        next: plan.active ? (plan.installments[0] ?? null) : null,
      },
    ])
  );
}

/**
 * «Tarjeta de mensualidad»: un plan concreto con su cuota, cuándo vence la
 * próxima y cuántas lleva saldadas. Solo lectura: «Pagar» / «Cobrar» abren la
 * mensualidad, que es donde se elige la cuenta y se salda.
 */
export function PlanCardWidget({ plan }: { plan: PlanCardData | undefined }) {
  if (!plan) {
    return (
      <WidgetPlaceholder
        icon={CalendarClock}
        title="Mensualidad no disponible"
        description="Ya no existe. Elige otra o quita este gadget desde «Personalizar Inicio»."
      />
    );
  }

  const { next } = plan;
  const href = `/mensualidades/${plan.id}`;
  const KindIcon = planIcon(plan.kind);

  return (
    <Card asChild className="h-full">
      <section>
        {/* Con sitio, la cifra sube a la derecha de la cabecera. */}
        <div className="@md/widget:flex @md/widget:items-center @md/widget:justify-between @md/widget:gap-4">
          <div className="flex min-w-0 items-center gap-3 @md/widget:flex-1">
            <IconTile
              icon={KindIcon}
              tone={planTone(plan.kind, {
                active: plan.active,
                overdue: next !== null && daysUntil(next.dueAt) < 0,
              })}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <Link
                href={href}
                className="block truncate text-sm font-semibold text-heading hover:text-brand-ink"
              >
                {plan.description}
              </Link>
              <div className="truncate text-xs text-muted">
                {PLAN_KIND_LABELS[plan.kind as PlanKind] ?? plan.kind}
                {" · "}
                {FREQUENCY_LABELS[plan.frequency as Frequency] ??
                  plan.frequency}
                {" · "}
                {plan.contactName ?? "Sin contacto"}
              </div>
            </div>
            {!plan.active && (
              <Badge variant="neutral" className="flex-none">
                Finalizada
              </Badge>
            )}
          </div>
          <div className="money mt-3 text-xl font-semibold tracking-tight text-heading @md/widget:mt-0 @md/widget:flex-none">
            {fmtMinor(plan.amountMinor, plan.currency)}
          </div>
        </div>

        {plan.active && (
          <div className="mt-1 text-xs text-muted @md/widget:mt-3">
            {next
              ? `Próxima cuota · ${fmtDate(next.dueAt)}`
              : "Sin cuota pendiente"}
          </div>
        )}

        {(next || plan.paidCount > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {next && <DueBadge dueAt={next.dueAt} />}
              {plan.paidCount > 0 && (
                <span className="text-xs text-muted">
                  {paidLabel(plan.paidCount)}
                </span>
              )}
            </div>
            {next && (
              <Link
                href={href}
                className={buttonVariants({ variant: "chip", size: "sm" })}
              >
                <KindIcon className="size-3.5" />
                {plan.kind === "COLLECT" ? "Cobrar" : "Pagar"}
              </Link>
            )}
          </div>
        )}
      </section>
    </Card>
  );
}
