import { upcomingInstallments, type UpcomingInstallment } from "@/lib/debts";
import { daysUntil, dueLabel } from "@/lib/dates";
import { fmtMinor } from "@/lib/format";
import type { InvoiceCardData } from "@/lib/invoice-cards";
import { upcomingInvoices } from "@/lib/invoices";
import { dueTone } from "@/lib/plans-core";
import { mergeUpcoming } from "@/lib/upcoming";
import {
  NotificationsBell,
  type InstallmentNotice,
} from "@/components/notifications-bell";

const MAX_NOTICES = 8;

/**
 * Cuotas y facturas por vencer → avisos serializables para la campana (cliente). Los
 * textos que dependen de «hoy» se resuelven AQUÍ, en el servidor: en el
 * navegador la zona horaria puede dar otro día y romper la hidratación.
 */
export function toInstallmentNotices(
  rows: readonly UpcomingInstallment[],
  invoices: readonly InvoiceCardData[] = []
): InstallmentNotice[] {
  return mergeUpcoming(rows, invoices)
    .slice(0, MAX_NOTICES)
    .map((item) => {
      const days = daysUntil(item.dueAt);
      return {
        id: item.id,
        href: item.href,
        title: item.title,
        subtitle: item.subtitle,
        amountText: fmtMinor(item.amountMinor, item.currency),
        dueText: dueLabel(item.dueAt),
        kind: item.kind,
        source: item.source,
        dueTone: dueTone(days),
        overdue: days < 0,
      };
    });
}

/**
 * Trae las cuotas y facturas por vencer y las sirve a la campana. Vive en el layout de
 * escritorio (dentro de <Suspense>), así que NO puede tumbarlo: un fallo de
 * la BD (arranque en frío de Neon) deja la campana vacía en vez de lanzar,
 * porque el error.tsx de (app) no cubre a su propio layout.
 * Las dos consultas van con cache(): en Inicio las comparte con la
 * sección «Próximos vencimientos».
 */
export async function InstallmentNotifications({
  userId,
}: {
  userId: string;
}) {
  // Por separado: si falla una de las dos, la otra sigue avisando.
  const [rows, invoices] = await Promise.all([
    upcomingInstallments(userId, 7).catch((error): UpcomingInstallment[] => {
      console.error("[notifications] No se pudieron cargar las cuotas", error);
      return [];
    }),
    upcomingInvoices(userId, 7).catch((error): InvoiceCardData[] => {
      console.error("[notifications] No se pudieron cargar las facturas", error);
      return [];
    }),
  ]);
  return <NotificationsBell items={toInstallmentNotices(rows, invoices)} />;
}
