import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote, ChevronRight, History, Plus } from "lucide-react";
import { RegisterTrigger } from "@/components/register-trigger";
import { AccountActivityChart } from "@/components/account-activity-chart";
import { AccountEditForm } from "@/components/account-edit-form";
import {
  AccountManage,
  ArchivedAccountNotice,
} from "@/components/account-manage";
import { AccountSharePanel } from "@/components/account-share-panel";
import { DenominationAvailability } from "@/components/denomination-availability";
import { EmptyState } from "@/components/empty-state";
import { PanelDrawer } from "@/components/form-drawer";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { StatCard } from "@/components/stat-card";
import { TxList } from "@/components/tx-list";
import { buttonVariants } from "@/components/ui/button";
import { requireSessionUser } from "@/lib/auth";
import { activeShareForAccount } from "@/lib/shares";
import { prisma } from "@/lib/db";
import { accountBalanceMinor } from "@/lib/balances";
import { activityDeltas } from "@/lib/account-activity";
import { getAccountIcon } from "@/lib/account-icons";
import { debtProgress, sumAmounts } from "@/lib/debts-core";
import { fmtMinorParts } from "@/lib/format";
import { comparePlansByUrgency, planContactName } from "@/lib/plans-core";
import { toTxRow } from "@/lib/tx-rows";
import {
  ACCOUNT_TYPE_LABELS,
  isCashLikeType,
  type AccountType,
} from "@/lib/domain";
import {
  LinkedCommitments,
  type LinkedDebtRow,
  type LinkedPlanRow,
} from "./linked-commitments";

export const dynamic = "force-dynamic";

/** Drawer de edición (`/cuentas/[id]#panel=editar-cuenta`). */
const EDIT_ACCOUNT_PANEL = "editar-cuenta";

// Icono de las acciones de cabecera: se oculta cuando la columna es estrecha
// para que en un móvil quede sitio para el nombre de la cuenta.
const ACTION_ICON = "hidden size-3.5 @xl/main:block";

/** Movimientos que lista el detalle; el resto se ve en /movimientos. */
const RECENT_LIMIT = 30;

// Columnas del detalle. En móvil son `contents`: sus hijos pasan a ser hijos
// directos de la rejilla y se pueden reordenar entre columnas con `order`. Así
// las denominaciones de la caja —que viven en la lateral— suben justo bajo el
// saldo en vez de quedar tras el gráfico y la lista de movimientos
// (`SplitLayout` solo sabe adelantar la columna lateral entera). Son <div>,
// igual que las de SplitLayout: ver la nota junto a la rejilla.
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
    include: { currency: true, group: { select: { name: true } } },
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
      // Opciones del drawer «Editar cuenta».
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
      // Compromisos en vigor cuya «cuenta habitual» es esta: deudas abiertas
      // y mensualidades activas. Antes no había camino de la cuenta a ellos.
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
  // a ella desde su deuda. Las demás, por urgencia (la que vence antes,
  // primero), como en /mensualidades.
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
    }))
    .sort(comparePlansByUrgency);

  const balance = fmtMinorParts(balanceMinor, account.currency);
  const typeLabel =
    ACCOUNT_TYPE_LABELS[account.type as AccountType] ?? account.type;
  const Icon = getAccountIcon(account.icon, account.type);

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
              <RegisterTrigger
                accountId={account.id}
                className={buttonVariants({ size: "sm" })}
              >
                <Plus className={ACTION_ICON} />
                Registrar
              </RegisterTrigger>
            </>
          )
        }
      />

      <PageBody>
        {/* Archivada: el aviso (con «Activar») va arriba del todo. En móvil
            «Gestionar cuenta» queda al final de la página y era la única
            forma de reactivarla; además explica por qué no hay «Registrar». */}
        {account.archived && (
          <ArchivedAccountNotice accountId={account.id} name={account.name} />
        )}

        {/* Las columnas y las tarjetas son <div>: el único <section> que
            envuelve «Movimientos recientes» es el suyo (lo exigen los tests).
            grid-cols-1: en móvil la columna tiene mínimo 0, así ningún hijo
            suelto la ensancha más allá de la pantalla. */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12 @4xl/main:items-start">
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
              hint={
                account.excludeFromTotals
                  ? "Cuenta de control: no suma en tus totales generales"
                  : undefined
              }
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
                tests esperan que dentro solo haya los enlaces de las filas
                (por eso el contador es un <span> y no la acción-enlace de
                Section). */}
            <div className="flex min-w-0 flex-col gap-3">
              <Section
                title="Movimientos recientes"
                action={
                  ledger.length > rows.length ? (
                    <span className="flex-none text-xs text-muted">
                      Últimos {rows.length} de {ledger.length}
                    </span>
                  ) : undefined
                }
              >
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
              </Section>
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

            {/* Nombre, icono y grupo se cambian en el drawer «Editar
                cuenta»; aquí solo se resume lo que hay. */}
            <AccountManage
              accountId={account.id}
              name={account.name}
              archived={account.archived}
              hasUsage={ledger.length + countCount > 0}
              editPanel={EDIT_ACCOUNT_PANEL}
            >
              <div className="flex items-center gap-3">
                <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-chip text-brand-ink">
                  <Icon className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-heading">
                    {account.currency.code} · {account.currency.name}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {account.group?.name ?? "Sin grupo"}
                    {account.excludeFromTotals && " · Cuenta de control"}
                  </div>
                </div>
              </div>
            </AccountManage>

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
          </div>
        </div>
      </PageBody>

      {/* El drawer va por portal: no cuenta para el layout de <Page>. */}
      <PanelDrawer panel={EDIT_ACCOUNT_PANEL} title="Editar cuenta">
        <AccountEditForm
          accountId={account.id}
          name={account.name}
          icon={account.icon}
          groupId={account.groupId}
          excludeFromTotals={account.excludeFromTotals}
          groups={groups}
        />
      </PanelDrawer>
    </Page>
  );
}
