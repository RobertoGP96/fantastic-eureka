import Link from "next/link";
import { CalendarClock, Plus } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatGrid } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { CommitmentsNav } from "@/components/commitments-nav";
import {
  PlanHistoryRow,
  PlanRow,
  type PlanRowData,
} from "@/components/plan-row";
import {
  TotalsStatCard,
  type CurrencyTotal,
} from "@/components/totals-stat-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ListCard } from "@/components/ui/list";
import { SegmentedLinks } from "@/components/ui/segmented";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { daysUntil } from "@/lib/dates";
import { debtProgress, settleDefaultMinor, sumAmounts } from "@/lib/debts-core";
import {
  comparePlansByUrgency,
  monthlyCommitmentByCurrency,
  planContactName,
} from "@/lib/plans-core";
import type { PlanKind } from "@/lib/domain";

export const dynamic = "force-dynamic";

// Una cuota se salda desde la propia lista si ya venció o vence dentro de
// esta ventana: es lo que permite despachar varias mensualidades de una vez.
const SETTLE_WINDOW_DAYS = 7;

const FILTERS = [
  { value: "todas", label: "Todas", href: "/mensualidades" },
  { value: "pagar", label: "Que pago", href: "/mensualidades?tipo=pagar" },
  { value: "cobrar", label: "Que cobro", href: "/mensualidades?tipo=cobrar" },
] as const;

// Vacíos que dependen del filtro: con «Que cobro» elegido y solo pagos, la
// página decía «Sin mensualidades» aunque las hubiera.
const NO_MATCH: Record<PlanKind, { title: string; description: string }> = {
  PAY: {
    title: "No pagas ninguna mensualidad",
    description: "Todas las que tienes registradas son de cobro.",
  },
  COLLECT: {
    title: "No cobras ninguna mensualidad",
    description: "Todas las que tienes registradas son de pago.",
  },
};
const NONE_ACTIVE: Record<PlanKind | "ALL", string> = {
  ALL: "Todas tus mensualidades están finalizadas.",
  PAY: "Las que pagabas ya están finalizadas.",
  COLLECT: "Las que cobrabas ya están finalizadas.",
};

export default async function MensualidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string }>;
}) {
  const user = await requireSessionUser();
  const { tipo } = await searchParams;
  const kindFilter: PlanKind | null =
    tipo === "pagar" ? "PAY" : tipo === "cobrar" ? "COLLECT" : null;

  const [plans, accounts] = await Promise.all([
    prisma.paymentPlan.findMany({
      where: { userId: user.id },
      include: {
        currency: true,
        contact: { select: { name: true } },
        debt: {
          select: {
            id: true,
            totalMinor: true,
            accountId: true,
            contact: { select: { name: true } },
            payments: { select: { amountMinor: true } },
          },
        },
        // De las cuotas solo hacen falta la pendiente (hay una a la vez) y
        // cuántas se saldaron: cargarlas todas eran 52 filas al año por cada
        // plan semanal, finalizados incluidos.
        installments: {
          where: { status: "PENDING" },
          select: { id: true, dueAt: true, amountMinor: true },
          orderBy: { dueAt: "asc" },
          take: 1,
        },
        _count: {
          select: { installments: { where: { status: "PAID" } } },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.account.findMany({
      where: { userId: user.id, archived: false },
      select: { id: true, name: true, currencyId: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  // Cuentas por moneda: una cuota solo se salda desde una cuenta de la suya.
  const accountsByCurrency = new Map<string, { id: string; name: string }[]>();
  for (const account of accounts) {
    const list = accountsByCurrency.get(account.currencyId) ?? [];
    list.push({ id: account.id, name: account.name });
    accountsByCurrency.set(account.currencyId, list);
  }

  const visible = kindFilter
    ? plans.filter((plan) => plan.kind === kindFilter)
    : plans;

  const entries = visible.map((plan) => {
    const next = plan.installments[0] ?? null;
    const days = next ? daysUntil(next.dueAt) : null;
    // En un plan de deuda no se puede cobrar más de lo pendiente: el monto
    // propuesto se recorta igual que en /deudas/[id].
    const debtRemaining = plan.debt
      ? debtProgress(plan.debt.totalMinor, sumAmounts(plan.debt.payments))
          .remainingMinor
      : null;
    const row: PlanRowData = {
      id: plan.id,
      description: plan.description,
      kind: plan.kind,
      frequency: plan.frequency,
      active: plan.active,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
      contactName: planContactName(plan),
      paidCount: plan._count.installments,
      overdue: days !== null && days < 0,
      next,
      settleAmountMinor: next
        ? settleDefaultMinor(next.amountMinor, debtRemaining)
        : null,
      settleAccountId: plan.accountId ?? plan.debt?.accountId ?? null,
    };
    return {
      plan,
      row,
      // Lo que pide comparePlansByUrgency.
      nextDueAt: next?.dueAt ?? null,
      description: plan.description,
      canSettle: days !== null && days <= SETTLE_WINDOW_DAYS,
    };
  });

  const active = entries
    .filter((entry) => entry.plan.active)
    .sort(comparePlansByUrgency);
  const ended = entries.filter((entry) => !entry.plan.active);

  // Compromiso mensual: el equivalente a un mes de cada plan activo,
  // separado por dirección porque uno sale de las cuentas y el otro entra.
  const activePlans = active.map((entry) => entry.plan);
  const currencyById = new Map(plans.map((p) => [p.currencyId, p.currency]));
  const totalsFor = (kind: PlanKind): CurrencyTotal[] =>
    monthlyCommitmentByCurrency(
      activePlans.filter((p) => p.kind === kind)
    ).flatMap((total) => {
      const currency = currencyById.get(total.currencyId);
      return currency ? [{ amountMinor: total.amountMinor, currency }] : [];
    });
  const payTotals = totalsFor("PAY");
  const collectTotals = totalsFor("COLLECT");
  // Con una sola dirección (lo normal al filtrar) solo hay un KPI: en móvil
  // ocupa las dos columnas en vez de dejar media fila vacía.
  const loneStat =
    payTotals.length === 0 || collectTotals.length === 0
      ? "col-span-2 @2xl/main:col-span-1"
      : undefined;
  const overdueCount = active.filter((entry) => entry.row.overdue).length;
  // En escritorio el formulario de saldar va a la derecha de su fila. Si
  // alguna lo lleva, TODAS reservan esa columna: así los montos quedan
  // alineados entre filas con y sin formulario.
  const settleColumn = active.some((entry) => entry.canSettle);

  return (
    <Page>
      <ScreenHeader
        title="Mensualidades"
        subtitle={`${active.length} activa${active.length === 1 ? "" : "s"}`}
        actions={
          <Link
            href="/mensualidades/nueva"
            className={buttonVariants({ size: "sm" })}
          >
            <Plus className="size-3.5" />
            Nueva mensualidad
          </Link>
        }
      >
        {overdueCount > 0 && (
          <Badge variant="danger">{overdueCount} con cuota vencida</Badge>
        )}
      </ScreenHeader>

      <PageBody>
        <CommitmentsNav current="mensualidades" />

        {(payTotals.length > 0 || collectTotals.length > 0) && (
          <StatGrid cols={2}>
            <TotalsStatCard
              label="Pago al mes"
              totals={payTotals}
              className={loneStat}
            />
            <TotalsStatCard
              label="Cobro al mes"
              totals={collectTotals}
              className={loneStat}
            />
          </StatGrid>
        )}

        <SegmentedLinks
          ariaLabel="Filtrar mensualidades"
          options={FILTERS}
          current={
            kindFilter === "PAY"
              ? "pagar"
              : kindFilter === "COLLECT"
                ? "cobrar"
                : "todas"
          }
          className="self-start"
        />

        {plans.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="Sin mensualidades"
            description="Renta, suscripciones, cuotas fijas… crea una y te avisamos de cada vencimiento."
            ctaLabel="Nueva mensualidad"
            ctaHref="/mensualidades/nueva"
          />
        ) : kindFilter && entries.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title={NO_MATCH[kindFilter].title}
            description={NO_MATCH[kindFilter].description}
            ctaLabel="Ver todas"
            ctaHref="/mensualidades"
          />
        ) : active.length === 0 ? (
          // Solo quedan finalizadas: sin esta línea la página saltaba del
          // filtro a «Finalizadas» sin decir que no hay nada en curso.
          <EmptyState
            compact
            icon={CalendarClock}
            title="Sin mensualidades activas"
            description={NONE_ACTIVE[kindFilter ?? "ALL"]}
          />
        ) : (
          <ListCard>
            {active.map(({ plan, row, canSettle }) => (
              <PlanRow
                key={plan.id}
                row={row}
                settle={
                  canSettle
                    ? { accounts: accountsByCurrency.get(plan.currencyId) ?? [] }
                    : null
                }
                settleColumn={settleColumn}
              />
            ))}
          </ListCard>
        )}

        {ended.length > 0 && (
          <section>
            <SectionHeader title="Finalizadas" />
            <ListCard>
              {ended.map(({ plan, row }) => (
                <PlanHistoryRow key={plan.id} row={row} />
              ))}
            </ListCard>
          </section>
        )}
      </PageBody>
    </Page>
  );
}
