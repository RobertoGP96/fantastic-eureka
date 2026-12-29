import Link from "next/link";
import { ROW_LINK } from "@/components/debt-card";
import { DueBadge } from "@/components/due-badge";
import { ProgressBar } from "@/components/progress-bar";
import { Badge } from "@/components/ui/badge";
import { TILE_TONE, debtIcon } from "@/lib/commitment-tones";
import { daysUntil } from "@/lib/dates";
import { DEBT_DIRECTION_LABELS, type DebtDirection } from "@/lib/domain";
import { fmtMinor } from "@/lib/format";
import type { InvoiceCardData } from "@/lib/invoice-cards";
import {
  invoicePaidLabel,
  invoiceStatusLabel,
  invoiceSubtitle,
  invoiceTone,
} from "@/lib/invoices-core";
import { cn } from "@/lib/utils";

// Filas de factura. Sin marco, como las de deuda: van dentro de UNA tarjeta
// de lista con `divide-y`. Las pintan /facturas y la ficha de un contacto.
// Solo en componentes de servidor (DueBadge resuelve «hoy» al pintar).

function DirectionTile({ invoice }: { invoice: InvoiceCardData }) {
  const Icon = debtIcon(invoice.direction);
  const tone = invoiceTone(invoice.direction, {
    status: invoice.status,
    overdue: invoice.dueAt !== null && daysUntil(invoice.dueAt) < 0,
  });
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 flex-none items-center justify-center rounded-xl",
        TILE_TONE[tone]
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

/**
 * Fila de una factura PENDIENTE: UN solo enlace con todo su texto dentro (los
 * tests E2E la localizan por el concepto). `stacked`: dos líneas a cualquier
 * ancho, para la columna principal de un detalle.
 */
export function InvoiceCard({
  invoice,
  stacked = false,
}: {
  invoice: InvoiceCardData;
  stacked?: boolean;
}) {
  return (
    <Link
      href={`/facturas/${invoice.id}`}
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2.5 px-4 py-3",
        ROW_LINK,
        !stacked &&
          "@4xl/main:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_minmax(9rem,auto)] @4xl/main:items-center @4xl/main:gap-x-5"
      )}
    >
      <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3">
        <DirectionTile invoice={invoice} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-heading">
            {invoice.description}
          </div>
          <div className="truncate text-xs text-muted">
            {invoiceSubtitle(invoice)}
          </div>
        </div>
      </div>

      {(invoice.paidMinor > 0 || invoice.dueAt) && (
        <div
          className={cn(
            "col-span-2 row-start-2 flex min-w-0 flex-col items-start gap-2 pl-12",
            !stacked &&
              "@4xl/main:col-span-1 @4xl/main:col-start-2 @4xl/main:row-start-1 @4xl/main:pl-0"
          )}
        >
          {invoice.paidMinor > 0 && (
            <div className="w-full">
              <div className="text-xs text-muted">
                {invoicePaidLabel(
                  invoice.direction,
                  fmtMinor(invoice.paidMinor, invoice.currency),
                  fmtMinor(invoice.totalMinor, invoice.currency),
                  invoice.pct
                )}
              </div>
              <ProgressBar percent={invoice.pct} className="mt-1.5" />
            </div>
          )}
          {invoice.dueAt && <DueBadge dueAt={invoice.dueAt} />}
        </div>
      )}

      <div
        className={cn(
          "col-start-2 row-start-1 text-right",
          !stacked && "@4xl/main:col-start-3"
        )}
      >
        <div className="money text-[15px] font-semibold whitespace-nowrap text-heading">
          {fmtMinor(invoice.remainingMinor, invoice.currency)}
        </div>
        <div className="text-xs text-muted">
          {invoice.direction === "RECEIVABLE" ? "por cobrar" : "por pagar"}
        </div>
      </div>
    </Link>
  );
}

/** Fila de una factura pagada o anulada (historial). */
export function ClosedInvoiceRow({ invoice }: { invoice: InvoiceCardData }) {
  const directionLabel =
    DEBT_DIRECTION_LABELS[invoice.direction as DebtDirection] ??
    invoice.direction;
  return (
    <Link
      href={`/facturas/${invoice.id}`}
      className={cn("flex items-center gap-3 px-4 py-3", ROW_LINK)}
    >
      <DirectionTile invoice={invoice} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-heading">
          {invoice.description}
        </div>
        <div className="truncate text-xs text-muted">
          {invoice.number || invoice.contactName
            ? `${directionLabel} · ${invoiceSubtitle(invoice)}`
            : invoiceSubtitle(invoice)}
        </div>
      </div>
      <div className="flex flex-none flex-col items-end gap-1">
        <span className="money text-[15px] font-semibold whitespace-nowrap text-heading">
          {fmtMinor(invoice.totalMinor, invoice.currency)}
        </span>
        <Badge variant={invoice.status === "PAID" ? "ok" : "neutral"}>
          {invoiceStatusLabel(invoice)}
        </Badge>
      </div>
    </Link>
  );
}
