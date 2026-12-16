import { DueBadge } from "@/components/due-badge";
import { IconTile, planIcon, planTone } from "@/components/icon-tile";
import { ListCard, ListRow } from "@/components/ui/list";
import { SectionHeader } from "@/components/section-header";
import type { UpcomingInstallment } from "@/lib/debts";
import { daysUntil } from "@/lib/dates";
import { fmtMinor } from "@/lib/format";
import { installmentHref, planContactName } from "@/lib/plans-core";
import { PLAN_KIND_LABELS, type PlanKind } from "@/lib/domain";

// Sección «Próximos vencimientos» de Inicio. Recibe las filas ya cargadas
// (la página las pide una vez y las comparte con la campana), así Inicio sabe
// ANTES de repartir columnas si la sección existe o no.
// Los tests la localizan por su <section> + encabezado y esperan que cada
// cuota sea UN solo enlace con descripción, contacto, monto y vencimiento.
export function UpcomingInstallments({
  rows,
  className,
}: {
  rows: readonly UpcomingInstallment[];
  className?: string;
}) {
  if (rows.length === 0) return null;

  return (
    <section className={className}>
      <SectionHeader
        title="Próximos vencimientos"
        action={{ href: "/mensualidades", label: "Ver mensualidades" }}
      />
      <ListCard>
        {rows.map((row) => {
          const contactName = planContactName(row.plan);
          return (
            // La cuota de un plan de deuda abre la DEUDA (ahí se cobra); los
            // tests esperan esa URL exacta, sin parámetros.
            <ListRow key={row.id} href={installmentHref(row.plan)}>
              <IconTile
                icon={planIcon(row.plan.kind)}
                tone={planTone(row.plan.kind, {
                  overdue: daysUntil(row.dueAt) < 0,
                })}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-heading">
                  {row.plan.description}
                </div>
                <div className="truncate text-xs text-muted">
                  {PLAN_KIND_LABELS[row.plan.kind as PlanKind] ?? row.plan.kind}
                  {contactName ? ` · ${contactName}` : ""}
                </div>
              </div>
              <div className="flex flex-none flex-col items-end gap-1">
                <span className="money text-[15px] font-semibold whitespace-nowrap text-heading">
                  {fmtMinor(row.amountMinor, row.plan.currency)}
                </span>
                <DueBadge dueAt={row.dueAt} icon={false} />
              </div>
            </ListRow>
          );
        })}
      </ListCard>
    </section>
  );
}
