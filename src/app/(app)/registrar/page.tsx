import { Wallet } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { EmptyState } from "@/components/empty-state";
import { requireSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { panelHref } from "@/lib/panel-core";
import { latestPairRatesLite } from "@/lib/rates";
import { accountDenominationStock } from "@/lib/denominations";
import { RegisterForm, type CashBoxStockMap } from "./register-form";

export const dynamic = "force-dynamic";

const VALID_MODES = ["gasto", "ingreso", "transferencia"] as const;
type Mode = (typeof VALID_MODES)[number];

export default async function RegistrarPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; cuenta?: string }>;
}) {
  const { tipo, cuenta } = await searchParams;
  const user = await requireSessionUser();

  const [accounts, categories, currencies, base, pairRates] =
    await Promise.all([
      prisma.account.findMany({
        where: { archived: false, userId: user.id },
        include: {
          currency: { select: { id: true, code: true, decimalPlaces: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.category.findMany({
        where: { active: true, userId: user.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true, kind: true },
      }),
      prisma.currency.findMany({
        where: { active: true, userId: user.id },
        orderBy: { code: "asc" },
        select: { id: true, code: true, decimalPlaces: true },
      }),
      prisma.currency.findFirst({
        where: { isBase: true, userId: user.id },
        select: { id: true },
      }),
      latestPairRatesLite(user.id),
    ]);

  // Stock derivado por caja CASH_BOX: alimenta el desglose obligatorio y
  // el sugeridor de distribución del formulario.
  const cashBoxes = accounts.filter((account) => account.type === "CASH_BOX");
  const stocks = await Promise.all(
    cashBoxes.map((account) => accountDenominationStock(user.id, account.id))
  );
  const cashBoxStock: CashBoxStockMap = {};
  cashBoxes.forEach((account, i) => {
    const denominations = stocks[i].lines
      .filter((line) => line.active || line.quantity > 0)
      .map((line) => ({
        id: line.denominationId,
        valueMinor: line.valueMinor,
        kind: line.kind,
        available: Math.max(0, line.quantity),
      }));
    if (denominations.length > 0) cashBoxStock[account.id] = denominations;
  });

  const requestedMode: Mode = VALID_MODES.includes(tipo as Mode)
    ? (tipo as Mode)
    : "gasto";
  // Con una sola cuenta no se puede transferir (el formulario deshabilita
  // esa opción): «Transferir» desde Inicio abre entonces en gasto.
  const initialMode: Mode =
    requestedMode === "transferencia" && accounts.length < 2
      ? "gasto"
      : requestedMode;

  // ?cuenta= solo cuenta si es una cuenta activa del usuario.
  const initialAccountId = accounts.some((account) => account.id === cuenta)
    ? cuenta
    : undefined;

  return (
    <Page width="form">
      <ScreenHeader
        title="Registrar"
        subtitle="Gasto, ingreso o transferencia"
        // Si se llegó desde una cuenta, la flecha vuelve a ella.
        backHref={initialAccountId ? `/cuentas/${initialAccountId}` : "/"}
      />
      <PageBody>
        {accounts.length === 0 ? (
          // El «+» de la barra inferior es el control más visible en móvil:
          // sin cuentas, esto no puede ser un callejón sin salida.
          <EmptyState
            icon={Wallet}
            title="Primero crea una cuenta"
            description="Los movimientos se registran en una cuenta o caja. Crea la primera y vuelve aquí."
            ctaLabel="Crear cuenta"
            // La cuenta se crea en un drawer de /cuentas, no en una página.
            ctaHref={panelHref("/cuentas", "nueva-cuenta")}
          />
        ) : (
          // Sin <Card> aquí: RegisterForm pinta la suya.
          <RegisterForm
            accounts={accounts.map((account) => ({
              id: account.id,
              name: account.name,
              currency: account.currency,
            }))}
            categories={categories}
            currencies={currencies}
            pairRates={pairRates}
            baseCurrencyId={base?.id ?? null}
            cashBoxStock={cashBoxStock}
            initialMode={initialMode}
            initialAccountId={initialAccountId}
          />
        )}
      </PageBody>
    </Page>
  );
}
