import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, HandCoins } from "lucide-react";
import { ROW_LINK } from "@/components/debt-card";
import { DebtPaymentForm } from "@/components/debt-payment-form";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import { DueBadge } from "@/components/due-badge";
import { EmptyState } from "@/components/empty-state";
import { EntityAvatar } from "@/components/entity-avatar";
import { PanelDrawer } from "@/components/form-drawer";
import { LinkedAccountEditor } from "@/components/linked-account-editor";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ProgressBar } from "@/components/progress-bar";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { SettleInstallment } from "@/components/settle-installment";
import {
  Ticket,
  TicketBody,
  TicketCut,
  TicketRow,
  TicketStub,
} from "@/components/ticket";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { TILE_TONE, debtIcon, debtTone } from "@/lib/commitment-tones";
import {
  abonadoLabel,
  debtProgress,
  settleDefaultMinor,
  sumAmounts,
} from "@/lib/debts-core";
import {
  fmtDate,
  fmtMinor,
  fmtMinorParts,
  fmtSignedMinor,
  minorToInput,
} from "@/lib/format";
import {
  DEBT_DIRECTION_LABELS,
  DEBT_STATUS_LABELS,
  type DebtDirection,
  type DebtStatus,
} from "@/lib/domain";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Nombre del drawer de abono (`/deudas/[id]#panel=abono`). */
const PAYMENT_PANEL = "abono";

// Abierta lleva el tinte de «activo», como la mensualidad activa; saldada es
// el único estado verde. Cancelada (u otro estado) queda en gris.
const STATUS_BADGE: Record<string, "accent" | "ok"> = {
  OPEN: "accent",
  PAID: "ok",
};

// En escritorio hay dos columnas (principal + lateral). En móvil las dos se
// «disuelven» (contents) y sus bloques se intercalan en UNA columna con este
// orden: resumen → cuotas → abono → historial → contacto → eliminar. La cuota
// va antes que el abono libre (quien entra a cobrar la cuota de hoy no debe
// toparse primero con la otra acción) y lo destructivo queda al final.
// Clases literales: Tailwind no ve las compuestas.
const COLUMN =
  "contents @4xl/main:flex @4xl/main:min-w-0 @4xl/main:flex-col @4xl/main:gap-5";
const MOBILE_ORDER = {
  summary: "order-1 @4xl/main:order-none",
  installments: "order-2 @4xl/main:order-none",
  payment: "order-3 @4xl/main:order-none",
  history: "order-4 @4xl/main:order-none",
  contact: "order-5 @4xl/main:order-none",
  remove: "order-6 @4xl/main:order-none",
} as const;

export default async function DeudaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  // Las cuentas no dependen de la deuda salvo por la moneda: se piden todas
  // a la vez y se filtran aquí, en vez de esperar a la deuda para lanzar una
  // segunda consulta.
  const [debt, userAccounts] = await Promise.all([
    prisma.debt.findFirst({
      where: { id, userId: user.id },
      include: {
        contact: { select: { id: true, name: true } },
        currency: true,
        // Cada abono con la cuenta de su movimiento: la fila enlaza a él.
        payments: {
          orderBy: { paidAt: "desc" },
          select: {
            id: true,
            amountMinor: true,
            paidAt: true,
            transactionId: true,
            transaction: {
              select: { account: { select: { name: true } } },
            },
          },
        },
        plans: {
          where: { active: true },
          select: {
            id: true,
            kind: true,
            accountId: true,
            installments: {
              where: { status: "PENDING" },
              select: { id: true, dueAt: true, amountMinor: true },
              orderBy: { dueAt: "asc" },
            },
          },
        },
      },
    }),
    prisma.account.findMany({
      where: { userId: user.id, archived: false },
      select: { id: true, name: true, currencyId: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (!debt) notFound();

  const accounts = userAccounts
    .filter((account) => account.currencyId === debt.currencyId)
    .map((account) => ({ id: account.id, name: account.name }));

  const {
    paidMinor: paid,
    remainingMinor: remaining,
    pct,
  } = debtProgress(debt.totalMinor, sumAmounts(debt.payments));
  const pendingInstallments = debt.plans
    .flatMap((plan) =>
      plan.installments.map((inst) => ({
        ...inst,
        planKind: plan.kind,
        planAccountId: plan.accountId,
      }))
    )
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  // Enlace a la mensualidad cuando la deuda se cobra/paga por cuotas.
  const planId = debt.plans[0]?.id ?? null;

  const isOpen = debt.status === "OPEN";
  const receivable = debt.direction === "RECEIVABLE";
  // Mapa único de tonos: ok = me deben, brand = debo, neutral = cerrada.
  const tone = debtTone(debt.direction, debt.status);
  const DirectionIcon = debtIcon(debt.direction);

  // La tarjeta de resumen cuenta cómo está la deuda según su estado. Antes
  // cualquier deuda no abierta decía «Saldada» en verde, también la cancelada.
  const remainingParts = fmtMinorParts(remaining, debt.currency);
  const summary = isOpen
    ? ({
        label: "Pendiente",
        parts: remainingParts,
        tone: "default",
        bar: "brand",
      } as const)
    : debt.status === "PAID"
      ? ({
          label: "Total saldado",
          parts: fmtMinorParts(debt.totalMinor, debt.currency),
          tone: "ok",
          bar: "ok",
        } as const)
      : ({
          // Cancelada: lo que se dejó de cobrar o pagar, sin color de alarma.
          label: receivable ? "Quedó sin cobrar" : "Quedó sin pagar",
          parts: remainingParts,
          tone: "default",
          bar: "track",
        } as const);

  return (
    <Page>
      <ScreenHeader
        title={debt.contact.name}
        subtitle={debt.description}
        backHref="/deudas"
      >
        <div className="flex flex-wrap gap-1.5">
          <Badge>
            {DEBT_DIRECTION_LABELS[debt.direction as DebtDirection] ??
              debt.direction}
          </Badge>
          <Badge variant={STATUS_BADGE[debt.status] ?? "neutral"}>
            {DEBT_STATUS_LABELS[debt.status as DebtStatus] ?? debt.status}
          </Badge>
        </div>
      </ScreenHeader>

      <PageBody>
        {/* Principal (8) + lateral (4). Las columnas son <div>: los tests
            localizan «Cuotas pendientes» por su <section>, que no puede
            quedar dentro de otra. Orden en móvil: ver MOBILE_ORDER. */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
          <div className={`${COLUMN} @4xl/main:col-span-8`}>
            {isOpen && pendingInstallments.length > 0 && (
              <Section
                title="Cuotas pendientes"
                className={MOBILE_ORDER.installments}
                action={
                  planId
                    ? {
                        href: `/mensualidades/${planId}`,
                        label: "Ver mensualidad",
                      }
                    : undefined
                }
              >
                <Card
                  padding="none"
                  className="divide-y divide-line-2 overflow-hidden"
                >
                  {pendingInstallments.map((inst) => {
                    const accountId = inst.planAccountId ?? debt.accountId;
                    // Nunca más que lo pendiente de la deuda (ni negativo).
                    const proposed = settleDefaultMinor(
                      inst.amountMinor,
                      remaining
                    );
                    return (
                      <div
                        key={inst.id}
                        className="flex flex-col gap-3 px-4 py-3 @4xl/main:flex-row @4xl/main:items-center @4xl/main:gap-5"
                      >
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-3 @4xl/main:justify-start">
                          <div className="min-w-0">
                            <div className="money text-[15px] font-semibold text-heading">
                              {fmtMinor(inst.amountMinor, debt.currency)}
                            </div>
                            <div className="text-xs text-muted">
                              {fmtDate(inst.dueAt)}
                            </div>
                          </div>
                          <DueBadge dueAt={inst.dueAt} />
                        </div>
                        <div className="@4xl/main:w-80 @4xl/main:flex-none">
                          {/* key por cuota, cuenta y monto propuesto: al
                              saldar llega la cuota siguiente y el formulario
                              se re-inicializa; lo mismo si cambia la cuenta
                              vinculada o si un abono libre baja el pendiente
                              (sin el monto en la key, el campo seguía
                              proponiendo más de lo que queda por cobrar). */}
                          <SettleInstallment
                            key={`${inst.id}-${accountId ?? "none"}-${proposed}`}
                            installmentId={inst.id}
                            accounts={accounts}
                            defaultAmount={minorToInput(
                              proposed,
                              debt.currency.decimalPlaces
                            )}
                            currencyCode={debt.currency.code}
                            kind={inst.planKind}
                            defaultAccountId={accountId}
                          />
                        </div>
                      </div>
                    );
                  })}
                </Card>
              </Section>
            )}

            {/* Siempre presente: sin cuotas ni abonos la columna principal
                quedaría vacía junto a la lateral. */}
            <Section title="Historial de abonos" className={MOBILE_ORDER.history}>
              {debt.payments.length === 0 ? (
                <EmptyState
                  compact
                  icon={HandCoins}
                  title="Sin abonos todavía"
                  description={
                    receivable
                      ? "Cada cobro que registres aparecerá aquí con su movimiento."
                      : "Cada pago que registres aparecerá aquí con su movimiento."
                  }
                />
              ) : (
                <Card
                  padding="none"
                  className="divide-y divide-line-2 overflow-hidden"
                >
                  {/* Cada abono es UN enlace a su movimiento: ahí se corrige
                      o se elimina uno equivocado. */}
                  {debt.payments.map((payment) => (
                    <Link
                      key={payment.id}
                      href={`/movimientos/${payment.transactionId}`}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3",
                        ROW_LINK
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-9 flex-none items-center justify-center rounded-xl",
                          TILE_TONE[tone]
                        )}
                      >
                        <DirectionIcon className="size-[18px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-heading">
                          {fmtDate(payment.paidAt)}
                        </div>
                        <div className="truncate text-xs text-muted">
                          {payment.transaction.account.name}
                        </div>
                      </div>
                      {/* Signo y color como en las listas de movimientos: lo
                          que entra, «+» en verde; lo que sale, «-» neutro
                          (antes todo abono salía «+» en verde, también el de
                          una deuda que pago yo). El monto va en UN elemento
                          («+1 000 CUP»): los tests lo buscan con getByText. */}
                      <span
                        className={cn(
                          "money flex-none text-[15px] font-semibold whitespace-nowrap",
                          receivable ? "text-ok" : "text-heading"
                        )}
                      >
                        {fmtSignedMinor(
                          receivable
                            ? payment.amountMinor
                            : -payment.amountMinor,
                          debt.currency
                        )}
                      </span>
                    </Link>
                  ))}
                </Card>
              )}
            </Section>
          </div>

          <div className={`${COLUMN} @4xl/main:col-span-4`}>
            {/* La frase «Abonado X de Y (N%)» aparece UNA sola vez en la
                página y en un único elemento (la pista del talón): los
                tests la buscan con getByText. */}
            <Ticket className={MOBILE_ORDER.summary}>
              <TicketStub
                label={summary.label}
                value={summary.parts.amount}
                unit={summary.parts.code}
                tone={summary.tone}
                hint={abonadoLabel(
                  fmtMinor(paid, debt.currency),
                  fmtMinor(debt.totalMinor, debt.currency),
                  pct
                )}
              >
                <ProgressBar percent={pct} tone={summary.bar} />
              </TicketStub>
              <TicketCut />
              <TicketBody>
                <TicketRow label="Registrada el">
                  {fmtDate(debt.createdAt)}
                </TicketRow>
              </TicketBody>
            </Ticket>

            {isOpen && (
              <Card className={MOBILE_ORDER.payment}>
                {/* El abono libre se registra en un drawer. */}
                <PanelButton
                  panel={PAYMENT_PANEL}
                  className={buttonVariants({ className: "w-full" })}
                >
                  <HandCoins className="size-4" />
                  Registrar abono
                </PanelButton>
                {/* La cuenta habitual va aquí, pegada a la acción que la
                    usa, en vez de en una sección propia. */}
                <div className="mt-3 border-t border-line-2 pt-3">
                  <LinkedAccountEditor
                    kind="debt"
                    targetId={debt.id}
                    accounts={accounts}
                    currentAccountId={debt.accountId}
                    currencyCode={debt.currency.code}
                  />
                </div>
              </Card>
            )}

            <Card
              asChild
              interactive
              padding="none"
              className={`flex items-center gap-3 px-4 py-3 ${MOBILE_ORDER.contact}`}
            >
              <Link href={`/contactos/${debt.contact.id}`}>
                <EntityAvatar name={debt.contact.name} tone={tone} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted">Contacto</div>
                  <div className="truncate text-sm font-medium text-heading">
                    {debt.contact.name}
                  </div>
                </div>
                <ChevronRight className="size-4 flex-none text-muted" />
              </Link>
            </Card>

            <div className={`flex justify-end ${MOBILE_ORDER.remove}`}>
              <DeleteEntityButton kind="debt" targetId={debt.id} />
            </div>
          </div>
        </div>
      </PageBody>

      {isOpen && (
        <PanelDrawer
          panel={PAYMENT_PANEL}
          title="Registrar abono"
          description={`${receivable ? "Cobro de" : "Pago a"} ${debt.contact.name}`}
        >
          {/* key: re-inicializa la preselección si cambia la cuenta vinculada */}
          <DebtPaymentForm
            key={debt.accountId ?? "none"}
            debtId={debt.id}
            direction={debt.direction}
            accounts={accounts}
            currencyCode={debt.currency.code}
            remainingLabel={fmtMinor(remaining, debt.currency)}
            defaultAccountId={debt.accountId}
          />
        </PanelDrawer>
      )}
    </Page>
  );
}
