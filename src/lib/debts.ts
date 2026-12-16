import "server-only";

import { cache } from "react";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  compareDebtsByUrgency,
  debtProgress,
  sumAmounts,
} from "@/lib/debts-core";
import { nextPending } from "@/lib/plans-core";

type Db = PrismaClient | Prisma.TransactionClient;

// Acepta un TransactionClient para releer el pendiente dentro de la
// transacción que registra el abono (evita sobrepagos por doble envío).
export async function debtRemainingMinor(
  debtId: string,
  db: Db = prisma
): Promise<number> {
  const [debt, paid] = await Promise.all([
    db.debt.findUnique({ where: { id: debtId } }),
    db.debtPayment.aggregate({
      where: { debtId },
      _sum: { amountMinor: true },
    }),
  ]);
  if (!debt) return 0;
  return debt.totalMinor - (paid._sum.amountMinor ?? 0);
}

/**
 * Bloquea la fila de la deuda hasta el final de la transacción. Llamar ANTES
 * de `debtRemainingMinor`: releer el pendiente dentro de la transacción no
 * basta por sí solo, porque con el aislamiento por defecto de Postgres (READ
 * COMMITTED) dos abonos simultáneos leen el mismo pendiente y ambos pasan. Con
 * el bloqueo el segundo espera al primero y ya ve su abono.
 * Se hace con un UPDATE de Prisma (y no con SELECT … FOR UPDATE en SQL crudo)
 * para no depender del search_path bajo PgBouncer.
 */
export async function lockDebt(
  tx: Prisma.TransactionClient,
  debtId: string
): Promise<void> {
  await tx.debt.update({
    where: { id: debtId },
    data: { updatedAt: new Date() },
    select: { id: true },
  });
}

/**
 * Una deuda que queda SALDADA ya no necesita sus planes: las cuotas
 * pendientes pasan a SKIPPED y los planes se desactivan. Lo comparten el
 * abono directo y la edición de un movimiento de abono.
 */
export async function closeDebtPlans(
  tx: Prisma.TransactionClient,
  userId: string,
  debtId: string
): Promise<void> {
  await tx.installment.updateMany({
    where: { plan: { debtId, userId }, status: "PENDING" },
    data: { status: "SKIPPED" },
  });
  await tx.paymentPlan.updateMany({
    where: { debtId, userId },
    data: { active: false },
  });
}

// cache() de React: la campana del layout y la sección de Inicio piden lo
// mismo en un único render y así comparten una sola consulta. Solo deduplica
// dentro de ese render; fuera (acciones, API móvil) se ejecuta cada vez.
const loadUpcomingInstallments = cache(
  async (userId: string, withinDays: number) => {
    const limit = new Date();
    limit.setDate(limit.getDate() + withinDays);
    limit.setHours(23, 59, 59, 999);

    return prisma.installment.findMany({
      where: {
        status: "PENDING",
        dueAt: { lte: limit },
        plan: { active: true, userId },
      },
      include: {
        plan: {
          include: {
            currency: { select: { code: true, decimalPlaces: true } },
            contact: { select: { name: true } },
            debt: { include: { contact: { select: { name: true } } } },
          },
        },
      },
      orderBy: { dueAt: "asc" },
    });
  }
);

/** Cuotas pendientes vencidas o que vencen dentro de `withinDays` días. */
export function upcomingInstallments(userId: string, withinDays = 7) {
  // El valor por defecto se resuelve aquí: cache() distingue (id) de (id, 7).
  return loadUpcomingInstallments(userId, withinDays);
}

export type UpcomingInstallment = Awaited<
  ReturnType<typeof upcomingInstallments>
>[number];

export interface OpenDebtOverview {
  id: string;
  direction: string;
  description: string;
  createdAt: Date;
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  pct: number;
  currencyId: string;
  currency: { id: string; code: string; decimalPlaces: number };
  contactId: string;
  contactName: string;
  nextDueAt: Date | null;
}

// cache() de React, como arriba: varios gadgets de Inicio (y quien arma las
// opciones del personalizador) piden las deudas abiertas en el mismo render y
// comparten esta única consulta.
const loadOpenDebtsOverview = cache(
  async (userId: string): Promise<OpenDebtOverview[]> => {
    const debts = await prisma.debt.findMany({
      where: { userId, status: "OPEN" },
      select: {
        id: true,
        direction: true,
        description: true,
        createdAt: true,
        totalMinor: true,
        currencyId: true,
        contact: { select: { id: true, name: true } },
        currency: { select: { id: true, code: true, decimalPlaces: true } },
        payments: { select: { amountMinor: true } },
        // Solo hace falta la primera cuota pendiente de cada plan activo.
        plans: {
          where: { active: true },
          select: {
            installments: {
              where: { status: "PENDING" },
              select: { dueAt: true, status: true },
              orderBy: { dueAt: "asc" },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return debts
      .map((debt): OpenDebtOverview => {
        const progress = debtProgress(
          debt.totalMinor,
          sumAmounts(debt.payments)
        );
        const next = nextPending(
          debt.plans.flatMap((plan) => plan.installments)
        );
        return {
          id: debt.id,
          direction: debt.direction,
          description: debt.description,
          createdAt: debt.createdAt,
          totalMinor: debt.totalMinor,
          ...progress,
          currencyId: debt.currencyId,
          currency: debt.currency,
          contactId: debt.contact.id,
          contactName: debt.contact.name,
          nextDueAt: next?.dueAt ?? null,
        };
      })
      .sort(compareDebtsByUrgency);
  }
);

/**
 * Deudas ABIERTAS del usuario con su avance y próxima cuota. UNA consulta.
 * Llegan ordenadas por urgencia (`compareDebtsByUrgency`: vencimiento más
 * cercano primero). El array se comparte entre quienes lo piden en el mismo
 * render: NO mutarlo (para reordenar, copiar antes).
 */
export function openDebtsOverview(userId: string): Promise<OpenDebtOverview[]> {
  return loadOpenDebtsOverview(userId);
}
