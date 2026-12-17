import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { DueBadge } from "@/components/due-badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import {
  TILE_TONE,
  debtIcon,
  debtTone,
  planIcon,
  planTone,
  type CommitmentTone,
} from "@/lib/commitment-tones";
import { isOverdue } from "@/lib/dates";
import {
  FREQUENCY_LABELS,
  PLAN_KIND_LABELS,
  type Frequency,
  type PlanKind,
} from "@/lib/domain";
import { fmtMinor, type DisplayCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

// Tarjeta «Compromisos vinculados» del detalle de una cuenta: las deudas
// abiertas y las mensualidades activas que la tienen como «cuenta habitual».
// Es de solo lectura (cada fila enlaza a su detalle, donde se cobra, se paga
// o se cambia la cuenta). Sin "use client": DueBadge resuelve «hoy» al
// pintar, en servidor.
//
// Filas propias y no DebtCard/PlanCard: esas son las filas de las listas a
// todo el ancho (barra de avance, formulario de saldar embebido, rejilla de
// tres columnas) y esta tarjeta vive en la columna lateral de 4/12.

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

// Los tonos salen del mapa único de compromisos (commitment-tones). El
// sentido va SIEMPRE también en texto («por cobrar», «Pago · …»): aquí se
// mezclan las dos direcciones.

// Anillo hacia dentro: la tarjeta recorta lo que sobresale.
const ROW_LINK =
  "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

/** Fila: UN enlace con todo su texto dentro, como el resto de listas. */
function CommitmentRow({
  href,
  icon: Icon,
  tone,
  title,
  subtitle,
  amount,
  caption,
}: {
  href: string;
  icon: LucideIcon;
  tone: CommitmentTone;
  title: string;
  subtitle: string;
  amount: string;
  caption: ReactNode;
}) {
  return (
    <Link href={href} className={ROW_LINK}>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-9 flex-none items-center justify-center rounded-xl",
          TILE_TONE[tone]
        )}
      >
        <Icon className="size-[18px]" />
      </span>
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
    </Link>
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
        {debts.map((debt) => {
          const receivable = debt.direction === "RECEIVABLE";
          return (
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
                  {receivable ? "por cobrar" : "por pagar"}
                </span>
              }
            />
          );
        })}
        {plans.map((plan) => {
          const overdue = !!plan.nextDueAt && isOverdue(plan.nextDueAt);
          return (
            <CommitmentRow
              key={plan.id}
              href={`/mensualidades/${plan.id}`}
              icon={planIcon(plan.kind)}
              tone={planTone(plan.kind, { overdue })}
              title={plan.description}
              subtitle={[
                PLAN_KIND_LABELS[plan.kind as PlanKind] ?? plan.kind,
                plan.contactName ?? "Sin contacto",
                FREQUENCY_LABELS[plan.frequency as Frequency] ?? plan.frequency,
              ].join(" · ")}
              amount={fmtMinor(plan.amountMinor, plan.currency)}
              caption={
                plan.nextDueAt ? (
                  <DueBadge dueAt={plan.nextDueAt} icon={false} />
                ) : (
                  <span className="text-xs text-muted">
                    sin cuota pendiente
                  </span>
                )
              }
            />
          );
        })}
      </div>
    </Card>
  );
}
