import Link from "next/link";
import { Download, History } from "lucide-react";
import { RegisterTrigger } from "@/components/register-trigger";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard, StatGrid } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/progress-bar";
import { TxList } from "@/components/tx-list";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { latestRatesByCurrency } from "@/lib/balances";
import { COUNTED_TX_WHERE } from "@/lib/balances-core";
import { toTxRow } from "@/lib/tx-rows";
import { fmtMinor, fmtMinorParts } from "@/lib/format";
import { convertMinor } from "@/lib/money";
import { buildTxWhere, firstParam, resolveMonthParam } from "@/lib/report";
import { FilterBar } from "./filter-bar";

export const dynamic = "force-dynamic";

// La lista muestra como mucho estos movimientos; los totales NO dependen de
// este límite (se agregan aparte sobre todo el filtro).
const LIST_LIMIT = 200;

export default async function MovimientosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const user = await requireSessionUser();
  const filters = {
    mes: resolveMonthParam(firstParam(params.mes)),
    cuenta: firstParam(params.cuenta) ?? "",
    categoria: firstParam(params.categoria) ?? "",
    tipo: firstParam(params.tipo) ?? "",
  };
  const where = buildTxWhere(user.id, filters);

  const [
    transactions,
    totalCount,
    totals,
    accounts,
    allCategories,
    currencies,
    rates,
  ] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: {
        account: { select: { name: true, excludeFromTotals: true } },
        counterAccount: {
          select: {
            name: true,
            currency: { select: { code: true, decimalPlaces: true } },
          },
        },
        currency: { select: { id: true, code: true, decimalPlaces: true } },
        counterCurrency: { select: { code: true, decimalPlaces: true } },
        category: { select: { name: true } },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: LIST_LIMIT,
    }),
    prisma.transaction.count({ where }),
    // Totales sobre TODO el filtro, no sobre las filas listadas: con más de
    // 200 movimientos los totales se quedaban cortos sin avisar. Las cuentas
    // de control no cuentan, salvo que se esté filtrando por una cuenta.
    prisma.transaction.groupBy({
      by: ["kind", "currencyId", "categoryId"],
      where: {
        AND: [
          where,
          { kind: { in: ["INCOME", "EXPENSE"] } },
          ...(filters.cuenta ? [] : [COUNTED_TX_WHERE]),
        ],
      },
      _sum: { amountMinor: true },
    }),
    // Las activas y, si el filtro apunta a una archivada (se llega desde su
    // detalle con «Ver todos los movimientos»), también esa: sin ella el
    // selector se quedaba sin rótulo mientras la lista sí venía filtrada.
    prisma.account.findMany({
      where: {
        userId: user.id,
        OR: [
          { archived: false },
          ...(filters.cuenta ? [{ id: filters.cuenta }] : []),
        ],
      },
      select: { id: true, name: true, archived: true },
      orderBy: { createdAt: "asc" },
    }),
    // Todas (también las ocultas): los totales nombran categorías inactivas.
    prisma.category.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, active: true },
      orderBy: { name: "asc" },
    }),
    prisma.currency.findMany({
      where: { userId: user.id },
      select: { id: true, code: true, decimalPlaces: true, isBase: true },
    }),
    latestRatesByCurrency(user.id),
  ]);
  const accountOptions = accounts.map((account) => ({
    id: account.id,
    name: account.archived ? `${account.name} (archivada)` : account.name,
  }));
  // Igual con las categorías: las activas más la del filtro si está oculta.
  const categoryOptions = allCategories
    .filter((category) => category.active || category.id === filters.categoria)
    .map((category) => ({
      id: category.id,
      name: category.active ? category.name : `${category.name} (oculta)`,
    }));
  const categoryNames = new Map(allCategories.map((c) => [c.id, c.name]));
  const currencyById = new Map(currencies.map((c) => [c.id, c]));
  const base = currencies.find((currency) => currency.isBase) ?? null;

  // Totales y reporte por categoría convertidos a moneda base con la tasa vigente.
  let expenseMinor = 0;
  let incomeMinor = 0;
  // true si alguna cifra viene de otra moneda: los totales pasan a ser «≈».
  let converted = false;
  const byCategory = new Map<string, number>();
  const missingRates = new Set<string>();

  if (base) {
    for (const group of totals) {
      const currency = currencyById.get(group.currencyId);
      const sumMinor = group._sum.amountMinor ?? 0;
      if (!currency || sumMinor === 0) continue;
      let amountMinor = sumMinor;
      if (currency.id !== base.id) {
        const rate = rates.get(currency.id);
        if (!rate) {
          missingRates.add(currency.code);
          continue;
        }
        amountMinor = convertMinor(sumMinor, currency, base, rate.rateScaled);
        converted = true;
      }
      if (group.kind === "EXPENSE") {
        expenseMinor += amountMinor;
        const name =
          (group.categoryId && categoryNames.get(group.categoryId)) ||
          "Sin categoría";
        byCategory.set(name, (byCategory.get(name) ?? 0) + amountMinor);
      } else {
        incomeMinor += amountMinor;
      }
    }
  }
  const netMinor = incomeMinor - expenseMinor;
  // La lista sí trae los movimientos de las cuentas de control: si hay alguno
  // a la vista se avisa de que las cifras de arriba no lo suman.
  const listsUncounted =
    !filters.cuenta &&
    transactions.some(
      (tx) =>
        tx.account.excludeFromTotals &&
        (tx.kind === "INCOME" || tx.kind === "EXPENSE")
    );
  // Mismo prefijo que el saldo consolidado de Inicio y /cuentas.
  const approx = converted ? "≈ " : "";

  const topCategories = [...byCategory.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const maxCategory = topCategories[0]?.[1] ?? 0;

  // Del más reciente al más antiguo: el orden ya viene de la consulta, aquí
  // NO se invierte. Con filtro de cuenta, las filas se pintan desde SU
  // perspectiva: una transferencia recibida entra en positivo y en la moneda
  // de esa cuenta (en transferencias antiguas counterCurrency viene null y la
  // moneda es la de la cuenta de destino).
  const perspective = filters.cuenta || undefined;
  const rows = transactions.map((tx) =>
    toTxRow(
      tx,
      perspective,
      tx.counterCurrency ?? tx.counterAccount?.currency ?? undefined
    )
  );
  const hiddenCount = totalCount - transactions.length;

  // El CSV sale con el mismo filtro que la pantalla.
  const exportParams = new URLSearchParams({ mes: filters.mes });
  if (filters.cuenta) exportParams.set("cuenta", filters.cuenta);
  if (filters.categoria) exportParams.set("categoria", filters.categoria);
  if (filters.tipo) exportParams.set("tipo", filters.tipo);

  // Los nombres de categoría son texto, NO enlaces: los tests cuentan los
  // enlaces de toda la página y solo esperan los de las filas.
  const categoryCard = base && topCategories.length > 0 && (
    <Card>
      <SectionHeader size="sm" title="Gastos por categoría" />
      <div className="flex flex-col gap-3">
        {topCategories.map(([name, total]) => (
          <div key={name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-ink-soft">{name}</span>
              <span className="money flex-none font-semibold text-heading">
                {fmtMinor(total, base)}
              </span>
            </div>
            <ProgressBar
              className="mt-1.5"
              percent={(total / Math.max(1, maxCategory)) * 100}
              minPercent={4}
            />
          </div>
        ))}
      </div>
    </Card>
  );

  const list =
    rows.length === 0 ? (
      <EmptyState
        icon={History}
        title="Sin movimientos"
        description="No hay movimientos con estos filtros. Prueba otro período o registra uno nuevo."
        cta={
          <RegisterTrigger className={buttonVariants()}>
            Registrar
          </RegisterTrigger>
        }
      />
    ) : (
      <>
        {hiddenCount > 0 && (
          <p className="text-xs text-muted">
            Se muestran los {transactions.length} movimientos más recientes de{" "}
            {totalCount}. Los totales incluyen todos; para verlos uno a uno
            acota el filtro o exporta el CSV.
          </p>
        )}
        <TxList rows={rows} />
      </>
    );

  return (
    <Page>
      <ScreenHeader
        title="Movimientos"
        subtitle={`${totalCount} ${totalCount === 1 ? "movimiento" : "movimientos"}`}
        backHref="/mas"
        actions={
          // <a> y no <Link>: es una descarga, no una navegación. En móvil
          // queda «CSV»; el nombre completo va en aria-label.
          <a
            href={`/api/export?${exportParams.toString()}`}
            aria-label="Exportar CSV"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="size-3.5" />
            <span>
              <span className="hidden @xl/main:inline">Exportar </span>
              CSV
            </span>
          </a>
        }
      />

      <PageBody>
        <FilterBar
          filters={filters}
          accounts={accountOptions}
          categories={categoryOptions}
        />

        {/* Mismo orden que Inicio: ingresos, gastos y neto. En móvil el neto
            ocupa las dos columnas en vez de dejar media fila vacía. */}
        {base && (expenseMinor > 0 || incomeMinor > 0) && (
          <StatGrid cols={3}>
            <StatCard
              label="Ingresos"
              value={`${approx}${fmtMinorParts(incomeMinor, base).amount}`}
              unit={base.code}
            />
            <StatCard
              label="Gastos"
              value={`${approx}${fmtMinorParts(expenseMinor, base).amount}`}
              unit={base.code}
            />
            <StatCard
              label="Neto"
              value={`${approx}${fmtMinorParts(netMinor, base).amount}`}
              unit={base.code}
              tone={netMinor < 0 ? "danger" : "default"}
              className="col-span-2 @2xl/main:col-span-1"
            />
          </StatGrid>
        )}

        {listsUncounted && (
          <p className="text-xs text-muted">
            Los ingresos y gastos de tus cuentas de control aparecen en la
            lista, pero no suman en los totales.
          </p>
        )}

        {/* El aviso califica los totales: va pegado a ellos, no al pie. */}
        {missingRates.size > 0 && (
          <p className="rounded-xl bg-warn-bg px-3.5 py-2.5 text-xs font-medium text-warn">
            Los montos en {[...missingRates].join(", ")} no entran en los
            totales por falta de tasa.{" "}
            <Link href="/tasas" className="font-semibold underline">
              Registrar tasa
            </Link>
          </p>
        )}

        {categoryCard ? (
          // La lista va primero también en móvil: es el contenido de la
          // página, y el resumen por categoría la empujaba bajo el pliegue.
          <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-3 @4xl/main:col-span-8">
              {list}
            </div>
            <div className="min-w-0 @4xl/main:col-span-4">{categoryCard}</div>
          </div>
        ) : (
          // Sin gastos que desglosar no hay columna lateral: la lista ocupa
          // todo el ancho.
          <div className="flex flex-col gap-3">{list}</div>
        )}
      </PageBody>
    </Page>
  );
}
