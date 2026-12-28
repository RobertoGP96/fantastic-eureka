import { notFound } from "next/navigation";
import {
  CalendarClock,
  MessageCircle,
  NotebookPen,
  Phone,
  Plus,
} from "lucide-react";
import { ContactForm } from "@/components/contact-form";
import { SplitLayout } from "@/components/content-grid";
import { ClosedDebtRow, DebtCard } from "@/components/debt-card";
import { DebtForm } from "@/components/debt-form";
import { PanelDrawer } from "@/components/form-drawer";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ClosedInvoiceRow, InvoiceCard } from "@/components/invoice-card";
import { EndedPlanRow, PlanCard } from "@/components/plan-card";
import { PlanForm } from "@/components/plan-form";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { StatGrid } from "@/components/stat-card";
import { TxList } from "@/components/tx-list";
import {
  TotalsStatCard,
  loneStatClass,
  type CurrencyTotal,
} from "@/components/totals-stat-card";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { contactBalances } from "@/lib/contacts-core";
import {
  DEBT_CARD_INCLUDE,
  PLAN_CARD_INCLUDE,
  toDebtCard,
  toPlanCard,
} from "@/lib/debt-cards";
import { compareDebtsByUrgency } from "@/lib/debts-core";
import { loadDebtFormOptions } from "@/lib/form-options";
import { INVOICE_CARD_INCLUDE, toInvoiceCard } from "@/lib/invoice-cards";
import { compareInvoicesByUrgency } from "@/lib/invoices-core";
import { comparePlansByUrgency } from "@/lib/plans-core";
import { toTxRow } from "@/lib/tx-rows";
import { cn } from "@/lib/utils";
import { telHref, whatsappHref } from "../contact-view";
import { ContactActionsMenu } from "./contact-actions-menu";
import { MergeContactForm } from "./merge-contact-form";
import {
  EDIT_CONTACT_PANEL,
  MERGE_CONTACT_PANEL,
  NEW_DEBT_PANEL,
  NEW_PLAN_PANEL,
} from "./panels";

export const dynamic = "force-dynamic";

// Lista como UNA tarjeta con filas divididas (las filas no traen marco).
const LIST = "divide-y divide-line-2 overflow-hidden";
// Tesela de icono de la tarjeta de datos.
const INFO_ICON = "flex size-9 flex-none items-center justify-center rounded-xl";

// Cuántos movimientos recientes se listan en la ficha.
const RECENT_MOVEMENTS = 20;

/** «2 deudas abiertas», «1 mensualidad»… */
const countLabel = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export default async function ContactoDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  const contact = await prisma.contact.findFirst({
    where: { id, userId: user.id },
  });
  if (!contact) notFound();

  const [
    debtRows,
    planRows,
    invoiceRows,
    formOptions,
    movements,
  ] = await Promise.all([
    prisma.debt.findMany({
      where: { userId: user.id, contactId: contact.id },
      include: DEBT_CARD_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    // Sus mensualidades propias y las de sus deudas.
    prisma.paymentPlan.findMany({
      where: {
        userId: user.id,
        OR: [{ contactId: contact.id }, { debt: { contactId: contact.id } }],
      },
      include: PLAN_CARD_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    prisma.invoice.findMany({
      where: { userId: user.id, contactId: contact.id },
      include: INVOICE_CARD_INCLUDE,
      orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    }),
    loadDebtFormOptions(user.id),
    // El dinero que de verdad se movió con esta persona: abonos a sus deudas
    // y cuotas de sus mensualidades (misma condición que la consulta de
    // planes) y pagos de sus facturas. Un movimiento cuya deuda se eliminó pierde el vínculo y deja
    // de salir aquí; sigue en la cuenta.
    prisma.transaction.findMany({
      where: {
        userId: user.id,
        OR: [
          { debtPayment: { debt: { contactId: contact.id } } },
          { invoicePayment: { invoice: { contactId: contact.id } } },
          {
            installment: {
              plan: {
                OR: [
                  { contactId: contact.id },
                  { debt: { contactId: contact.id } },
                ],
              },
            },
          },
        ],
      },
      include: {
        account: { select: { name: true } },
        counterAccount: { select: { name: true } },
        currency: { select: { code: true, decimalPlaces: true } },
        counterCurrency: { select: { code: true, decimalPlaces: true } },
        category: { select: { name: true } },
      },
      // Del más reciente al más antiguo, tal cual sale: no se invierte.
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: RECENT_MOVEMENTS,
    }),
  ]);

  const debts = debtRows.map(toDebtCard);
  const plans = planRows.map(toPlanCard);
  // Mismo orden que /deudas: la cuota más cercana (o vencida) primero.
  const openDebts = debts
    .filter((debt) => debt.status === "OPEN")
    .sort(compareDebtsByUrgency);
  const closedDebts = debts.filter((debt) => debt.status !== "OPEN");
  const activePlans = plans
    .filter((plan) => plan.active)
    .sort(comparePlansByUrgency);
  const endedPlans = plans.filter((plan) => !plan.active);
  const invoices = invoiceRows.map(toInvoiceCard);
  const openInvoices = invoices
    .filter((invoice) => invoice.status === "OPEN")
    .sort(compareInvoicesByUrgency);
  const closedInvoices = invoices.filter(
    (invoice) => invoice.status !== "OPEN"
  );
  // Las que quedarían «Sin contacto» al eliminarlo (las de deudas no cuentan:
  // con deudas no se puede eliminar).
  const loosePlanCount = planRows.filter((plan) => !plan.debtId).length;

  // Saldo pendiente de sus DEUDAS por moneda (las facturas van aparte, en su
  // sección), separado en «me debe» y «le debo».
  const currencyById = new Map(debts.map((d) => [d.currencyId, d.currency]));
  const balances = contactBalances(debts);
  const totalsFor = (
    pick: (balance: (typeof balances)[number]) => number
  ): CurrencyTotal[] =>
    balances.flatMap((balance) => {
      const currency = currencyById.get(balance.currencyId);
      const amountMinor = pick(balance);
      return currency && amountMinor > 0 ? [{ amountMinor, currency }] : [];
    });
  const receivableTotals = totalsFor((b) => b.receivableMinor);
  const payableTotals = totalsFor((b) => b.payableMinor);
  const loneStat = loneStatClass(receivableTotals, payableTotals);

  const txRows = movements.map((tx) => toTxRow(tx));
  // null si el teléfono guardado no tiene cifras (texto libre): se muestra,
  // pero sin enlace — un `tel:` vacío no llama a nadie.
  const callHref = contact.phone ? telHref(contact.phone) : null;
  const whatsapp = contact.phone ? whatsappHref(contact.phone) : null;

  const self = { id: contact.id, name: contact.name };
  const others = formOptions.contacts.filter((c) => c.id !== contact.id);
  const isEmpty =
    debts.length === 0 && plans.length === 0 && invoices.length === 0;

  const summary = [
    openDebts.length > 0 &&
      countLabel(openDebts.length, "deuda abierta", "deudas abiertas"),
    activePlans.length > 0 &&
      countLabel(activePlans.length, "mensualidad", "mensualidades"),
    openInvoices.length > 0 &&
      countLabel(openInvoices.length, "factura pendiente", "facturas pendientes"),
  ].filter(Boolean);

  return (
    <Page>
      <ScreenHeader
        title={contact.name}
        subtitle={
          summary.length > 0 ? summary.join(" · ") : "Sin saldo pendiente"
        }
        backHref="/contactos"
        actions={
          <>
            <PanelButton
              panel={NEW_PLAN_PANEL}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <CalendarClock className="size-3.5" />
              Mensualidad
            </PanelButton>
            <PanelButton
              panel={NEW_DEBT_PANEL}
              className={buttonVariants({ size: "sm" })}
            >
              <Plus className="size-3.5" />
              Nueva deuda
            </PanelButton>
          </>
        }
      />

      <PageBody>
        {(receivableTotals.length > 0 || payableTotals.length > 0) && (
          <StatGrid cols={2}>
            <TotalsStatCard
              label="Te debe"
              totals={receivableTotals}
              className={loneStat}
            />
            <TotalsStatCard
              label="Le debes"
              totals={payableTotals}
              className={loneStat}
            />
          </StatGrid>
        )}

        <SplitLayout
          asideFirst
          aside={
            <Card className="flex flex-col gap-3">
              {contact.phone && callHref ? (
                <a
                  href={callHref}
                  aria-label={`Llamar al ${contact.phone}`}
                  className="flex items-center gap-3 rounded-xl text-sm font-medium text-brand-ink hover:text-brand-mid focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className={`${INFO_ICON} bg-chip`}>
                    <Phone className="size-4" />
                  </span>
                  <span className="min-w-0 truncate">{contact.phone}</span>
                </a>
              ) : contact.phone ? (
                <div className="flex items-center gap-3 text-sm text-ink-soft">
                  <span className={`${INFO_ICON} bg-subtle`}>
                    <Phone className="size-4" />
                  </span>
                  <span className="min-w-0 truncate">{contact.phone}</span>
                </div>
              ) : (
                <div className="flex items-center gap-3 text-sm text-muted">
                  <span className={`${INFO_ICON} bg-subtle`}>
                    <Phone className="size-4" />
                  </span>
                  Sin teléfono
                </div>
              )}
              {whatsapp && (
                // Alineado con el texto del teléfono (tesela de 36 + hueco).
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "ml-12 self-start"
                  )}
                >
                  <MessageCircle className="size-3.5" />
                  WhatsApp
                </a>
              )}
              {contact.note && (
                <div className="flex items-start gap-3 text-sm text-ink-soft">
                  <span className={`${INFO_ICON} bg-subtle`}>
                    <NotebookPen className="size-4" />
                  </span>
                  <p className="min-w-0 pt-2 break-words whitespace-pre-line">
                    {contact.note}
                  </p>
                </div>
              )}
              <div className="border-t border-line-2 pt-2">
                <ContactActionsMenu
                  contactId={contact.id}
                  contactName={contact.name}
                  debtCount={debts.length}
                  planCount={loosePlanCount}
                  invoiceCount={invoices.length}
                  canMerge={others.length > 0}
                />
              </div>
            </Card>
          }
          main={
            <>
              {isEmpty && (
                <Card className="py-8 text-center text-sm text-muted">
                  Todavía no hay deudas, mensualidades ni facturas con{" "}
                  {contact.name}.
                </Card>
              )}

              {/* Las filas van en la columna principal (más estrecha que la
                  página): `stacked` las deja en dos líneas y el formulario
                  de saldar de cada mensualidad queda debajo de su fila. */}
              {openDebts.length > 0 && (
                <Section title="Deudas abiertas">
                  <Card padding="none" className={LIST}>
                    {openDebts.map((debt) => (
                      <DebtCard key={debt.id} debt={debt} hideContact stacked />
                    ))}
                  </Card>
                </Section>
              )}

              {activePlans.length > 0 && (
                <Section title="Mensualidades">
                  <Card padding="none" className={LIST}>
                    {activePlans.map((plan) => (
                      <PlanCard
                        key={plan.id}
                        plan={plan}
                        accounts={formOptions.accounts}
                        hideContact
                      />
                    ))}
                  </Card>
                </Section>
              )}

              {openInvoices.length > 0 && (
                <Section title="Facturas">
                  <Card padding="none" className={LIST}>
                    {openInvoices.map((invoice) => (
                      <InvoiceCard key={invoice.id} invoice={invoice} stacked />
                    ))}
                  </Card>
                </Section>
              )}

              {closedDebts.length + endedPlans.length + closedInvoices.length >
                0 && (
                <Section title="Historial">
                  <Card padding="none" className={LIST}>
                    {closedDebts.map((debt) => (
                      <ClosedDebtRow key={debt.id} debt={debt} hideContact />
                    ))}
                    {endedPlans.map((plan) => (
                      <EndedPlanRow key={plan.id} plan={plan} hideContact />
                    ))}
                    {closedInvoices.map((invoice) => (
                      <ClosedInvoiceRow key={invoice.id} invoice={invoice} />
                    ))}
                  </Card>
                </Section>
              )}

              {txRows.length > 0 && (
                <Section
                  title="Movimientos recientes"
                  description="Abonos, cuotas y pagos de facturas con este contacto."
                >
                  <TxList rows={txRows} />
                </Section>
              )}
            </>
          }
        />
      </PageBody>

      <PanelDrawer
        panel={NEW_DEBT_PANEL}
        title="Nueva deuda"
        description={`Con ${contact.name}`}
      >
        <DebtForm {...formOptions} fixedContact={self} />
      </PanelDrawer>
      <PanelDrawer
        panel={NEW_PLAN_PANEL}
        title="Nueva mensualidad"
        description={`Con ${contact.name}`}
      >
        <PlanForm {...formOptions} fixedContact={self} />
      </PanelDrawer>
      <PanelDrawer panel={EDIT_CONTACT_PANEL} title="Editar contacto">
        <ContactForm
          contact={{
            id: contact.id,
            name: contact.name,
            phone: contact.phone,
            note: contact.note,
          }}
        />
      </PanelDrawer>
      <PanelDrawer
        panel={MERGE_CONTACT_PANEL}
        title="Fusionar contacto"
        description="Para juntar duplicados en uno solo."
      >
        <MergeContactForm source={self} candidates={others} />
      </PanelDrawer>
    </Page>
  );
}
