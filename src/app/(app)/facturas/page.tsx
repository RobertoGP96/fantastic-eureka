import { Plus, ReceiptText } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PanelDrawer } from "@/components/form-drawer";
import { ClosedInvoiceRow, InvoiceCard } from "@/components/invoice-card";
import { InvoiceForm } from "@/components/invoice-form";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { StatGrid } from "@/components/stat-card";
import {
  TotalsStatCard,
  loneStatClass,
  type CurrencyTotal,
} from "@/components/totals-stat-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedLinks } from "@/components/ui/segmented";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { daysUntil } from "@/lib/dates";
import { pendingByCurrency } from "@/lib/debts-core";
import type { DebtDirection } from "@/lib/domain";
import { loadInvoiceFormOptions } from "@/lib/form-options";
import { INVOICE_CARD_INCLUDE, toInvoiceCard } from "@/lib/invoice-cards";
import { compareInvoicesByUrgency } from "@/lib/invoices-core";
import { NEW_INVOICE_PANEL } from "./panels";

export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "todas", label: "Todas", href: "/facturas" },
  { value: "pagar", label: "Por pagar", href: "/facturas?dir=pagar" },
  { value: "cobrar", label: "Por cobrar", href: "/facturas?dir=cobrar" },
] as const;

const LIST = "divide-y divide-line-2 overflow-hidden";

export default async function FacturasPage({
  searchParams,
}: {
  searchParams: Promise<{ dir?: string }>;
}) {
  const user = await requireSessionUser();
  const { dir } = await searchParams;
  const direction: DebtDirection | null =
    dir === "pagar" ? "PAYABLE" : dir === "cobrar" ? "RECEIVABLE" : null;

  // Todas las facturas: la dirección se filtra en memoria para que los
  // totales no dependan de la opción elegida (como en /deudas).
  const [rows, formOptions] = await Promise.all([
    prisma.invoice.findMany({
      where: { userId: user.id },
      include: INVOICE_CARD_INCLUDE,
      orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    }),
    loadInvoiceFormOptions(user.id),
  ]);

  const all = rows.map(toInvoiceCard);
  const allOpen = all.filter((invoice) => invoice.status === "OPEN");
  const visible = direction
    ? all.filter((invoice) => invoice.direction === direction)
    : all;
  const open = visible
    .filter((invoice) => invoice.status === "OPEN")
    .sort(compareInvoicesByUrgency);
  const closed = visible.filter((invoice) => invoice.status !== "OPEN");

  const currencyById = new Map(
    all.map((invoice) => [invoice.currencyId, invoice.currency])
  );
  const totalsFor = (wanted: DebtDirection): CurrencyTotal[] =>
    pendingByCurrency(allOpen, wanted).flatMap((total) => {
      const currency = currencyById.get(total.currencyId);
      return currency ? [{ amountMinor: total.amountMinor, currency }] : [];
    });
  const payableTotals = totalsFor("PAYABLE");
  const receivableTotals = totalsFor("RECEIVABLE");
  const loneStat = loneStatClass(payableTotals, receivableTotals);
  const overdueCount = allOpen.filter(
    (invoice) => invoice.dueAt !== null && daysUntil(invoice.dueAt) < 0
  ).length;
  const directionLabel = direction === "PAYABLE" ? "por pagar" : "por cobrar";

  return (
    <Page>
      <ScreenHeader
        title="Facturas"
        subtitle={`${allOpen.length} pendiente${allOpen.length === 1 ? "" : "s"}`}
        actions={
          <PanelButton
            panel={NEW_INVOICE_PANEL}
            className={buttonVariants({ size: "sm" })}
          >
            <Plus className="size-3.5" />
            Nueva factura
          </PanelButton>
        }
      >
        {overdueCount > 0 && (
          <Badge variant="danger">
            {overdueCount} vencida{overdueCount === 1 ? "" : "s"}
          </Badge>
        )}
      </ScreenHeader>

      <PageBody>
        {allOpen.length > 0 && (
          <StatGrid cols={2}>
            <TotalsStatCard
              label="Por pagar"
              totals={payableTotals}
              className={loneStat}
            />
            <TotalsStatCard
              label="Por cobrar"
              totals={receivableTotals}
              className={loneStat}
            />
          </StatGrid>
        )}

        {all.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="Sin facturas registradas"
            description="Agrupa los gastos de un evento, una compra o un servicio: en tu cuenta se verá una sola operación con el total."
            cta={
              <PanelButton
                panel={NEW_INVOICE_PANEL}
                className={buttonVariants()}
              >
                Nueva factura
              </PanelButton>
            }
          />
        ) : (
          <>
            <SegmentedLinks
              ariaLabel="Filtrar facturas"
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

            {open.length === 0 ? (
              <Card className="py-6 text-center text-sm text-muted">
                {direction
                  ? `No hay facturas ${directionLabel} pendientes.`
                  : "Todas tus facturas están pagadas, cobradas o anuladas."}
              </Card>
            ) : (
              <Card padding="none" className={LIST}>
                {open.map((invoice) => (
                  <InvoiceCard key={invoice.id} invoice={invoice} />
                ))}
              </Card>
            )}
          </>
        )}

        {closed.length > 0 && (
          <Section title="Historial">
            <Card padding="none" className={LIST}>
              {closed.map((invoice) => (
                <ClosedInvoiceRow key={invoice.id} invoice={invoice} />
              ))}
            </Card>
          </Section>
        )}
      </PageBody>

      <PanelDrawer
        panel={NEW_INVOICE_PANEL}
        title="Nueva factura"
        description="Reúne varios gastos en una sola operación. Tus saldos cambian al pagarla."
      >
        <InvoiceForm {...formOptions} />
      </PanelDrawer>
    </Page>
  );
}
