import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { DueBadge } from "@/components/due-badge";
import {
  IconTile,
  debtIcon,
  debtTone,
  planIcon,
  planTone,
  type TileTone,
} from "@/components/icon-tile";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ListRow } from "@/components/ui/list";
import { isOverdue } from "@/lib/dates";
import { FREQUENCY_LABELS, type Frequency } from "@/lib/domain";
import { fmtMinor, type DisplayCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

// Tarjeta «Compromisos vinculados» del detalle de una cuenta: las deudas
// abiertas y las mensualidades activas que la tienen como «cuenta habitual».
// Es de solo lectura (cada fila enlaza a su detalle, donde se cambia la
// cuenta). Sin "use client": DueBadge resuelve «hoy» al pintar, en servidor.

export interface LinkedDebtRow {
  id: string;
  direction: string;
  description: string;
  contactName: string;
  /** Pendiente de la deuda (total − abonos). */
  remainingMinor: number;
  currency: DisplayCurrency;
}

export interface LinkedPlanRow {
  id: string;
  kind: string;
  description: string;
  /** Contacto efectivo (el del plan o el de su deuda); null = sin contacto. */
  contactName: string | null;
  frequency: string;
  amountMinor: number;
  currency: DisplayCurrency;
  /** Vencimiento de la próxima cuota pendiente. */
  nextDueAt: Date | null;
}

/** Fila: UN enlace con todo su texto dentro, como el resto de listas. */
function CommitmentRow({
  href,
  icon,
  tone,
  title,
  subtitle,
  amount,
  caption,
}: {
  href: string;
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  subtitle: string;
  amount: string;
  caption: ReactNode;
}) {
  return (
    <ListRow href={href}>
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-heading">{title}</div>
        <div className="truncate text-xs text-muted">{subtitle}</div>
      </div>
      <div className="flex flex-none flex-col items-end gap-0.5">
        <span className="money text-[15px] font-semibold whitespace-nowrap text-heading">
          {amount}
        </span>
        {caption}
      </div>
    </ListRow>
  );
}

/** No pinta nada si la cuenta no tiene compromisos vinculados. */
export function LinkedCommitments({
  debts,
  plans,
  className,
}: {
  debts: readonly LinkedDebtRow[];
  plans: readonly LinkedPlanRow[];
  className?: string;
}) {
  if (debts.length + plans.length === 0) return null;

  return (
    <Card padding="none" className={cn("min-w-0 overflow-hidden", className)}>
      <div className="px-4 pt-4 pb-3">
        <CardTitle>Compromisos vinculados</CardTitle>
        <CardDescription className="mt-0.5">
          Deudas y mensualidades que tienen esta cuenta como habitual.
        </CardDescription>
      </div>
      <div className="divide-y divide-line-2 border-t border-line-2">
        {debts.map((debt) => (
          <CommitmentRow
            key={debt.id}
            href={`/deudas/${debt.id}`}
            icon={debtIcon(debt.direction)}
            tone={debtTone(debt.direction)}
            title={debt.contactName}
            subtitle={debt.description}
            amount={fmtMinor(debt.remainingMinor, debt.currency)}
            caption={
              <span className="text-xs text-muted">
                {debt.direction === "RECEIVABLE" ? "por cobrar" : "por pagar"}
              </span>
            }
          />
        ))}
        {plans.map((plan) => (
          <CommitmentRow
            key={plan.id}
            href={`/mensualidades/${plan.id}`}
            icon={planIcon(plan.kind)}
            tone={planTone(plan.kind, {
              overdue: !!plan.nextDueAt && isOverdue(plan.nextDueAt),
            })}
            title={plan.description}
            subtitle={`${plan.contactName ?? "Sin contacto"} · ${
              FREQUENCY_LABELS[plan.frequency as Frequency] ?? plan.frequency
            }`}
            amount={fmtMinor(plan.amountMinor, plan.currency)}
            caption={
              plan.nextDueAt ? (
                <DueBadge dueAt={plan.nextDueAt} icon={false} />
              ) : (
                <span className="text-xs text-muted">sin cuota pendiente</span>
              )
            }
          />
        ))}
      </div>
    </Card>
  );
}
