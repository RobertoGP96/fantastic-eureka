import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/db";
import {
  comparePlansByUrgency,
  planContactId,
  planContactName,
} from "@/lib/plans-core";

export interface ActivePlanOverview {
  id: string;
  kind: string;
  description: string;
  active: true;
  amountMinor: number;
  frequency: string;
  currencyId: string;
  currency: { id: string; code: string; decimalPlaces: number };
  contactId: string | null;
  contactName: string | null;
  debtId: string | null;
  next: { id: string; dueAt: Date; amountMinor: number } | null;
  /** = next?.dueAt ?? null (para comparePlansByUrgency). */
  nextDueAt: Date | null;
}

// cache() de React (mismo patrón que upcomingInstallments en debts.ts): los
// gadgets de mensualidades de Inicio y el personalizador piden los planes
// activos en un único render y comparten esta consulta. Solo deduplica dentro
// de ese render.
const loadActivePlansOverview = cache(
  async (userId: string): Promise<ActivePlanOverview[]> => {
    const plans = await prisma.paymentPlan.findMany({
      where: { userId, active: true },
      select: {
        id: true,
        kind: true,
        description: true,
        amountMinor: true,
        frequency: true,
        currencyId: true,
        contactId: true,
        debtId: true,
        currency: { select: { id: true, code: true, decimalPlaces: true } },
        contact: { select: { id: true, name: true } },
        debt: {
          select: {
            id: true,
            contactId: true,
            contact: { select: { name: true } },
          },
        },
        // Solo la primera cuota pendiente: cargar todas las cuotas de cada
        // plan (52 al año en uno semanal) para quedarse con una no escala.
        installments: {
          where: { status: "PENDING" },
          select: { id: true, dueAt: true, amountMinor: true },
          orderBy: { dueAt: "asc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return plans
      .map((plan): ActivePlanOverview => {
        const next = plan.installments[0] ?? null;
        return {
          id: plan.id,
          kind: plan.kind,
          description: plan.description,
          active: true,
          amountMinor: plan.amountMinor,
          frequency: plan.frequency,
          currencyId: plan.currencyId,
          currency: plan.currency,
          contactId: planContactId(plan),
          contactName: planContactName(plan),
          debtId: plan.debtId,
          next,
          nextDueAt: next?.dueAt ?? null,
        };
      })
      .sort(comparePlansByUrgency);
  }
);

/**
 * Planes ACTIVOS con su próxima cuota pendiente. UNA consulta.
 * Llegan ordenados por urgencia (`comparePlansByUrgency`: vencimiento más
 * cercano primero, sin cuota al final). El contacto es el efectivo: el del
 * plan o el de su deuda. El array se comparte entre quienes lo piden en el
 * mismo render: NO mutarlo (para reordenar, copiar antes).
 */
export function activePlansOverview(
  userId: string
): Promise<ActivePlanOverview[]> {
  return loadActivePlansOverview(userId);
}
