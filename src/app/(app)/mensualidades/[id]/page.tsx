import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarCheck,
  Check,
  ChevronRight,
  Plus,
  SkipForward,
} from "lucide-react";
import { NEW_PLAN_PANEL as CONTACT_NEW_PLAN_PANEL } from "@/app/(app)/contactos/[id]/panels";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import { DueBadge } from "@/components/due-badge";
import { EmptyState } from "@/components/empty-state";
import { EntityAvatar } from "@/components/entity-avatar";
import { LinkedAccountEditor } from "@/components/linked-account-editor";
import { Page, PageBody } from "@/components/page";
import { ROW_LINK } from "@/components/plan-card";
import { ProgressBar } from "@/components/progress-bar";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { SettleInstallment } from "@/components/settle-installment";
import { StatCard, StatGrid } from "@/components/stat-card";
import {
  Ticket,
  TicketBody,
  TicketCut,
  TicketStub,
} from "@/components/ticket";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { TILE_TONE, planTone } from "@/lib/commitment-tones";
import { debtProgress, settleDefaultMinor, sumAmounts } from "@/lib/debts-core";
import { fmtDate, fmtMinor, fmtMinorParts, minorToInput } from "@/lib/format";
import { panelHref } from "@/lib/panel-core";
import {
  endDateLabel,
  planEndReason,
  totalInstallments,
  upcomingSchedule,
  type PlanEndReason,
} from "@/lib/plan-detail";
import { monthlyEquivalentMinor } from "@/lib/plans-core";
import {
  FREQUENCY_LABELS,
  PLAN_KIND_LABELS,
  type Frequency,
  type PlanKind,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { NEW_PLAN_PANEL } from "../panels";
import { PlanButtons } from "./plan-buttons";

export const dynamic = "force-dynamic";

// Cuotas ya resueltas que lista el historial (las más recientes).
const HISTORY_LIMIT = 24;
// Fechas que adelanta «Próximas fechas» tras la cuota pendiente.
const SCHEDULE_PREVIEW = 3;

// Bloques de la columna lateral que en móvil suben por encima de la columna
// principal (ver la rejilla más abajo).
const ASIDE_FIRST = "order-first @4xl/main:order-none";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Por qué terminó, en una frase. `paidCount` distingue el pago único saldado
 * del omitido. Sin motivo deducible (plan de una deuda que sigue abierta) solo
 * se dice lo que es seguro.
 */
function endReasonText(
  reason: PlanEndReason | null,
  plan: { endAt: Date | null; debtOpen: boolean },
  paidCount: number
): string {
  switch (reason) {
    case null:
      return plan.debtOpen
        ? "Ya no genera cuotas. La deuda sigue abierta: sus abonos se registran desde su detalle."
        : "Ya no genera cuotas.";
    case "debtSettled":
      return "La deuda quedó saldada, así que ya no genera cuotas.";
    case "once":
      return paidCount > 0
        ? "Era de frecuencia única y su cuota ya se saldó."
        : "Era de frecuencia única y su cuota se omitió.";
    case "endDate":
      // No se afirma que la fecha «llegó»: basta con que la siguiente cuota
      // ya no quepa, y eso suele pasar con el fin todavía por delante.
      return plan.endAt
        ? `Ya no caben más cuotas antes de su fecha de fin (${fmtDate(plan.endAt)}).`
        : "Ya no caben más cuotas antes de su fecha de fin.";
    case "manual":
      return "Se finalizó a mano: la cuota que quedaba pendiente se omitió y no se generan más.";
  }
}

export default async function MensualidadDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  // Todo cuelga de (id, userId), así que nada espera al plan: un id ajeno
  // devuelve vacío en las cinco consultas y acaba en notFound().
  const owned = { id, userId: user.id };
  const [plan, pending, statusStats, settledSum, userAccounts] =
    await Promise.all([
      prisma.paymentPlan.findFirst({
        where: owned,
        include: {
          currency: true,
          contact: { select: { id: true, name: true } },
          debt: {
            select: {
              id: true,
              status: true,
              totalMinor: true,
              accountId: true,
              contact: { select: { id: true, name: true } },
              payments: { select: { amountMinor: true } },
            },
          },
          // Historial: solo cuotas ya resueltas (la pendiente tiene su
          // tarjeta), cada una con su movimiento — ahí está lo que se pagó
          // DE VERDAD, que puede no coincidir con la cuota prevista (el
          // monto se puede editar al saldar).
          installments: {
            where: { status: { not: "PENDING" } },
            orderBy: { dueAt: "desc" },
            take: HISTORY_LIMIT,
            select: {
              id: true,
              dueAt: true,
              amountMinor: true,
              status: true,
              settledAt: true,
              transaction: { select: { id: true, amountMinor: true } },
            },
          },
        },
      }),
      prisma.installment.findFirst({
        where: { plan: owned, status: "PENDING" },
        orderBy: { dueAt: "asc" },
        select: { id: true, dueAt: true, amountMinor: true },
      }),
      // Conteos sobre TODAS las cuotas: el historial viene recortado y un
      // plan largo mostraba como mucho «23 cuotas saldadas».
      prisma.installment.groupBy({
        by: ["status"],
        where: { plan: owned },
        _count: { _all: true },
        _min: { dueAt: true },
      }),
      // Total real: la suma de los movimientos de sus cuotas. Una cuota cuyo
      // movimiento se eliminó después no cuenta (ese dinero ya no figura en
      // ninguna cuenta).
      prisma.transaction.aggregate({
        where: { userId: user.id, installment: { plan: owned } },
        _sum: { amountMinor: true },
      }),
      prisma.account.findMany({
        where: { userId: user.id, archived: false },
        select: { id: true, name: true, currencyId: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
  if (!plan) notFound();

  const accounts = userAccounts
    .filter((account) => account.currencyId === plan.currencyId)
    .map((account) => ({ id: account.id, name: account.name }));

  const countOf = (status: string) =>
    statusStats.find((row) => row.status === status)?._count._all ?? 0;
  const paidCount = countOf("PAID");
  const skippedCount = countOf("SKIPPED");
  const resolvedCount = paidCount + skippedCount;
  const firstDueAt = statusStats.reduce<Date | null>((first, row) => {
    const due = row._min.dueAt;
    return due && (!first || due.getTime() < first.getTime()) ? due : first;
  }, null);
  const settledMinor = settledSum._sum.amountMinor ?? 0;

  const collect = plan.kind === "COLLECT";
  const debtRemaining = plan.debt
    ? debtProgress(plan.debt.totalMinor, sumAmounts(plan.debt.payments))
        .remainingMinor
    : null;
  const settleAccountId = plan.accountId ?? plan.debt?.accountId ?? null;
  // Contacto propio del plan o, si cuelga de una deuda, el de la deuda.
  const contact = plan.contact ?? plan.debt?.contact ?? null;
  // Nunca más que lo pendiente de la deuda (ni negativo).
  const proposedMinor = pending
    ? settleDefaultMinor(pending.amountMinor, debtRemaining)
    : 0;

  const total = totalInstallments({
    frequency: plan.frequency,
    dayOfMonth: plan.dayOfMonth,
    endAt: plan.endAt,
    firstDueAt,
    hasDebt: plan.debtId !== null,
  });
  // Solo «N de M» si cuadra: con cuotas borradas a mano en la BD el total
  // podría quedar por debajo de lo ya saldado.
  const showTotal = total !== null && total >= resolvedCount;
  const schedule = upcomingSchedule(
    {
      active: plan.active,
      frequency: plan.frequency,
      dayOfMonth: plan.dayOfMonth,
      endAt: plan.endAt,
      amountMinor: plan.amountMinor,
      pending,
      debtRemainingMinor: debtRemaining,
    },
    SCHEDULE_PREVIEW
  );
  const endReason = planEndReason({
    active: plan.active,
    frequency: plan.frequency,
    dayOfMonth: plan.dayOfMonth,
    endAt: plan.endAt,
    lastDueAt: plan.nextDueAt,
    debtStatus: plan.debt?.status ?? null,
  });

  const amountParts = fmtMinorParts(plan.amountMinor, plan.currency);
  const pendingParts = fmtMinorParts(pending?.amountMinor ?? 0, plan.currency);
  const settledParts = fmtMinorParts(settledMinor, plan.currency);
  // Semanal y quincenal: cuánto supone al mes, la misma cifra que suma la
  // cabecera de /mensualidades.
  const monthlyMinor =
    plan.active && plan.frequency !== "MONTHLY"
      ? monthlyEquivalentMinor(plan.amountMinor, plan.frequency)
      : 0;
  const historyTone = planTone(plan.kind);

  return (
    <Page>
      <ScreenHeader
        title={plan.description}
        // El contacto, si lo hay, va enlazado en su tarjeta de la columna
        // lateral: aquí solo se avisa cuando falta.
        subtitle={`${PLAN_KIND_LABELS[plan.kind as PlanKind] ?? plan.kind} · ${
          FREQUENCY_LABELS[plan.frequency as Frequency] ?? plan.frequency
        }${contact ? "" : " · Sin contacto"}`}
        backHref="/mensualidades"
      >
        <Badge variant={plan.active ? "accent" : "neutral"}>
          {plan.active ? "Activa" : "Finalizada"}
        </Badge>
      </ScreenHeader>

      <PageBody>
        {/* Con fecha de fin son cuatro KPI (2 × 2 en móvil); sin ella, tres,
            y el último ocupa la fila entera en la rejilla de 2 del móvil. */}
        <StatGrid cols={plan.endAt ? 4 : 3}>
          <StatCard
            label="Cuota"
            value={amountParts.amount}
            unit={amountParts.code}
            hint={
              monthlyMinor > 0
                ? `≈ ${fmtMinor(monthlyMinor, plan.currency)} al mes`
                : undefined
            }
          />
          {/* El rótulo es exactamente «Pagado»/«Cobrado»: los tests leen la
              cifra desde él. */}
          <StatCard
            label={collect ? "Cobrado" : "Pagado"}
            value={settledParts.amount}
            unit={settledParts.code}
          />
          <StatCard
            label="Cuotas saldadas"
            value={paidCount}
            unit={showTotal ? `de ${total}` : undefined}
            hint={
              skippedCount > 0
                ? plural(skippedCount, "omitida", "omitidas")
                : undefined
            }
            className={
              plan.endAt ? undefined : "col-span-2 @2xl/main:col-span-1"
            }
          >
            {showTotal && (
              <ProgressBar
                percent={Math.round((paidCount / Math.max(1, total)) * 100)}
              />
            )}
          </StatCard>
          {plan.endAt && (
            // «Termina» solo mientras la fecha está por llegar en un plan
            // activo; si no, «Terminó» o «Fin previsto» (ver endDateLabel).
            <StatCard
              label={endDateLabel({ active: plan.active, endAt: plan.endAt })}
              value={fmtDate(plan.endAt)}
            />
          )}
        </StatGrid>

        {/* Principal + lateral. En móvil todo es una sola columna y la
            lateral se «disuelve» (contents) para repartir sus bloques: la
            próxima cuota (o el aviso de finalizada), las fechas siguientes y
            los enlaces arriba (ASIDE_FIRST), y las acciones de
            finalizar/eliminar al final, tras el historial. */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-5 @4xl/main:col-span-8">
            {/* Siempre presente: en una mensualidad recién creada la columna
                principal quedaría vacía junto a la lateral. */}
            <Section title="Historial de cuotas">
              {plan.installments.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarCheck}
                  title="Sin cuotas saldadas todavía"
                  description={
                    collect
                      ? "Cuando cobres la primera aparecerá aquí con su movimiento."
                      : "Cuando pagues la primera aparecerá aquí con su movimiento."
                  }
                />
              ) : (
                <Card
                  padding="none"
                  className="divide-y divide-line-2 overflow-hidden"
                >
                  {plan.installments.map((inst) => {
                    const paid = inst.status === "PAID";
                    // Lo pagado de verdad. Si el movimiento se eliminó
                    // después (SetNull) solo queda la cuota prevista, que ya
                    // no es dinero de ninguna cuenta: va atenuada y avisada.
                    const backed = inst.transaction !== null;
                    const amountMinor =
                      inst.transaction?.amountMinor ?? inst.amountMinor;
                    const settled = paid
                      ? `${collect ? "Cobrada" : "Pagada"}${
                          inst.settledAt ? ` el ${fmtDate(inst.settledAt)}` : ""
                        }`
                      : "Omitida";
                    const StatusIcon = paid ? Check : SkipForward;
                    const row = (
                      <>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-9 flex-none items-center justify-center rounded-xl",
                            TILE_TONE[backed ? historyTone : "neutral"]
                          )}
                        >
                          <StatusIcon className="size-[18px]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-heading">
                            {`Cuota del ${fmtDate(inst.dueAt)}`}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {settled}
                          </div>
                        </div>
                        <div className="flex flex-none flex-col items-end">
                          <span
                            className={cn(
                              "money text-[15px] font-semibold whitespace-nowrap",
                              backed ? "text-heading" : "text-muted"
                            )}
                          >
                            {fmtMinor(amountMinor, plan.currency)}
                          </span>
                          {backed && amountMinor !== inst.amountMinor && (
                            <span className="money text-xs whitespace-nowrap text-muted">
                              {`de ${fmtMinor(inst.amountMinor, plan.currency)}`}
                            </span>
                          )}
                          {paid && !backed && (
                            <span className="text-xs whitespace-nowrap text-muted">
                              sin movimiento
                            </span>
                          )}
                        </div>
                      </>
                    );
                    // Solo las cuotas con movimiento son enlace (a ese
                    // movimiento: ahí se corrige o se elimina); una omitida
                    // no tiene adónde ir.
                    return inst.transaction ? (
                      <Link
                        key={inst.id}
                        href={`/movimientos/${inst.transaction.id}`}
                        className={cn(
                          "flex items-center gap-3 px-4 py-3",
                          ROW_LINK
                        )}
                      >
                        {row}
                      </Link>
                    ) : (
                      <div
                        key={inst.id}
                        className="flex items-center gap-3 px-4 py-3"
                      >
                        {row}
                      </div>
                    );
                  })}
                </Card>
              )}
              {resolvedCount > plan.installments.length && (
                <p className="mt-2 text-xs text-muted">
                  Se muestran las {plan.installments.length} cuotas más
                  recientes de {resolvedCount}.
                </p>
              )}
            </Section>
          </div>

          <div className="contents @4xl/main:col-span-4 @4xl/main:flex @4xl/main:min-w-0 @4xl/main:flex-col @4xl/main:gap-5">
            {/* La cuenta habitual va pegada (hueco menor) a la tarjeta de la
                cuota: es la cuenta que su formulario trae preseleccionada. */}
            {plan.active && (
              <div className={`flex min-w-0 flex-col gap-2.5 ${ASIDE_FIRST}`}>
                {pending && (
                  // El cupón de la cuota: arriba qué toca, abajo se despacha.
                  <section>
                    <Ticket>
                      <SectionHeader
                        size="sm"
                        title="Próxima cuota"
                        className="mb-0 items-center px-4 pt-4"
                        action={
                          <DueBadge
                            dueAt={pending.dueAt}
                            className="flex-none"
                          />
                        }
                      />
                      <TicketStub
                        className="pt-3"
                        label={fmtDate(pending.dueAt)}
                        value={pendingParts.amount}
                        unit={pendingParts.code}
                      />
                      <TicketCut />
                      <TicketBody>
                        {/* key por cuota, cuenta y monto propuesto: re-inicializa
                            el formulario al llegar la cuota siguiente, al cambiar
                            la cuenta vinculada o si baja el pendiente de la deuda. */}
                        <SettleInstallment
                          key={`${pending.id}-${settleAccountId ?? "none"}-${proposedMinor}`}
                          installmentId={pending.id}
                          accounts={accounts}
                          defaultAmount={minorToInput(
                            proposedMinor,
                            plan.currency.decimalPlaces
                          )}
                          currencyCode={plan.currency.code}
                          kind={plan.kind}
                          defaultAccountId={settleAccountId}
                        />
                      </TicketBody>
                    </Ticket>
                  </section>
                )}
                <Card padding="none" className="px-4 py-3">
                  <LinkedAccountEditor
                    kind="plan"
                    targetId={plan.id}
                    accounts={accounts}
                    currentAccountId={plan.accountId}
                    currencyCode={plan.currency.code}
                  />
                </Card>
              </div>
            )}

            {/* Finalizada: en vez de dejar la columna con un botón suelto, la
                tarjeta dice por qué terminó (si se puede deducir) y ofrece el
                siguiente paso. El alta vive en un drawer: con contacto, el de
                su ficha (que ya lo trae fijado); sin él, el de la lista. */}
            {!plan.active && (
              <Card asChild className={ASIDE_FIRST}>
                <section>
                  <SectionHeader
                    size="sm"
                    title="Mensualidad finalizada"
                    description={endReasonText(
                      endReason,
                      {
                        endAt: plan.endAt,
                        debtOpen: plan.debt?.status === "OPEN",
                      },
                      paidCount
                    )}
                  />
                  <Link
                    href={
                      contact
                        ? panelHref(
                            `/contactos/${contact.id}`,
                            CONTACT_NEW_PLAN_PANEL
                          )
                        : panelHref("/mensualidades", NEW_PLAN_PANEL)
                    }
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "w-full",
                    })}
                  >
                    <Plus className="size-3.5" />
                    Nueva mensualidad
                  </Link>
                </section>
              </Card>
            )}

            {/* El título NO puede contener «Próxima cuota»: los tests
                localizan esa otra sección por subcadena de su encabezado. */}
            {schedule.length > 0 && (
              <Card asChild className={ASIDE_FIRST}>
                <section>
                  <SectionHeader
                    size="sm"
                    title="Próximas fechas"
                    description="Previstas: cada cuota se genera al saldar u omitir la anterior."
                  />
                  <ul className="flex flex-col gap-2">
                    {schedule.map((row) => (
                      <li
                        key={row.dueAt.getTime()}
                        className="flex items-baseline justify-between gap-3 text-sm"
                      >
                        <span className="text-ink-soft">
                          {fmtDate(row.dueAt)}
                        </span>
                        <span className="money font-medium whitespace-nowrap text-heading">
                          {fmtMinor(row.amountMinor, plan.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              </Card>
            )}

            {contact && (
              <Card
                asChild
                interactive
                padding="none"
                className={`flex items-center gap-3 px-4 py-3 ${ASIDE_FIRST}`}
              >
                <Link href={`/contactos/${contact.id}`}>
                  <EntityAvatar name={contact.name} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-muted">Contacto</div>
                    <div className="truncate text-sm font-medium text-heading">
                      {contact.name}
                    </div>
                  </div>
                  <ChevronRight className="size-4 flex-none text-muted" />
                </Link>
              </Card>
            )}

            {plan.debt && (
              <Card
                asChild
                interactive
                padding="none"
                className={`flex items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-ink-soft hover:text-heading ${ASIDE_FIRST}`}
              >
                <Link href={`/deudas/${plan.debt.id}`}>
                  <span className="min-w-0 truncate">
                    Ver deuda de {plan.debt.contact.name}
                  </span>
                  <ChevronRight className="size-4 flex-none text-muted" />
                </Link>
              </Card>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {plan.active && <PlanButtons planId={plan.id} />}
              <DeleteEntityButton kind="plan" targetId={plan.id} />
            </div>
          </div>
        </div>
      </PageBody>
    </Page>
  );
}
