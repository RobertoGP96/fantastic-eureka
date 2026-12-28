// «Próximos vencimientos»: cuotas de mensualidades y facturas en UNA lista
// por fecha. La comparten la sección de Inicio y la campana, que así dicen lo
// mismo de cada compromiso. Solo tipos de servidor: puro y testeable.

import type { UpcomingInstallment } from "@/lib/debts";
import { PLAN_KIND_LABELS, type PlanKind } from "@/lib/domain";
import type { DisplayCurrency } from "@/lib/format";
import type { InvoiceCardData } from "@/lib/invoice-cards";
import { installmentHref, planContactName } from "@/lib/plans-core";

export interface UpcomingItem {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  amountMinor: number;
  currency: DisplayCurrency;
  dueAt: Date;
  /** COLLECT (entra) | PAY (sale): decide flecha y color. */
  kind: PlanKind;
  source: "installment" | "invoice";
}

export function mergeUpcoming(
  installments: readonly UpcomingInstallment[],
  invoices: readonly InvoiceCardData[] = []
): UpcomingItem[] {
  const fromPlans = installments.map((row): UpcomingItem => {
    const kind = row.plan.kind as PlanKind;
    const contactName = planContactName(row.plan);
    const label = PLAN_KIND_LABELS[kind] ?? kind;
    return {
      id: row.id,
      // La cuota de un plan de deuda abre la DEUDA (ahí se cobra).
      href: installmentHref(row.plan),
      title: row.plan.description,
      subtitle: contactName ? `${label} · ${contactName}` : label,
      amountMinor: row.amountMinor,
      currency: row.plan.currency,
      dueAt: row.dueAt,
      kind,
      source: "installment",
    };
  });
  const fromInvoices = invoices.flatMap((invoice): UpcomingItem[] => {
    if (!invoice.dueAt) return [];
    const receivable = invoice.direction === "RECEIVABLE";
    const label = receivable ? "Factura por cobrar" : "Factura por pagar";
    return [
      {
        id: invoice.id,
        href: `/facturas/${invoice.id}`,
        title: invoice.description,
        subtitle: invoice.contactName
          ? `${label} · ${invoice.contactName}`
          : label,
        // Lo que falta, no el total: puede estar pagada en parte.
        amountMinor: invoice.remainingMinor,
        currency: invoice.currency,
        dueAt: invoice.dueAt,
        kind: receivable ? "COLLECT" : "PAY",
        source: "invoice",
      },
    ];
  });
  return [...fromPlans, ...fromInvoices].sort(
    (a, b) => a.dueAt.getTime() - b.dueAt.getTime()
  );
}
