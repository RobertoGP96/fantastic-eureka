import { notFound } from "next/navigation";
import { ChevronRight, HandCoins, Phone } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard } from "@/components/stat-card";
import { ProgressBar } from "@/components/progress-bar";
import { EmptyState } from "@/components/empty-state";
import { DueBadge } from "@/components/due-badge";
import {
  IconTile,
  InitialsAvatar,
  debtIcon,
  debtTone,
} from "@/components/icon-tile";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ListCard, ListRow } from "@/components/ui/list";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import { LinkedAccountEditor } from "@/components/linked-account-editor";
import { SettleInstallment } from "@/components/settle-installment";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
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
// El mismo enlace `tel:` que la ficha del contacto (una sola regla).
import { telHref } from "../../contactos/contact-view";
import { PaymentForm } from "./payment-form";

export const dynamic = "force-dynamic";

// En escritorio hay dos columnas (principal + lateral). En móvil las dos se
// «disuelven» (contents) y sus bloques se intercalan en UNA columna con este
// orden: resumen → cuotas → abono → historial → contacto → eliminar. La cuota
// va antes que el abono libre (quien entra a cobrar la cuota de hoy no debe
// toparse primero con el otro formulario), el contacto —cuyo nombre ya es el
// título— tras lo que se viene a hacer, y lo destructivo al final. Clases
// literales: Tailwind no ve las compuestas.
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

// Abierta lleva el tinte de «activo», como la mensualidad activa; saldada es
// el único estado verde. Cancelada (u otro estado) queda en gris.
const STATUS_BADGE: Record<string, BadgeVariant> = {
  OPEN: "accent",
  PAID: "ok",
};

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
        contact: { select: { id: true, name: true, phone: true, note: true } },
        currency: true,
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

  const { paidMinor, remainingMinor, pct } = debtProgress(
    debt.totalMinor,
    sumAmounts(debt.payments)
  );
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
  const tone = debtTone(debt.direction, debt.status);

  // La tarjeta de resumen cuenta cómo está la deuda según su estado. Antes
  // cualquier deuda no abierta decía «Saldada» en verde, también la cancelada.
  const remainingParts = fmtMinorParts(remainingMinor, debt.currency);
  const totalParts = fmtMinorParts(debt.totalMinor, debt.currency);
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
          parts: totalParts,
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

  const phoneHref = debt.contact.phone ? telHref(debt.contact.phone) : null;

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
            quedar dentro de otra (las de «Registrar abono», con sus dos
            selectores, y «Contacto» son hermanas). Orden en móvil: ver
            MOBILE_ORDER. */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
          <div className={`${COLUMN} @4xl/main:col-span-8`}>
            {isOpen && pendingInstallments.length > 0 && (
              <section className={MOBILE_ORDER.installments}>
                <SectionHeader
                  title="Cuotas pendientes"
                  action={
                    planId
                      ? {
                          href: `/mensualidades/${planId}`,
                          label: "Ver mensualidad",
                        }
                      : undefined
                  }
                />
                <ListCard>
                  {pendingInstallments.map((inst) => {
                    const accountId = inst.planAccountId ?? debt.accountId;
                    return (
                      <ListRow
                        key={inst.id}
                        className="flex-col items-stretch @4xl/main:flex-row @4xl/main:items-center @4xl/main:gap-5"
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
                            key={`${inst.id}-${accountId ?? "none"}-${settleDefaultMinor(inst.amountMinor, remainingMinor)}`}
                            installmentId={inst.id}
                            accounts={accounts}
                            defaultAmount={minorToInput(
                              settleDefaultMinor(
                                inst.amountMinor,
                                remainingMinor
                              ),
                              debt.currency.decimalPlaces
                            )}
                            currencyCode={debt.currency.code}
                            kind={inst.planKind}
                            defaultAccountId={accountId}
                          />
                        </div>
                      </ListRow>
                    );
                  })}
                </ListCard>
              </section>
            )}

            {/* Siempre presente: sin cuotas ni abonos la columna principal
                quedaría vacía junto a la lateral. */}
            <section className={MOBILE_ORDER.history}>
              <SectionHeader title="Historial de abonos" />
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
                <ListCard>
                  {/* Cada abono es UN enlace a su movimiento: ahí se corrige
                      o se elimina uno equivocado. */}
                  {debt.payments.map((payment) => (
                    <ListRow
                      key={payment.id}
                      href={`/movimientos/${payment.transactionId}`}
                    >
                      <IconTile icon={debtIcon(debt.direction)} tone={tone} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-heading">
                          {fmtDate(payment.paidAt)}
                        </div>
                        <div className="truncate text-xs text-muted">
                          {payment.transaction.account.name}
                        </div>
                      </div>
                      {/* Signo y color como en las listas de movimientos: lo
                          que entra, «+» en verde; lo que sale, «-» neutro. El
                          monto va en UN elemento («+1 000 CUP»): los tests lo
                          buscan con getByText. */}
                      <span
                        className={`money flex-none text-[15px] font-semibold whitespace-nowrap ${
                          receivable ? "text-ok" : "text-heading"
                        }`}
                      >
                        {fmtSignedMinor(
                          receivable
                            ? payment.amountMinor
                            : -payment.amountMinor,
                          debt.currency
                        )}
                      </span>
                    </ListRow>
                  ))}
                </ListCard>
              )}
            </section>
          </div>

          <div className={`${COLUMN} @4xl/main:col-span-4`}>
            {/* La frase «Abonado X de Y (N%)» aparece UNA sola vez en la
                página y en un único elemento (la pista de la tarjeta): los
                tests la buscan con getByText. */}
            <StatCard
              label={summary.label}
              size="lg"
              value={summary.parts.amount}
              unit={summary.parts.code}
              tone={summary.tone}
              hint={abonadoLabel(
                fmtMinor(paidMinor, debt.currency),
                fmtMinor(debt.totalMinor, debt.currency),
                pct
              )}
              className={MOBILE_ORDER.summary}
            >
              <ProgressBar percent={pct} tone={summary.bar} />
            </StatCard>

            {isOpen && (
              <Card asChild className={MOBILE_ORDER.payment}>
                <section>
                  <SectionHeader size="sm" title="Registrar abono" />
                  {/* key por cuenta vinculada y número de abonos: el
                      formulario se re-inicializa al cambiar la cuenta y tras
                      cada abono guardado. La key ya no es lo que suelta su
                      botón: eso lo hace el refresco al asentarse
                      (useRefresh). */}
                  <PaymentForm
                    key={`${debt.accountId ?? "none"}-${debt.payments.length}`}
                    debtId={debt.id}
                    direction={debt.direction}
                    accounts={accounts}
                    currencyCode={debt.currency.code}
                    defaultAccountId={debt.accountId}
                  />
                  {/* La cuenta habitual va aquí, pegada al form que la usa,
                      en vez de en una sección propia. */}
                  <div className="mt-3 border-t border-line-2 pt-3">
                    <LinkedAccountEditor
                      kind="debt"
                      targetId={debt.id}
                      accounts={accounts}
                      currentAccountId={debt.accountId}
                      currencyCode={debt.currency.code}
                    />
                  </div>
                </section>
              </Card>
            )}

            {/* El nombre del contacto enlaza a su ficha desde aquí (y no desde
                la fila de /deudas, que es UN solo enlace por deuda). */}
            <Card
              asChild
              padding="none"
              className={`overflow-hidden ${MOBILE_ORDER.contact}`}
            >
              <section>
                <h2 className="px-4 pt-4 pb-1 text-sm font-semibold text-heading">
                  Contacto
                </h2>
                <ListRow href={`/contactos/${debt.contact.id}`}>
                  <InitialsAvatar name={debt.contact.name} tone={tone} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-heading">
                      {debt.contact.name}
                    </div>
                    <div className="truncate text-xs text-muted">
                      Ver sus deudas y mensualidades
                    </div>
                  </div>
                  <ChevronRight className="size-4 flex-none text-muted" />
                </ListRow>
                {(debt.contact.phone || debt.contact.note) && (
                  <div className="flex flex-col gap-2 border-t border-line-2 px-4 py-3">
                    {debt.contact.phone && (
                      <div className="flex items-center gap-2 text-sm">
                        <Phone className="size-3.5 flex-none text-muted" />
                        {phoneHref ? (
                          <a
                            href={phoneHref}
                            className="money min-w-0 rounded-md font-medium break-words text-brand-ink hover:text-brand-mid focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          >
                            {debt.contact.phone}
                          </a>
                        ) : (
                          <span className="min-w-0 break-words text-ink-soft">
                            {debt.contact.phone}
                          </span>
                        )}
                      </div>
                    )}
                    {debt.contact.note && (
                      <p className="text-xs break-words whitespace-pre-line text-muted">
                        {debt.contact.note}
                      </p>
                    )}
                  </div>
                )}
              </section>
            </Card>

            <div className={`flex justify-end ${MOBILE_ORDER.remove}`}>
              <DeleteEntityButton kind="debt" targetId={debt.id} />
            </div>
          </div>
        </div>
      </PageBody>
    </Page>
  );
}
