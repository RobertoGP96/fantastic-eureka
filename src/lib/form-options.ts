import "server-only";

import { prisma } from "@/lib/db";
import { accountDenominationStock } from "@/lib/denominations";
import type {
  CashBoxStockMap,
  DebtFormOptions,
  InvoiceFormOptions,
  RegisterOptions,
} from "@/lib/form-option-types";
import { latestPairRatesLite } from "@/lib/rates";

// Loaders de las opciones de los formularios en drawer. Los formularios ya
// no tienen página propia (`/x/nueva`): viven en la lista o el detalle, así
// que es ESA página la que carga las opciones y se las pasa por props.
// Como llegan por props, cualquier action que revalide la página las
// refresca también con el drawer abierto.

/** Contactos, monedas activas y cuentas activas del usuario. */
export async function loadDebtFormOptions(
  userId: string
): Promise<DebtFormOptions & Pick<InvoiceFormOptions, "currencies">> {
  const [contacts, currencies, accounts] = await Promise.all([
    prisma.contact.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.currency.findMany({
      where: { userId, active: true },
      orderBy: [{ isBase: "desc" }, { code: "asc" }],
      select: { id: true, code: true, decimalPlaces: true },
    }),
    prisma.account.findMany({
      where: { userId, archived: false },
      // Por antigüedad: la primera es la preselección cuando no hay cuenta
      // vinculada (mismo orden que usaban las vistas antes del drawer).
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, currencyId: true },
    }),
  ]);
  return { contacts, currencies, accounts };
}

/** Lo mismo más las categorías activas (clasifican los pagos). */
export async function loadInvoiceFormOptions(
  userId: string
): Promise<InvoiceFormOptions> {
  const [options, categories] = await Promise.all([
    loadDebtFormOptions(userId),
    prisma.category.findMany({
      where: { userId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, kind: true },
    }),
  ]);
  return { ...options, categories };
}

/**
 * Opciones del alta de movimientos. Las usan la página /registrar y
 * `GET /api/registrar` (el panel, que se abre desde cualquier página y por
 * eso las pide al abrirse en vez de recibirlas por props).
 */
export async function loadRegisterOptions(
  userId: string
): Promise<RegisterOptions> {
  const [accounts, categories, currencies, base, pairRates] =
    await Promise.all([
      prisma.account.findMany({
        where: { archived: false, userId },
        select: {
          id: true,
          name: true,
          type: true,
          currency: { select: { id: true, code: true, decimalPlaces: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.category.findMany({
        where: { active: true, userId },
        orderBy: { name: "asc" },
        select: { id: true, name: true, kind: true },
      }),
      prisma.currency.findMany({
        where: { active: true, userId },
        orderBy: { code: "asc" },
        select: { id: true, code: true, decimalPlaces: true },
      }),
      prisma.currency.findFirst({
        where: { isBase: true, userId },
        select: { id: true },
      }),
      latestPairRatesLite(userId),
    ]);

  // Stock derivado por caja CASH_BOX: alimenta el desglose obligatorio y
  // el sugeridor de distribución del formulario.
  const cashBoxes = accounts.filter((account) => account.type === "CASH_BOX");
  const stocks = await Promise.all(
    cashBoxes.map((account) => accountDenominationStock(userId, account.id))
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

  return {
    accounts: accounts.map(({ id, name, currency }) => ({
      id,
      name,
      currency,
    })),
    categories,
    currencies,
    pairRates,
    baseCurrencyId: base?.id ?? null,
    cashBoxStock,
  };
}
