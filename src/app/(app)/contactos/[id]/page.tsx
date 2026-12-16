import { notFound } from "next/navigation";
import { CalendarClock, HandCoins } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard, StatGrid } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import {
  DebtHistoryRow,
  DebtRow,
  type DebtRowData,
} from "@/components/debt-row";
import {
  PlanHistoryRow,
  PlanRow,
  type PlanRowData,
} from "@/components/plan-row";
import {
  TotalsStatCard,
  type CurrencyTotal,
} from "@/components/totals-stat-card";
import { TxList } from "@/components/tx-list";
import { Card } from "@/components/ui/card";
import { ListCard } from "@/components/ui/list";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { daysUntil } from "@/lib/dates";
import { debtProgress, pendingByCurrency, sumAmounts } from "@/lib/debts-core";
import { fmtDate } from "@/lib/format";
import {
  comparePlansByUrgency,
  nextPending,
  planContactName,
} from "@/lib/plans-core";
import { toTxRow } from "@/lib/tx-rows";
import type { DebtDirection } from "@/lib/domain";
import { contactSubtitle } from "../contact-view";
import { ContactEditor } from "./contact-editor";
import { ContactMerge } from "./contact-merge";

export const dynamic = "force-dynamic";

const RECENT_MOVEMENTS = 20;

// Los KPIs van en una rejilla de 2 columnas en móvil. Si son 1 o 3, el último
// (impar) ocupa la fila entera en vez de dejar media fila vacía. Va en CSS
// porque cuáles se pintan depende de los datos (sin totales no hay tarjeta).
const STAT = "last:odd:col-span-2 @2xl/main:last:odd:col-span-1";

export default async function ContactoDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  // Plan «de este contacto»: el suyo o, si no lleva contacto propio, el de
  // una deuda suya — la misma regla que planContactId y que la lista.
  const ownPlan = {
    OR: [{ contactId: id }, { contactId: null, debt: { contactId: id } }],
  };

  // Cuatro consultas fijas en una sola ida a la BD. La primera trae TODOS
  // los contactos del usuario: de ahí salen este (un id ajeno o inexistente
  // no aparece → 404) y los destinos posibles de «Fusionar». Las otras tres
  // van acotadas por userId, así que para un id ajeno vuelven vacías.
  const [contacts, debts, plans, transactions] = await Promise.all([
    prisma.contact.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, phone: true, note: true },
      orderBy: { name: "asc" },
    }),
    prisma.debt.findMany({
      where: { userId: user.id, contactId: id },
      include: {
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
    }),
    prisma.paymentPlan.findMany({
      where: { userId: user.id, ...ownPlan },
      include: {
        currency: true,
        contact: { select: { name: true } },
        debt: { select: { contact: { select: { name: true } } } },
        installments: {
          select: { id: true, dueAt: true, amountMinor: true, status: true },
          orderBy: { dueAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Movimientos que nacieron de un abono a sus deudas o de una cuota de
    // sus mensualidades. Del más reciente al más antiguo, tal cual.
    prisma.transaction.findMany({
      where: {
        userId: user.id,
        OR: [
          { debtPayment: { debt: { contactId: id } } },
          { installment: { plan: ownPlan } },
        ],
      },
      include: {
        account: { select: { name: true } },
        counterAccount: { select: { name: true } },
        currency: { select: { code: true, decimalPlaces: true } },
        counterCurrency: { select: { code: true, decimalPlaces: true } },
        category: { select: { name: true } },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: RECENT_MOVEMENTS,
    }),
  ]);

  const contact = contacts.find((candidate) => candidate.id === id);
  if (!contact) notFound();
  const others = contacts
    .filter((candidate) => candidate.id !== contact.id)
    .map((candidate) => ({ id: candidate.id, name: candidate.name }));

  // currencyId acompaña a la fila solo para agrupar los totales por moneda.
  const debtRows = debts.map((debt): DebtRowData & { currencyId: string } => {
    const next = nextPending(debt.plans.flatMap((plan) => plan.installments));
    return {
      id: debt.id,
      contactName: contact.name,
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
  const openDebts = debtRows.filter((row) => row.status === "OPEN");
  const closedDebts = debtRows.filter((row) => row.status !== "OPEN");

  const planEntries = plans.map((plan) => {
    const next = nextPending(plan.installments);
    const row: PlanRowData = {
      id: plan.id,
      description: plan.description,
      kind: plan.kind,
      frequency: plan.frequency,
      active: plan.active,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
      contactName: planContactName(plan),
      paidCount: plan.installments.filter((inst) => inst.status === "PAID")
        .length,
      overdue: plan.installments.some(
        (inst) => inst.status === "PENDING" && daysUntil(inst.dueAt) < 0
      ),
      next: next
        ? { id: next.id, dueAt: next.dueAt, amountMinor: next.amountMinor }
        : null,
      // Aquí las cuotas no se saldan (eso es /mensualidades y el detalle de
      // cada una): la fila solo informa y enlaza.
      settleAmountMinor: null,
      settleAccountId: null,
    };
    return {
      row,
      // Lo que pide comparePlansByUrgency.
      nextDueAt: next?.dueAt ?? null,
      description: plan.description,
    };
  });
  const activePlans = planEntries
    .filter((entry) => entry.row.active)
    .sort(comparePlansByUrgency);
  const endedPlans = planEntries.filter((entry) => !entry.row.active);
  // Las activas vienen ordenadas por urgencia: la primera con cuota manda.
  const nextDueAt = activePlans[0]?.nextDueAt ?? null;

  // Pendiente por moneda de sus deudas abiertas. Las monedas no se suman
  // entre sí: cada una es una línea del KPI.
  const currencyById = new Map(
    debts.map((debt) => [debt.currencyId, debt.currency])
  );
  const totalsFor = (wanted: DebtDirection): CurrencyTotal[] =>
    pendingByCurrency(openDebts, wanted).flatMap((total) => {
      const currency = currencyById.get(total.currencyId);
      return currency ? [{ amountMinor: total.amountMinor, currency }] : [];
    });
  const receivableTotals = totalsFor("RECEIVABLE");
  const payableTotals = totalsFor("PAYABLE");
  const statCount =
    (receivableTotals.length > 0 ? 1 : 0) +
    (payableTotals.length > 0 ? 1 : 0) +
    (activePlans.length > 0 ? 1 : 0);

  const txRows = transactions.map((tx) => toTxRow(tx));

  return (
    <Page>
      <ScreenHeader
        title={contact.name}
        subtitle={contactSubtitle(contact.phone, contact.note) ?? undefined}
        backHref="/contactos"
      />

      <PageBody>
        {statCount > 0 && (
          <StatGrid cols={statCount === 3 ? 3 : 2}>
            <TotalsStatCard
              label="Me debe"
              totals={receivableTotals}
              className={STAT}
            />
            <TotalsStatCard
              label="Le debo"
              totals={payableTotals}
              className={STAT}
            />
            {activePlans.length > 0 && (
              <StatCard
                label="Mensualidades activas"
                value={activePlans.length}
                hint={
                  nextDueAt
                    ? `Próxima cuota: ${fmtDate(nextDueAt)}`
                    : undefined
                }
                className={STAT}
              />
            )}
          </StatGrid>
        )}

        {/* Principal (8) + lateral (4). Las columnas son <div>: cada
            encabezado cuelga de UN solo <section>. En móvil la lateral se
            «disuelve» (contents) y sus bloques siguen a los de la principal
            en el orden del DOM: deudas → mensualidades → movimientos → datos
            → fusionar y eliminar (lo destructivo, al final). */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-5 @4xl/main:col-span-8">
            <section>
              <SectionHeader
                title="Deudas"
                action={{
                  href: `/deudas/nueva?contacto=${contact.id}`,
                  label: "+ Nueva deuda",
                }}
              />
              {debtRows.length === 0 ? (
                <EmptyState
                  compact
                  icon={HandCoins}
                  title="Sin deudas con este contacto"
                  description="Anota lo que te debe o lo que le debes para llevar sus abonos."
                />
              ) : (
                // Abiertas y cerradas en la misma tarjeta: las cerradas van
                // debajo, en tono neutro y con su badge (Saldada / Cancelada).
                <ListCard>
                  {openDebts.map((row) => (
                    <DebtRow key={row.id} row={row} primary="description" />
                  ))}
                  {closedDebts.map((row) => (
                    <DebtHistoryRow
                      key={row.id}
                      row={row}
                      primary="description"
                    />
                  ))}
                </ListCard>
              )}
            </section>

            <section>
              <SectionHeader
                title="Mensualidades"
                action={{
                  href: `/mensualidades/nueva?contacto=${contact.id}`,
                  label: "+ Nueva mensualidad",
                }}
              />
              {planEntries.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarClock}
                  title="Sin mensualidades con este contacto"
                  description="Renta, cuotas fijas… crea una y verás aquí cada vencimiento."
                />
              ) : (
                // El contacto ya es el título de la página: el subtítulo de
                // cada fila dice si es un pago o un cobro.
                <ListCard>
                  {activePlans.map(({ row }) => (
                    <PlanRow key={row.id} row={row} secondary="kind" />
                  ))}
                  {endedPlans.map(({ row }) => (
                    <PlanHistoryRow key={row.id} row={row} secondary="kind" />
                  ))}
                </ListCard>
              )}
            </section>

            {txRows.length > 0 && (
              <section>
                <SectionHeader
                  title="Movimientos recientes"
                  description="Abonos y cuotas registrados con este contacto."
                />
                <TxList rows={txRows} />
              </section>
            )}
          </div>

          <div className="contents @4xl/main:col-span-4 @4xl/main:flex @4xl/main:min-w-0 @4xl/main:flex-col @4xl/main:gap-5">
            <Card asChild>
              <section>
                <ContactEditor contact={contact} />
              </section>
            </Card>

            {/* Cada control se despliega en el sitio y ocupa entonces todo el
                ancho; plegados, quedan a la derecha uno bajo el otro. */}
            <div className="flex flex-col items-end gap-2">
              {others.length > 0 && (
                <ContactMerge contactId={contact.id} others={others} />
              )}
              <DeleteEntityButton kind="contact" targetId={contact.id} />
            </div>
          </div>
        </div>
      </PageBody>
    </Page>
  );
}
