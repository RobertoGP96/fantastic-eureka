import Link from "next/link";
import { DueBadge } from "@/components/due-badge";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/section-header";
import type { UpcomingInstallment } from "@/lib/debts";
import { TILE_TONE, planIcon, planTone } from "@/lib/commitment-tones";
import { daysUntil } from "@/lib/dates";
import { fmtMinor } from "@/lib/format";
import type { InvoiceCardData } from "@/lib/invoice-cards";
import { mergeUpcoming } from "@/lib/upcoming";
import { cn } from "@/lib/utils";

// Sección «Próximos vencimientos» de Inicio. Recibe las filas ya cargadas
// (la página las pide una vez y las comparte con la campana), así Inicio sabe
// ANTES de repartir columnas si la sección existe o no.
// Mezcla cuotas y facturas por fecha (mergeUpcoming, como la campana).
// Los tests la localizan por su <section> + encabezado y esperan que cada
// vencimiento sea UN solo enlace con descripción, contacto, monto y vencimiento.
export function UpcomingInstallments({
  rows,
  invoices = [],
  className,
}: {
  rows: readonly UpcomingInstallment[];
  invoices?: readonly InvoiceCardData[];
  className?: string;
}) {
  const items = mergeUpcoming(rows, invoices);
  if (items.length === 0) return null;

  return (
    <section className={className}>
      <SectionHeader
        title="Próximos vencimientos"
        action={
          rows.length > 0
            ? { href: "/mensualidades", label: "Ver mensualidades" }
            : { href: "/facturas", label: "Ver facturas" }
        }
      />
      <Card padding="none" className="divide-y divide-line-2 overflow-hidden">
        {items.map((item) => {
          // Flecha y color según el dinero entre (cobro) o salga (pago), como
          // en /mensualidades; vencida manda sobre los dos. El tipo va además
          // en el subtítulo: los dos tintes se parecen.
          const KindIcon = planIcon(item.kind);
          const tone = planTone(item.kind, {
            overdue: daysUntil(item.dueAt) < 0,
          });
          return (
            // La cuota de un plan de deuda abre la DEUDA (ahí se cobra); los
            // tests esperan esa URL exacta, sin parámetros.
            <Link
              key={item.id}
              href={item.href}
              className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
            >
              <span
                className={cn(
                  "flex size-9 flex-none items-center justify-center rounded-xl",
                  TILE_TONE[tone]
                )}
              >
                <KindIcon className="size-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-heading">
                  {item.title}
                </div>
                <div className="truncate text-xs text-muted">
                  {item.subtitle}
                </div>
              </div>
              <div className="flex flex-none flex-col items-end gap-1">
                <span className="money text-[15px] font-semibold whitespace-nowrap text-heading">
                  {fmtMinor(item.amountMinor, item.currency)}
                </span>
                <DueBadge dueAt={item.dueAt} icon={false} />
              </div>
            </Link>
          );
        })}
      </Card>
    </section>
  );
}
