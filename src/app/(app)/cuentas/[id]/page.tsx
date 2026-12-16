import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote, ChevronRight, History, Plus } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { TxList } from "@/components/tx-list";
import {
  AccountDeleteButton,
  AccountSettings,
  ArchivedAccountNotice,
} from "@/components/account-editor";
import { AccountSharePanel } from "@/components/account-share-panel";
import { requireSessionUser } from "@/lib/auth";
import { activeShareForAccount } from "@/lib/shares";
import { prisma } from "@/lib/db";
import { accountBalanceMinor } from "@/lib/balances";
import { activityDeltas } from "@/lib/account-activity";
import { debtProgress, sumAmounts } from "@/lib/debts-core";
import { fmtMinorParts } from "@/lib/format";
import { planContactName } from "@/lib/plans-core";
import { toTxRow } from "@/lib/tx-rows";
import { AccountActivityChart } from "@/components/account-activity-chart";
import {
  ACCOUNT_TYPE_LABELS,
  isCashLikeType,
  type AccountType,
} from "@/lib/domain";
import { DenominationAvailability } from "@/components/denomination-availability";
import {
  LinkedCommitments,
  type LinkedDebtRow,
  type LinkedPlanRow,
} from "./linked-commitments";

export const dynamic = "force-dynamic";

// Cuántos movimientos lista el detalle; el resto se ve en /movimientos.
const RECENT_LIMIT = 30;

// Icono de las acciones de cabecera: se oculta cuando la columna es estrecha
// para que en un móvil quede sitio para el nombre de la cuenta.
const ACTION_ICON = "hidden size-3.5 @xl/main:block";

// En escritorio son dos columnas (principal 8 + lateral 4). En móvil se
// «disuelven» (contents) y sus bloques pasan a ser hijos de UNA rejilla: así
// las denominaciones de la caja —que viven en la lateral— suben justo bajo el
// saldo en vez de quedar tras el gráfico y la lista de movimientos.
const COLUMN =
  "contents @4xl/main:flex @4xl/main:min-w-0 @4xl/main:flex-col @4xl/main:gap-5";

export default async function CuentaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireSessionUser();

  const account = await prisma.account.findFirst({
    where: { id, userId: user.id },
    include: { currency: true },
  });
  if (!account) notFound();

  const [
    balanceMinor,
    transactions,
    groups,
    ledger,
    countCount,
    share,
    linkedDebts,
    linkedPlans,
  ] = await Promise.all([
    accountBalanceMinor(account.id),
    prisma.transaction.findMany({
      where: {
        userId: user.id,
        OR: [{ accountId: account.id }, { counterAccountId: account.id }],
      },
      include: {
        account: { select: { name: true } },
        counterAccount: { select: { name: true } },
        currency: { select: { code: true, decimalPlaces: true } },
        counterCurrency: { select: { code: true, decimalPlaces: true } },
        category: { select: { name: true } },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: RECENT_LIMIT,
    }),
    prisma.accountGroup.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    // Libro mayor completo de la cuenta (campos mínimos) para el gráfico de
    // actividad; su longitud reemplaza al viejo count de movimientos.
    prisma.transaction.findMany({
      where: {
        userId: user.id,
        OR: [{ accountId: account.id }, { counterAccountId: account.id }],
      },
      select: {
        accountId: true,
        counterAccountId: true,
        kind: true,
        amountMinor: true,
        counterAmountMinor: true,
        occurredAt: true,
      },
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    }),
    prisma.cashCount.count({ where: { accountId: account.id } }),
    activeShareForAccount(user.id, account.id),
    // Compromisos en vigor cuya «cuenta habitual» es esta: deudas abiertas y
    // mensualidades activas. Antes no había camino de la cuenta a ellos.
    prisma.debt.findMany({
      where: { userId: user.id, accountId: account.id, status: "OPEN" },
      select: {
        id: true,
        direction: true,
        description: true,
        totalMinor: true,
        contact: { select: { name: true } },
        currency: { select: { code: true, decimalPlaces: true } },
        payments: { select: { amountMinor: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.paymentPlan.findMany({
      where: { userId: user.id, accountId: account.id, active: true },
      select: {
        id: true,
        kind: true,
        description: true,
        amountMinor: true,
        frequency: true,
        debtId: true,
        contact: { select: { name: true } },
        debt: { select: { contact: { select: { name: true } } } },
        currency: { select: { code: true, decimalPlaces: true } },
        // Solo la primera cuota pendiente: es la que da el vencimiento.
        installments: {
          where: { status: "PENDING" },
          select: { dueAt: true },
          orderBy: { dueAt: "asc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  // Deltas {t, deltaMinor} livianos para el gráfico (el período se elige en
  // el cliente sin volver al servidor).
  const activity = activityDeltas(account.id, ledger);

  // Últimos movimientos, del más reciente al más antiguo (el orden ya viene
  // de la consulta: aquí NO se invierte).
  const rows = transactions.map((tx) =>
    toTxRow(tx, account.id, account.currency)
  );

  const debtRows: LinkedDebtRow[] = linkedDebts.map((debt) => ({
    id: debt.id,
    direction: debt.direction,
    description: debt.description,
    contactName: debt.contact.name,
    remainingMinor: debtProgress(debt.totalMinor, sumAmounts(debt.payments))
      .remainingMinor,
    currency: debt.currency,
  }));
  // Una mensualidad que cuelga de una deuda ya listada no se repite: se llega
  // a ella desde su deuda.
  const listedDebtIds = new Set(linkedDebts.map((debt) => debt.id));
  const planRows: LinkedPlanRow[] = linkedPlans
    .filter((plan) => !plan.debtId || !listedDebtIds.has(plan.debtId))
    .map((plan) => ({
      id: plan.id,
      kind: plan.kind,
      description: plan.description,
      contactName: planContactName(plan),
      frequency: plan.frequency,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
      nextDueAt: plan.installments[0]?.dueAt ?? null,
    }));

  const balance = fmtMinorParts(balanceMinor, account.currency);
  const typeLabel =
    ACCOUNT_TYPE_LABELS[account.type as AccountType] ?? account.type;

  return (
    <Page>
      <ScreenHeader
        title={account.name}
        subtitle={`${typeLabel} · ${account.currency.code}`}
        backHref="/cuentas"
        actions={
          // Archivada: /registrar y /conteo solo admiten cuentas activas; el
          // enlace acababa preseleccionando en silencio otra cuenta.
          !account.archived && (
            <>
              {isCashLikeType(account.type) && (
                <Link
                  href={`/conteo/${account.id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Banknote className={ACTION_ICON} />
                  Arqueo
                </Link>
              )}
              <Link
                href={`/registrar?cuenta=${account.id}`}
                className={buttonVariants({ size: "sm" })}
              >
                <Plus className={ACTION_ICON} />
                Registrar
              </Link>
            </>
          )
        }
      />

      <PageBody>
        {/* Archivada: el aviso (con «Activar») va arriba del todo. En móvil
            los ajustes quedan al final de la página y era la única forma de
            reactivarla. */}
        {account.archived && (
          <ArchivedAccountNotice accountId={account.id} name={account.name} />
        )}

        {/* Las columnas y las tarjetas son <div>: el único <section> que
            envuelve «Movimientos recientes» es el suyo (lo exigen los tests).
            grid-cols-1: en móvil la columna tiene mínimo 0, así ningún hijo
            suelto la ensancha más allá de la pantalla. */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12">
          <div className={`${COLUMN} @4xl/main:col-span-8`}>
            {/* «Saldo actual» aparece UNA sola vez y lo pinta StatCard: el
                helper E2E saldoActual() sube al padre del rótulo y espera
                encontrar ahí el monto. order-first: en móvil abre la página
                (las denominaciones de la lateral van justo después). */}
            <StatCard
              size="lg"
              label="Saldo actual"
              value={balance.amount}
              unit={balance.code}
              tone={balanceMinor < 0 ? "danger" : "default"}
              className="order-first min-w-0 @4xl/main:order-none"
            />

            {activity.length > 0 && (
              <AccountActivityChart
                deltas={activity}
                currency={{
                  code: account.currency.code,
                  decimalPlaces: account.currency.decimalPlaces,
                }}
              />
            )}

            {/* El enlace al historial completo va FUERA del <section>: los
                tests esperan que dentro solo haya los enlaces de las filas. */}
            <div className="flex min-w-0 flex-col gap-3">
              <section>
                <SectionHeader
                  title="Movimientos recientes"
                  action={
                    ledger.length > rows.length ? (
                      <span className="flex-none text-xs text-muted">
                        Últimos {rows.length} de {ledger.length}
                      </span>
                    ) : undefined
                  }
                />
                {rows.length === 0 ? (
                  <EmptyState
                    compact
                    icon={History}
                    title="Sin movimientos todavía"
                    description="Lo que registres en esta cuenta aparecerá aquí."
                  />
                ) : (
                  <TxList rows={rows} />
                )}
              </section>
              {rows.length > 0 && (
                <Link
                  href={`/movimientos?cuenta=${account.id}&mes=todos`}
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "self-center",
                  })}
                >
                  Ver todos los movimientos
                  <ChevronRight className="size-3.5" />
                </Link>
              )}
            </div>
          </div>

          <div className={`${COLUMN} @4xl/main:col-span-4`}>
            {account.type === "CASH_BOX" && (
              // -order-1: en móvil, justo tras el saldo (order-first).
              <DenominationAvailability
                userId={user.id}
                accountId={account.id}
                currency={account.currency}
                className="-order-1 min-w-0 @4xl/main:order-none"
              />
            )}

            <LinkedCommitments debts={debtRows} plans={planRows} />

            <AccountSettings
              accountId={account.id}
              name={account.name}
              icon={account.icon}
              type={account.type}
              archived={account.archived}
              groups={groups}
              currentGroupId={account.groupId}
            />

            <AccountSharePanel
              accountId={account.id}
              accountName={account.name}
              share={
                share
                  ? {
                      token: share.token,
                      expiresAt: share.expiresAt.toISOString(),
                    }
                  : null
              }
            />

            {/* Lo destructivo, solo y al final, como en el detalle de un
                movimiento, una deuda o una mensualidad. */}
            <div className="flex min-w-0 justify-end">
              <AccountDeleteButton
                accountId={account.id}
                name={account.name}
                hasUsage={ledger.length + countCount > 0}
              />
            </div>
          </div>
        </div>
      </PageBody>
    </Page>
  );
}
