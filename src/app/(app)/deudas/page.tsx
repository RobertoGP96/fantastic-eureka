import Link from "next/link";
import { HandCoins, Plus } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatGrid } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { CommitmentsNav } from "@/components/commitments-nav";
import {
  DebtHistoryRow,
  DebtRow,
  type DebtRowData,
} from "@/components/debt-row";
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
import {
  compareDebtsByUrgency,
  debtProgress,
  pendingByCurrency,
  sumAmounts,
} from "@/lib/debts-core";
import { nextPending } from "@/lib/plans-core";
import type { DebtDirection } from "@/lib/domain";

export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "todas", label: "Todas", href: "/deudas" },
  { value: "cobrar", label: "Por cobrar", href: "/deudas?dir=cobrar" },
  { value: "pagar", label: "Por pagar", href: "/deudas?dir=pagar" },
] as const;

// Vacíos que dependen del filtro: con «Por pagar» elegido y solo deudas por
// cobrar, la página decía «Sin deudas registradas» aunque las hubiera.
const NO_MATCH: Record<DebtDirection, { title: string; description: string }> =
  {
    RECEIVABLE: {
      title: "Sin deudas por cobrar",
      description: "Todas las que tienes registradas son por pagar.",
    },
    PAYABLE: {
      title: "Sin deudas por pagar",
      description: "Todas las que tienes registradas son por cobrar.",
    },
  };
const NONE_OPEN: Record<DebtDirection | "ALL", string> = {
  ALL: "Todas tus deudas están saldadas o canceladas.",
  RECEIVABLE: "Ninguna deuda por cobrar sigue abierta.",
  PAYABLE: "Ninguna deuda por pagar sigue abierta.",
};

export default async function DeudasPage({
  searchParams,
}: {
  searchParams: Promise<{ dir?: string }>;
}) {
  const user = await requireSessionUser();
  const { dir } = await searchParams;
  // Sin filtro por defecto: se ven TODAS las deudas, en ambas direcciones.
  const direction: DebtDirection | null =
    dir === "pagar" ? "PAYABLE" : dir === "cobrar" ? "RECEIVABLE" : null;

  // Sin filtro de estado: las saldadas/canceladas se quedan en el historial.
  // Tampoco de dirección: se filtra aquí abajo, en memoria, para poder
  // distinguir «no hay deudas» de «ninguna coincide con el filtro».
  const debts = await prisma.debt.findMany({
    where: { userId: user.id },
    include: {
      contact: { select: { name: true } },
      currency: true,
      payments: { select: { amountMinor: true } },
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
    orderBy: { createdAt: "desc" },
  });

  const visible = direction
    ? debts.filter((debt) => debt.direction === direction)
    : debts;

  // currencyId acompaña a la fila solo para agrupar los totales por moneda.
  const rows = visible.map((debt): DebtRowData & { currencyId: string } => {
    const next = nextPending(debt.plans.flatMap((plan) => plan.installments));
    return {
      id: debt.id,
      contactName: debt.contact.name,
      description: debt.description,
      direction: debt.direction,
      status: debt.status,
      currency: debt.currency,
      currencyId: debt.currencyId,
      totalMinor: debt.totalMinor,
      ...debtProgress(debt.totalMinor, sumAmounts(debt.payments)),
      nextDueAt: next?.dueAt ?? null,
    };
  });

  // Abiertas por urgencia: la de cuota vencida o más próxima arriba, y no
  // enterrada bajo las creadas después. Las cerradas, de la más reciente
  // a la más antigua (el orden de la consulta).
  const open = rows
    .filter((row) => row.status === "OPEN")
    .sort(compareDebtsByUrgency);
  const closed = rows.filter((row) => row.status !== "OPEN");
  const overdueCount = open.filter(
    (row) => row.nextDueAt !== null && daysUntil(row.nextDueAt) < 0
  ).length;

  // Pendiente por moneda de una dirección, de mayor a menor. Las monedas no
  // se suman entre sí: cada una es una línea del KPI.
  const currencyById = new Map(
    debts.map((debt) => [debt.currencyId, debt.currency])
  );
  const totalsFor = (wanted: DebtDirection): CurrencyTotal[] =>
    pendingByCurrency(open, wanted).flatMap((total) => {
      const currency = currencyById.get(total.currencyId);
      return currency ? [{ amountMinor: total.amountMinor, currency }] : [];
    });
  const receivableTotals = totalsFor("RECEIVABLE");
  const payableTotals = totalsFor("PAYABLE");
  // Con una sola dirección (lo normal al filtrar) solo hay un KPI: en móvil
  // ocupa las dos columnas en vez de dejar media fila vacía.
  const loneStat =
    receivableTotals.length === 0 || payableTotals.length === 0
      ? "col-span-2 @2xl/main:col-span-1"
      : undefined;

  return (
    <Page>
      <ScreenHeader
        title="Deudas"
        subtitle={`${open.length} abierta${open.length === 1 ? "" : "s"}`}
        actions={
          <Link href="/deudas/nueva" className={buttonVariants({ size: "sm" })}>
            <Plus className="size-3.5" />
            Nueva deuda
          </Link>
        }
      >
        {overdueCount > 0 && (
          <Badge variant="danger">{overdueCount} con cuota vencida</Badge>
        )}
      </ScreenHeader>

      <PageBody>
        <CommitmentsNav current="deudas" />

        {(receivableTotals.length > 0 || payableTotals.length > 0) && (
          <StatGrid cols={2}>
            <TotalsStatCard
              label="Me deben"
              totals={receivableTotals}
              className={loneStat}
            />
            <TotalsStatCard
              label="Debo"
              totals={payableTotals}
              className={loneStat}
            />
          </StatGrid>
        )}

        <SegmentedLinks
          ariaLabel="Filtrar deudas"
          options={FILTERS}
          current={
            direction === "PAYABLE"
              ? "pagar"
              : direction === "RECEIVABLE"
                ? "cobrar"
                : "todas"
          }
          className="self-start"
        />

        {debts.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title="Sin deudas registradas"
            description="Anota lo que te deben o lo que debes para llevar el control de abonos y vencimientos."
            ctaLabel="Nueva deuda"
            ctaHref="/deudas/nueva"
          />
        ) : direction && rows.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title={NO_MATCH[direction].title}
            description={NO_MATCH[direction].description}
            ctaLabel="Ver todas"
            ctaHref="/deudas"
          />
        ) : open.length === 0 ? (
          // Solo quedan cerradas: sin esta línea la página saltaba del filtro
          // al «Historial» sin decir que no hay nada pendiente.
          <EmptyState
            compact
            icon={HandCoins}
            title="Sin deudas abiertas"
            description={NONE_OPEN[direction ?? "ALL"]}
          />
        ) : (
          <ListCard>
            {open.map((row) => (
              <DebtRow key={row.id} row={row} />
            ))}
          </ListCard>
        )}

        {closed.length > 0 && (
          <section>
            <SectionHeader title="Historial" />
            <ListCard>
              {closed.map((row) => (
                <DebtHistoryRow key={row.id} row={row} />
              ))}
            </ListCard>
          </section>
        )}
      </PageBody>
    </Page>
  );
}
