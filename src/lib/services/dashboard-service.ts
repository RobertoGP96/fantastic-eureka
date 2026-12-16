// Servicio de preferencias del dashboard. Lo comparten la server action web
// (src/app/actions/dashboard-actions.ts) y la operación `dashboard.savePrefs`
// de la API móvil.

import {
  normalizeDashboardPrefs,
  serializeDashboardPrefs,
  type DashboardWidget,
} from "@/lib/dashboard-prefs";
import { dashboardPrefsSchema, type ActionResult } from "@/lib/schemas";
import { unexpectedFailure, type ServiceContext } from "./context";

/** Campos de un gadget que apuntan a una fila del usuario. */
type ReferenceKey =
  | "accountId"
  | "fromCurrencyId"
  | "toCurrencyId"
  | "debtId"
  | "planId";

function referencedIds(
  widgets: readonly DashboardWidget[],
  ...keys: ReferenceKey[]
): Set<string> {
  const ids = new Set<string>();
  for (const widget of widgets) {
    for (const key of keys) {
      const id = widget[key];
      if (id) ids.add(id);
    }
  }
  return ids;
}

/** De `ids`, los que son del usuario. Sin ids no se consulta nada. */
async function ownedIds(
  ids: ReadonlySet<string>,
  find: (ids: string[]) => Promise<{ id: string }[]>
): Promise<Set<string>> {
  if (ids.size === 0) return new Set();
  const rows = await find([...ids]);
  return new Set(rows.map((row) => row.id));
}

/**
 * Guarda las preferencias del dashboard en `User.dashboardPrefs`. Los
 * gadgets que referencian cuentas, monedas, deudas o mensualidades de otro
 * usuario (o borradas) se descartan en silencio: al renderizar tampoco
 * existirían. Una deuda saldada o una mensualidad finalizada SÍ se conservan:
 * siguen siendo del usuario y su tarjeta lo indica.
 */
export async function saveDashboardPrefs(
  { db, userId }: ServiceContext,
  input: unknown
): Promise<ActionResult<undefined>> {
  const parsed = dashboardPrefsSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Preferencias inválidas" };
  }

  try {
    const prefs = normalizeDashboardPrefs(parsed.data);

    // Propiedad: todo lo referenciado debe ser del usuario. Una consulta por
    // modelo (nunca una por gadget) y ninguna si nadie lo referencia.
    const accountIds = new Set([
      ...referencedIds(prefs.widgets, "accountId"),
      ...(prefs.accountIds ?? []),
    ]);
    const where = (ids: string[]) => ({ id: { in: ids }, userId });
    const select = { id: true } as const;
    const [validAccounts, validCurrencies, validDebts, validPlans] =
      await Promise.all([
        ownedIds(accountIds, (ids) =>
          db.account.findMany({ where: where(ids), select })
        ),
        ownedIds(
          referencedIds(prefs.widgets, "fromCurrencyId", "toCurrencyId"),
          (ids) => db.currency.findMany({ where: where(ids), select })
        ),
        ownedIds(referencedIds(prefs.widgets, "debtId"), (ids) =>
          db.debt.findMany({ where: where(ids), select })
        ),
        ownedIds(referencedIds(prefs.widgets, "planId"), (ids) =>
          db.paymentPlan.findMany({ where: where(ids), select })
        ),
      ]);

    // Un campo ausente no descarta nada (no aplica a ese tipo o es opcional):
    // los obligatorios ya los exigió normalizeDashboardPrefs.
    const owned = (valid: ReadonlySet<string>, id: string | undefined) =>
      id === undefined || valid.has(id);
    const widgets = prefs.widgets.filter(
      (widget) =>
        owned(validAccounts, widget.accountId) &&
        owned(validCurrencies, widget.fromCurrencyId) &&
        owned(validCurrencies, widget.toCurrencyId) &&
        owned(validDebts, widget.debtId) &&
        owned(validPlans, widget.planId)
    );
    const cleaned = normalizeDashboardPrefs({
      sections: prefs.sections,
      widgets,
      accountIds:
        prefs.accountIds === null
          ? null
          : prefs.accountIds.filter((id) => validAccounts.has(id)),
    });

    await db.user.update({
      where: { id: userId },
      data: { dashboardPrefs: serializeDashboardPrefs(cleaned) },
    });
    return { success: true, data: undefined };
  } catch (error) {
    return unexpectedFailure("saveDashboardPrefs", error, "No se pudieron guardar las preferencias");
  }
}
