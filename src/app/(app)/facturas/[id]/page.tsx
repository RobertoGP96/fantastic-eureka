import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, HandCoins, Pencil, ReceiptText } from "lucide-react";
import { ROW_LINK } from "@/components/debt-card";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import { DueBadge } from "@/components/due-badge";
import { EmptyState } from "@/components/empty-state";
import { EntityAvatar } from "@/components/entity-avatar";
import { PanelDrawer } from "@/components/form-drawer";
import { InvoiceForm } from "@/components/invoice-form";
import { InvoicePaymentOptions } from "@/components/receipt-payment-form";
import { ReceiptRemoveButton } from "@/components/receipt-remove-button";
import { ReceiptsSection } from "@/components/receipts-section";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ProgressBar } from "@/components/progress-bar";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listAccountsWithBalances } from "@/lib/balances";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { TILE_TONE, debtIcon } from "@/lib/commitment-tones";
import { toLocalDateISO } from "@/lib/dates";
import { debtProgress, sumAmounts } from "@/lib/debts-core";
import { DEBT_DIRECTION_LABELS, type DebtDirection } from "@/lib/domain";
import {
  loadInvoiceFormOptions,
  loadRegisterOptions,
} from "@/lib/form-options";
import type { InvoiceFormOptions } from "@/lib/form-option-types";
import {
  fmtDate,
  fmtMinor,
  fmtMinorParts,
  fmtSignedMinor,
} from "@/lib/format";
import {
  invoiceItemsLabel,
  invoicePaidLabel,
  invoiceStatusLabel,
  invoiceTone,
} from "@/lib/invoices-core";
import { minorToAmountInput } from "@/lib/money";
import { loadReceiptFormOptions, RECEIPT_OPTION_SELECT } from "@/lib/receipts";
import { receiptTitle } from "@/lib/receipts-core";
import { cn } from "@/lib/utils";
import { EDIT_INVOICE_PANEL, PAY_INVOICE_PANEL } from "../panels";
import { InvoiceStatusActions } from "./invoice-status-actions";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, "accent" | "ok"> = {
  OPEN: "accent",
  PAID: "ok",
};

// Como el detalle de una deuda: dos columnas en escritorio que en móvil se
// disuelven (contents) en UNA con este orden. Clases literales (Tailwind).
const COLUMN =
  "contents @4xl/main:flex @4xl/main:min-w-0 @4xl/main:flex-col @4xl/main:gap-5";
const MOBILE_ORDER = {
  summary: "order-1 @4xl/main:order-none",
  payment: "order-2 @4xl/main:order-none",
  items: "order-3 @4xl/main:order-none",
  history: "order-4 @4xl/main:order-none",
  receipts: "order-5 @4xl/main:order-none",
  details: "order-6 @4xl/main:order-none",
  contact: "order-7 @4xl/main:order-none",
  manage: "order-8 @4xl/main:order-none",
} as const;

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <span className="flex-none text-sm text-muted">{label}</span>
      <span className="min-w-0 text-right text-sm font-medium break-words text-heading">
        {children}
      </span>
    </div>
  );
}

/** Añade la opción que la factura ya usa si dejó de ofrecerse (oculta…). */
function withCurrent<T extends { id: string }>(
  options: T[],
  current: T | null
): T[] {
  return !current || options.some((option) => option.id === current.id)
    ? options
    : [...options, current];
}

export default async function FacturaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  const invoice = await prisma.invoice.findFirst({
    where: { id, userId: user.id },
    include: {
      contact: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, kind: true } },
      currency: { select: { id: true, code: true, decimalPlaces: true } },
      account: { select: { id: true, name: true, currencyId: true } },
      receiptLinks: { select: { receipt: { select: RECEIPT_OPTION_SELECT } } },
      items: {
        orderBy: { position: "asc" },
        select: { id: true, description: true, amountMinor: true },
      },
      payments: {
        orderBy: { paidAt: "desc" },
        select: {
          id: true,
          amountMinor: true,
          paidAt: true,
          transactionId: true,
          // Solo los pagos sin movimiento: su comprobante es la única prueba.
          receiptLinks: {
            select: { receipt: { select: RECEIPT_OPTION_SELECT } },
          },
          transaction: {
            select: {
              receiptLinks: {
                select: { receipt: { select: RECEIPT_OPTION_SELECT } },
              },
              amountMinor: true,
              currency: { select: { code: true, decimalPlaces: true } },
              account: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  if (!invoice) notFound();

  const isOpen = invoice.status === "OPEN";
  const isCancelled = invoice.status === "CANCELLED";
  const [receiptOptions, formOptions, paymentOptions, balances] =
    await Promise.all([
      loadReceiptFormOptions(user.id),
      isCancelled ? null : loadInvoiceFormOptions(user.id),
      isOpen ? loadRegisterOptions(user.id) : null,
      isOpen ? listAccountsWithBalances(user.id) : null,
    ]);
  const editOptions: InvoiceFormOptions | null = formOptions && {
    ...formOptions,
    currencies: withCurrent(formOptions.currencies, invoice.currency),
    accounts: withCurrent(formOptions.accounts, invoice.account),
    categories: withCurrent(formOptions.categories, invoice.category),
  };

  const {
    paidMinor: paid,
    remainingMinor: remaining,
    pct,
  } = debtProgress(invoice.totalMinor, sumAmounts(invoice.payments));
  const receivable = invoice.direction === "RECEIVABLE";
  const hasPayments = invoice.payments.length > 0;
  // Los de la factura y los de sus pagos, sin repetir.
  const receipts = [
    ...new Map(
      [
        invoice.receiptLinks,
        ...invoice.payments.map((payment) => payment.receiptLinks),
        ...invoice.payments.map(
          (payment) => payment.transaction?.receiptLinks ?? []
        ),
      ]
        .flat()
        .map(({ receipt }) => [receipt.id, receipt])
    ).values(),
  ];
  // Sin «overdue»: aquí la urgencia la dice el badge del vencimiento.
  const tone = invoiceTone(invoice.direction, { status: invoice.status });
  const DirectionIcon = debtIcon(invoice.direction);

  const summary = isOpen
    ? ({
        label: "Pendiente",
        parts: fmtMinorParts(remaining, invoice.currency),
        tone: "default",
        bar: "brand",
      } as const)
    : isCancelled
      ? ({
          label: receivable ? "Quedó sin cobrar" : "Quedó sin pagar",
          parts: fmtMinorParts(remaining, invoice.currency),
          tone: "default",
          bar: "track",
        } as const)
      : ({
          label: receivable ? "Total cobrado" : "Total pagado",
          parts: fmtMinorParts(invoice.totalMinor, invoice.currency),
          tone: "ok",
          bar: "ok",
        } as const);

  return (
    <Page>
      <ScreenHeader
        title={invoice.description}
        subtitle={invoice.number ? `Factura n.º ${invoice.number}` : "Factura"}
        backHref="/facturas"
      >
        <div className="flex flex-wrap gap-1.5">
          <Badge>
            {DEBT_DIRECTION_LABELS[invoice.direction as DebtDirection] ??
              invoice.direction}
          </Badge>
          <Badge variant={STATUS_BADGE[invoice.status] ?? "neutral"}>
            {invoiceStatusLabel({ ...invoice, paidMinor: paid })}
          </Badge>
          {isOpen && invoice.dueAt && <DueBadge dueAt={invoice.dueAt} />}
        </div>
      </ScreenHeader>

      <PageBody>
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
          <div className={`${COLUMN} @4xl/main:col-span-8`}>
            {invoice.items.length > 0 && (
              <Section
                title="Desglose"
                className={MOBILE_ORDER.items}
                action={
                  !isCancelled && (
                    <PanelButton
                      panel={EDIT_INVOICE_PANEL}
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                    >
                      <Pencil className="size-3.5" />
                      {receivable ? "Editar conceptos" : "Editar gastos"}
                    </PanelButton>
                  )
                }
              >
                <Card padding="none" className="overflow-hidden">
                  <ul className="divide-y divide-line-2">
                    {invoice.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-baseline justify-between gap-4 px-4 py-3"
                      >
                        <span className="min-w-0 text-sm font-medium break-words text-heading">
                          {item.description}
                        </span>
                        <span className="money flex-none text-sm font-semibold whitespace-nowrap text-heading">
                          {fmtMinor(item.amountMinor, invoice.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-baseline justify-between gap-4 border-t border-line bg-subtle px-4 py-3">
                    <span className="text-sm text-muted">
                      Total ·{" "}
                      {invoiceItemsLabel(invoice.direction, invoice.items.length)}
                    </span>
                    <span className="money flex-none text-[15px] font-semibold whitespace-nowrap text-heading">
                      {fmtMinor(invoice.totalMinor, invoice.currency)}
                    </span>
                  </div>
                </Card>
              </Section>
            )}

            <Section
              title={receivable ? "Cobros" : "Pagos"}
              className={MOBILE_ORDER.history}
            >
              {!hasPayments ? (
                <EmptyState
                  compact
                  icon={ReceiptText}
                  title={receivable ? "Sin cobros todavía" : "Sin pagos todavía"}
                  description={
                    receivable
                      ? "Cada cobro que registres aparecerá aquí."
                      : "Cada pago que registres aparecerá aquí."
                  }
                />
              ) : (
                <Card
                  padding="none"
                  className="divide-y divide-line-2 overflow-hidden"
                >
                  {invoice.payments.map((payment) => {
                    const movement = payment.transaction;
                    const proof = payment.receiptLinks[0]?.receipt;
                    const row = (
                      <>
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
                            {!movement
                              ? `${proof ? receiptTitle(proof) : "Comprobante"} · sin cuenta`
                              : [
                                  movement.account.name,
                                  movement.currency.code !==
                                    invoice.currency.code &&
                                    fmtMinor(
                                      movement.amountMinor,
                                      movement.currency
                                    ),
                                  movement.receiptLinks.length > 0 &&
                                    "con comprobante",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                          </div>
                        </div>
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
                            invoice.currency
                          )}
                        </span>
                      </>
                    );
                    const rowClass = "flex items-center gap-3 px-4 py-3";
                    // El movimiento es donde se corrige o elimina un pago.
                    return payment.transactionId ? (
                      <Link
                        key={payment.id}
                        href={`/movimientos/${payment.transactionId}`}
                        className={cn(rowClass, ROW_LINK)}
                      >
                        {row}
                      </Link>
                    ) : (
                      <div key={payment.id} className="flex items-center pr-2">
                        {proof ? (
                          <Link
                            href={`/comprobantes/${proof.id}`}
                            className={cn(rowClass, "min-w-0 flex-1", ROW_LINK)}
                          >
                            {row}
                          </Link>
                        ) : (
                          <div className={cn(rowClass, "min-w-0 flex-1")}>
                            {row}
                          </div>
                        )}
                        <ReceiptRemoveButton
                          kind="payment"
                          targetId={payment.id}
                          label={`Quitar el ${receivable ? "cobro" : "pago"} del ${fmtDate(payment.paidAt)}`}
                        />
                      </div>
                    );
                  })}
                </Card>
              )}
            </Section>

            <ReceiptsSection
              target={{ kind: "invoice", id: invoice.id }}
              receipts={receipts}
              options={receiptOptions}
              className={MOBILE_ORDER.receipts}
            />

            <Section title="Datos" className={MOBILE_ORDER.details}>
              <Card
                padding="none"
                className="divide-y divide-line-2 overflow-hidden"
              >
                <DetailRow label="Fecha">{fmtDate(invoice.issuedAt)}</DetailRow>
                {invoice.dueAt && (
                  <DetailRow label="Vence el">
                    {fmtDate(invoice.dueAt)}
                  </DetailRow>
                )}
                {invoice.category && (
                  <DetailRow label="Categoría">
                    {invoice.category.name}
                  </DetailRow>
                )}
                {invoice.account && (
                  <DetailRow label="Cuenta habitual">
                    <Link
                      href={`/cuentas/${invoice.account.id}`}
                      className="text-brand-ink hover:text-brand-mid"
                    >
                      {invoice.account.name}
                    </Link>
                  </DetailRow>
                )}
                {invoice.note && (
                  <div className="flex flex-col gap-1 px-4 py-3">
                    <span className="text-sm text-muted">Nota</span>
                    <p className="text-sm font-medium break-words whitespace-pre-line text-heading">
                      {invoice.note}
                    </p>
                  </div>
                )}
              </Card>
            </Section>
          </div>

          <div className={`${COLUMN} @4xl/main:col-span-4`}>
            <StatCard
              label={summary.label}
              size="lg"
              value={summary.parts.amount}
              unit={summary.parts.code}
              tone={summary.tone}
              hint={invoicePaidLabel(
                invoice.direction,
                fmtMinor(paid, invoice.currency),
                fmtMinor(invoice.totalMinor, invoice.currency),
                pct
              )}
              className={MOBILE_ORDER.summary}
            >
              <ProgressBar percent={pct} tone={summary.bar} />
            </StatCard>

            {isOpen && (
              <PanelButton
                panel={PAY_INVOICE_PANEL}
                className={buttonVariants({
                  className: `w-full ${MOBILE_ORDER.payment}`,
                })}
              >
                <HandCoins className="size-4" />
                {receivable ? "Cobrar factura" : "Pagar factura"}
              </PanelButton>
            )}

            {invoice.contact && (
              <Card
                asChild
                interactive
                padding="none"
                className={`flex items-center gap-3 px-4 py-3 ${MOBILE_ORDER.contact}`}
              >
                <Link href={`/contactos/${invoice.contact.id}`}>
                  <EntityAvatar name={invoice.contact.name} tone={tone} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-muted">Contacto</div>
                    <div className="truncate text-sm font-medium text-heading">
                      {invoice.contact.name}
                    </div>
                  </div>
                  <ChevronRight className="size-4 flex-none text-muted" />
                </Link>
              </Card>
            )}

            <div
              className={`flex flex-wrap items-start justify-between gap-2 ${MOBILE_ORDER.manage}`}
            >
              <InvoiceStatusActions
                invoiceId={invoice.id}
                status={invoice.status}
                hasPayments={hasPayments}
              />
              <DeleteEntityButton kind="invoice" targetId={invoice.id} />
            </div>
          </div>
        </div>
      </PageBody>

      {paymentOptions && balances && (
        <PanelDrawer
          panel={PAY_INVOICE_PANEL}
          title={receivable ? "Cobrar factura" : "Pagar factura"}
          description={invoice.description}
        >
          <InvoicePaymentOptions
            receipts={receiptOptions}
            key={invoice.accountId ?? "none"}
            invoiceId={invoice.id}
            direction={invoice.direction}
            currency={invoice.currency}
            remainingMinor={remaining}
            defaultAccountId={invoice.accountId}
            accounts={paymentOptions.accounts}
            pairRates={paymentOptions.pairRates}
            baseCurrencyId={paymentOptions.baseCurrencyId}
            cashBoxStock={paymentOptions.cashBoxStock}
            balances={Object.fromEntries(
              balances.map((account) => [account.id, account.balanceMinor])
            )}
          />
        </PanelDrawer>
      )}

      {editOptions && (
        <PanelDrawer panel={EDIT_INVOICE_PANEL} title="Editar factura">
          <InvoiceForm
            {...editOptions}
            invoice={{
              id: invoice.id,
              direction: invoice.direction as DebtDirection,
              description: invoice.description,
              number: invoice.number ?? "",
              contact: invoice.contact,
              categoryId: invoice.categoryId,
              currencyId: invoice.currencyId,
              total: minorToAmountInput(invoice.totalMinor, invoice.currency),
              items: invoice.items.map((item) => ({
                description: item.description,
                amount: minorToAmountInput(item.amountMinor, invoice.currency),
              })),
              issuedAt: toLocalDateISO(invoice.issuedAt),
              dueAt: invoice.dueAt ? toLocalDateISO(invoice.dueAt) : "",
              accountId: invoice.accountId,
              note: invoice.note ?? "",
              hasPayments,
            }}
          />
        </PanelDrawer>
      )}
    </Page>
  );
}
