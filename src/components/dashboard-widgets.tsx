import type { ReactNode } from "react";
import Link from "next/link";
import {
  Coins,
  LayoutGrid,
  LineChart,
  Plus,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { getAccountIcon } from "@/lib/account-icons";
import type { AccountWithBalance } from "@/lib/balances";
import { countedAccounts, totalsByCurrency } from "@/lib/balances-core";
import type { DashboardWidget } from "@/lib/dashboard-prefs";
import { ACCOUNT_TYPE_LABELS, type AccountType } from "@/lib/domain";
import { fmtMinor, fmtRate } from "@/lib/format";
import { activityMapData, incomeCardData } from "@/lib/metrics";
import type { BaseCurrencyInfo } from "@/lib/metrics-core";
import { toTxRow } from "@/lib/tx-rows";
import { cn } from "@/lib/utils";
import { RegisterTrigger } from "@/components/register-trigger";
import { ActivityMapCard } from "@/components/activity-map";
import { EmptyState } from "@/components/empty-state";
import { TxList } from "@/components/tx-list";
import { DenominationAvailability } from "@/components/denomination-availability";
import { IncomeCard } from "@/components/income-card";
import { RateSparkline } from "@/components/rate-sparkline";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Gadgets del dashboard (server components): tarjeta de una cuenta, totales
// por divisa, tasa de un par, resumen de ingresos y mapa de actividad. Los de
// deudas y mensualidades viven en commitment-widgets.tsx. Se instancian desde
// las preferencias del usuario (src/lib/dashboard-prefs.ts).
//
// Cada gadget va dentro de una celda del panel bento que es un contenedor con
// nombre (`@container/widget`, ver bento-panel.tsx): lo que dependa del ancho
// se escribe con variantes `@…/widget:`, nunca con las de la página
// (`@…/main:`), que no distinguen un gadget pequeño de uno grande.

/**
 * Marcador de posición de un gadget que no puede pintar su contenido: no hay
 * datos todavía, lo que mostraba ya no existe o su carga falló. Nunca se
 * devuelve null en su lugar: BentoPanel empareja gadgets y nodos POR ÍNDICE y
 * un hueco descolocaría a todos los siguientes.
 */
export function WidgetPlaceholder({
  icon = LayoutGrid,
  iconColor,
  title,
  description,
  ctaLabel,
  ctaHref,
}: {
  icon?: LucideIcon;
  iconColor?: string;
  title: string;
  description: string;
  ctaLabel?: string;
  ctaHref?: string;
}) {
  return (
    <EmptyState
      compact
      className="h-full"
      icon={icon}
      iconColor={iconColor}
      title={title}
      description={description}
      ctaLabel={ctaLabel}
      ctaHref={ctaHref}
    />
  );
}

/** Lo que muestra un gadget cuyos datos no se pudieron cargar. */
export function WidgetLoadError() {
  return (
    <WidgetPlaceholder
      icon={TriangleAlert}
      iconColor="text-danger"
      title="No se pudo cargar"
      description="Recarga la página. Si sigue fallando, quita este gadget desde «Personalizar Inicio»."
    />
  );
}

/**
 * Aísla un gadget: si al construirse lanza (típico: falla su consulta), pinta
 * el aviso en su celda en vez de tumbar Inicio entero — el personalizador vive
 * en esa página y es la única forma de quitar el gadget que falla.
 *
 * Es un try/catch y no un error boundary a propósito: los gadgets son server
 * components asíncronos sin hooks, así que se pueden llamar como funciones
 * (`render={() => AccountCardWidget(props)}`) y esperar aquí su resultado. Un
 * error boundary es de cliente: solo actuaría tras hidratar y obligaría a
 * envolver cada gadget en <Suspense>. Lo que NO cubre es un fallo al pintar
 * un componente anidado: por eso cada gadget espera TODOS sus datos antes de
 * devolver su JSX. No usar redirect()/notFound() dentro de un gadget: su
 * excepción de control acabaría aquí.
 */
export async function WidgetGuard({
  render,
}: {
  render: () => ReactNode | Promise<ReactNode>;
}) {
  try {
    return await render();
  } catch (error) {
    console.error("gadget de Inicio:", error);
    return <WidgetLoadError />;
  }
}

/** Tarjeta de UNA cuenta (de caja o no): saldo, accesos y extras opcionales. */
export async function AccountCardWidget({
  userId,
  widget,
  account,
}: {
  userId: string;
  widget: DashboardWidget;
  account: AccountWithBalance | undefined;
}) {
  if (!account) {
    return (
      <WidgetPlaceholder
        icon={Wallet}
        title="Cuenta no disponible"
        description="Ya no existe o está archivada. Elige otra o quita este gadget desde «Personalizar Inicio»."
      />
    );
  }

  const Icon = getAccountIcon(account.icon, account.type);
  const negative = account.balanceMinor < 0;

  // Las dos cargas opcionales se esperan aquí (y no al pintar) para que un
  // fallo de cualquiera lo recoja WidgetGuard. DenominationAvailability es un
  // server component asíncrono sin hooks: llamarlo devuelve su JSX ya resuelto.
  const [transactions, denominations] = await Promise.all([
    widget.showMovements
      ? prisma.transaction.findMany({
          where: {
            userId,
            OR: [{ accountId: account.id }, { counterAccountId: account.id }],
          },
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          take: 3,
          include: {
            account: { select: { name: true } },
            counterAccount: { select: { name: true } },
            currency: { select: { code: true, decimalPlaces: true } },
            counterCurrency: { select: { code: true, decimalPlaces: true } },
            category: { select: { name: true } },
          },
        })
      : [],
    widget.showDenominations && account.type === "CASH_BOX"
      ? DenominationAvailability({
          userId,
          accountId: account.id,
          currency: account.currency,
        })
      : null,
  ]);
  // Últimos movimientos, del más reciente al más antiguo (el orden ya viene
  // de la consulta: aquí NO se invierte).
  const rows = transactions.map((tx) =>
    toTxRow(tx, account.id, account.currency)
  );

  return (
    <div className="flex h-full flex-col gap-3">
      <Card asChild className="flex-1">
        <section>
          {/* Gadget ancho con movimientos: saldo a la izquierda y la lista a
              la derecha, en vez de una tarjeta a todo el ancho con cuatro
              líneas cortas apiladas. */}
          <div
            className={cn(
              widget.showMovements &&
                "@2xl/widget:grid @2xl/widget:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] @2xl/widget:items-start @2xl/widget:gap-x-6"
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-chip text-brand-ink">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/cuentas/${account.id}`}
                    className="block truncate text-sm font-semibold text-heading hover:text-brand-ink"
                  >
                    {account.name}
                  </Link>
                  <div className="truncate text-xs text-muted">
                    {ACCOUNT_TYPE_LABELS[account.type as AccountType] ??
                      account.type}{" "}
                    · {account.currency.code}
                  </div>
                </div>
              </div>
              <div
                className={`money mt-3 text-xl font-semibold tracking-tight ${
                  negative ? "text-danger" : "text-heading"
                }`}
              >
                {fmtMinor(account.balanceMinor, account.currency)}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <RegisterTrigger
                  accountId={account.id}
                  className={buttonVariants({ variant: "chip", size: "sm" })}
                >
                  <Plus className="size-3.5" />
                  Registrar aquí
                </RegisterTrigger>
                <Link
                  href={`/cuentas/${account.id}`}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  Ver cuenta
                </Link>
              </div>
            </div>
            {widget.showMovements && (
              <div className="mt-3 min-w-0 border-t border-line-2 pt-1 @2xl/widget:-my-2.5 @2xl/widget:border-t-0 @2xl/widget:pt-0">
                {rows.length > 0 ? (
                  <TxList rows={rows} bare />
                ) : (
                  <p className="py-3 text-center text-xs text-muted">
                    Sin movimientos todavía.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      </Card>
      {denominations}
    </div>
  );
}

/**
 * Suma de saldos por divisa, sin conversión (complementa el consolidado, y
 * como él deja fuera las cuentas de control).
 */
export function CurrencyTotalsWidget({
  accounts,
}: {
  accounts: AccountWithBalance[];
}) {
  const totals = totalsByCurrency(countedAccounts(accounts));
  if (totals.length === 0) {
    return (
      <WidgetPlaceholder
        icon={Coins}
        title="Sin totales todavía"
        description="Cuando crees una cuenta, aquí verás la suma de saldos por moneda."
      />
    );
  }
  return (
    <Card asChild className="h-full">
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-heading">
          <Coins className="size-4 text-brand-ink" />
          Totales por moneda
        </h2>
        {/* Las columnas salen del ancho del gadget: en uno pequeño cada moneda
            es una fila (código a la izquierda, total a la derecha) para que
            un importe largo no se parta entre la cifra y el código. */}
        <div className="grid grid-cols-1 gap-2 @xs/widget:grid-cols-2 @lg/widget:grid-cols-3 @3xl/widget:grid-cols-4">
          {totals.map((total) => (
            <div
              key={total.currency.id}
              className="flex items-baseline justify-between gap-3 rounded-xl bg-subtle px-3 py-2.5 @xs/widget:block"
            >
              <div className="text-[11px] font-medium text-muted">
                {total.currency.code}
              </div>
              <div
                className={`money text-base font-semibold @xs/widget:mt-0.5 ${
                  total.totalMinor < 0 ? "text-danger" : "text-heading"
                }`}
              >
                {fmtMinor(total.totalMinor, total.currency)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </Card>
  );
}

/** «Resumen de ingresos»: consulta las series y renderiza la tarjeta cliente. */
export async function IncomeCardWidget({
  userId,
  widget,
  base,
}: {
  userId: string;
  widget: DashboardWidget;
  base: (BaseCurrencyInfo & { code: string }) | null;
}) {
  const data = await incomeCardData(userId, base, widget.accountId);
  if (!data) {
    return widget.accountId ? (
      <WidgetPlaceholder
        icon={Wallet}
        title="Cuenta no disponible"
        description="La cuenta de este resumen ya no existe. Elige otra o quita el gadget desde «Personalizar Inicio»."
      />
    ) : (
      // Sin botón propio: sin moneda base Inicio ya trae arriba el aviso con
      // el enlace a Monedas.
      <WidgetPlaceholder
        icon={Coins}
        title="Falta la moneda base"
        description="Este resumen suma todas las cuentas en tu moneda base: define una en Monedas."
      />
    );
  }
  return (
    <IncomeCard
      // key: el período elegido vive en estado del cliente; sin ella, cambiar
      // «Empieza en» en el personalizador no surtía efecto hasta recargar.
      key={widget.defaultPeriod ?? "month"}
      heading={widget.title || data.accountName || "Resumen de ingresos"}
      config={{
        variant: widget.variant ?? "soft",
        metric: widget.metric ?? "income",
        defaultPeriod: widget.defaultPeriod ?? "month",
        showTabs: widget.showTabs !== false,
        showDelta: widget.showDelta !== false,
        showIncome: widget.showIncome !== false,
        showExpense: widget.showExpense !== false,
        showNet: widget.showNet !== false,
      }}
      currency={data.currency}
      series={data.series}
      missingRates={data.missingRates}
    />
  );
}

/**
 * Última tasa de un par con su tendencia (misma fuente que /tasas). Sin
 * códigos, alguna de sus monedas está oculta o se eliminó.
 */
export function RatePairWidget({
  fromCode,
  toCode,
  values,
}: {
  fromCode: string | undefined;
  toCode: string | undefined;
  values: number[];
}) {
  if (!fromCode || !toCode) {
    return (
      <WidgetPlaceholder
        icon={LineChart}
        title="Tasa no disponible"
        description="Usa una moneda oculta o eliminada. Elige otro par o quita este gadget desde «Personalizar Inicio»."
      />
    );
  }
  const latest = values.at(-1);
  return (
    <Card asChild className="flex h-full flex-col justify-center">
      <section>
        <div className="flex items-center gap-3">
          <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-chip text-brand-ink">
            <LineChart className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <Link
              href={`/tasas/${fromCode}/${toCode}`}
              className="block text-sm font-semibold text-heading hover:text-brand-ink"
            >
              {fromCode} → {toCode}
            </Link>
            <div className="text-xs text-muted">
              {latest !== undefined
                ? `1 ${fromCode} = ${fmtRate(latest)} ${toCode}`
                : "Sin tasas registradas para este par"}
            </div>
          </div>
          {values.length > 1 && <RateSparkline values={values} />}
        </div>
      </section>
    </Card>
  );
}

/** «Mapa de actividad»: movimientos por día del último año. */
export async function ActivityMapWidget({ userId }: { userId: string }) {
  const map = await activityMapData(userId);
  return <ActivityMapCard map={map} />;
}
