// Buscador general: cuentas, contactos, deudas, mensualidades, facturas,
// movimientos, comprobantes, categorías y monedas del usuario. SOLO LECTURA.
//
// Lo que es corto (todo menos los movimientos) se trae entero en columnas
// ligeras y se compara en memoria, sin acentos. Los movimientos pueden ser
// miles: se filtran en la BD, probando las grafías acentuadas de cada palabra
// (`accentVariants`) porque Postgres sí distingue los acentos.

import type { Prisma } from "@prisma/client";
import { daysUntil } from "@/lib/dates";
import {
  ACCOUNT_TYPE_LABELS,
  DEBT_DIRECTION_LABELS,
  DEBT_STATUS_LABELS,
  FREQUENCY_LABELS,
  PLAN_KIND_LABELS,
  TRANSACTION_KIND_LABELS,
  TRANSACTION_KINDS,
  type AccountType,
  type CategoryKind,
  type DebtDirection,
  type DebtStatus,
  type Frequency,
  type PlanKind,
} from "@/lib/domain";
import { fmtDate, fmtMinor, fmtSignedMinor } from "@/lib/format";
import { invoiceStatusLabel } from "@/lib/invoices-core";
import { planContactName } from "@/lib/plans-core";
import { receiptTitle, toReceiptOption } from "@/lib/receipts-core";
import type { ActionResult } from "@/lib/schemas";
import {
  accentVariants,
  rankMatches,
  SEARCH_GROUP_LIMIT,
  SEARCH_MIN_LENGTH,
  searchKey,
  searchTokens,
  tokenAmountMinor,
  type SearchGroup,
  type SearchGroupKey,
  type SearchHit,
} from "@/lib/search-core";
import { toTxRow } from "@/lib/tx-rows";
import { unexpectedFailure, type ServiceContext } from "./context";

const GROUP_LABELS: Record<SearchGroupKey, string> = {
  accounts: "Cuentas",
  contacts: "Contactos",
  debts: "Deudas",
  plans: "Mensualidades",
  invoices: "Facturas",
  transactions: "Movimientos",
  receipts: "Comprobantes",
  categories: "Categorías",
  currencies: "Monedas",
};

/** Una línea de subtítulo con las piezas que existan. */
const line = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" · ");

/** `%`, `_` y `\` son comodines de LIKE y Prisma no los escapa. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** Lo abierto primero: `status` no ordena por sí solo en la consulta. */
const openFirst = <T extends { status: string }>(rows: readonly T[]): T[] => [
  ...rows.filter((row) => row.status === "OPEN"),
  ...rows.filter((row) => row.status !== "OPEN"),
];

interface Named {
  id: string;
  name: string;
}

/**
 * Condición de un movimiento: TODAS las palabras, cada una en la nota, la
 * categoría, cualquiera de sus cuentas, el tipo o el monto exacto.
 */
export function transactionSearchWhere(
  userId: string,
  tokens: readonly string[],
  known: {
    accounts: readonly Named[];
    categories: readonly Named[];
    decimalPlaces: readonly number[];
  }
): Prisma.TransactionWhereInput {
  const idsMatching = (rows: readonly Named[], token: string) =>
    rows.filter((row) => searchKey(row.name).includes(token)).map((r) => r.id);

  return {
    // Frontera multi-tenant, fuera de cualquier OR.
    userId,
    AND: tokens.map((token) => {
      const OR: Prisma.TransactionWhereInput[] = accentVariants(token).map(
        (variant) => ({
          note: { contains: escapeLike(variant), mode: "insensitive" },
        })
      );
      const accountIds = idsMatching(known.accounts, token);
      if (accountIds.length > 0) {
        OR.push(
          { accountId: { in: accountIds } },
          { counterAccountId: { in: accountIds } }
        );
      }
      const categoryIds = idsMatching(known.categories, token);
      if (categoryIds.length > 0) OR.push({ categoryId: { in: categoryIds } });

      // El tipo, solo por su comienzo: «to» no pide todos los «Gasto».
      const kinds = TRANSACTION_KINDS.filter(
        (kind) =>
          token.length >= 3 &&
          searchKey(TRANSACTION_KIND_LABELS[kind]).startsWith(token)
      );
      if (kinds.length > 0) OR.push({ kind: { in: kinds } });

      for (const decimalPlaces of known.decimalPlaces) {
        const minor = tokenAmountMinor(token, decimalPlaces);
        if (minor === null) continue;
        OR.push(
          // Los ajustes guardan el signo en el monto.
          {
            amountMinor: { in: [minor, -minor] },
            currency: { decimalPlaces },
          },
          { counterAmountMinor: minor, counterCurrency: { decimalPlaces } }
        );
      }
      return { OR };
    }),
  };
}

export async function searchAll(
  { db, userId }: ServiceContext,
  query: unknown
): Promise<ActionResult<SearchGroup[]>> {
  if (typeof query !== "string") {
    return { success: false, error: "Búsqueda no válida." };
  }
  const tokens = searchTokens(query);
  if (searchKey(query).length < SEARCH_MIN_LENGTH || tokens.length === 0) {
    return { success: true, data: [] };
  }

  try {
    const currencySelect = { select: { code: true, decimalPlaces: true } };
    const [
      accounts,
      contacts,
      debts,
      plans,
      invoices,
      receipts,
      categories,
      currencies,
    ] = await Promise.all([
      db.account.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          type: true,
          icon: true,
          archived: true,
          currency: { select: { code: true } },
          group: { select: { name: true } },
        },
        orderBy: [{ archived: "asc" }, { createdAt: "asc" }],
      }),
      db.contact.findMany({
        where: { userId },
        select: { id: true, name: true, phone: true, note: true },
        orderBy: { name: "asc" },
      }),
      db.debt.findMany({
        where: { userId },
        select: {
          id: true,
          description: true,
          direction: true,
          status: true,
          totalMinor: true,
          currency: currencySelect,
          contact: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.paymentPlan.findMany({
        where: { userId },
        select: {
          id: true,
          description: true,
          kind: true,
          active: true,
          frequency: true,
          amountMinor: true,
          currency: currencySelect,
          contact: { select: { name: true } },
          debt: { select: { contact: { select: { name: true } } } },
        },
        orderBy: [{ active: "desc" }, { nextDueAt: "asc" }],
      }),
      db.invoice.findMany({
        where: { userId },
        select: {
          id: true,
          description: true,
          number: true,
          direction: true,
          status: true,
          totalMinor: true,
          dueAt: true,
          currency: currencySelect,
          contact: { select: { name: true } },
        },
        orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
      }),
      // Sin `fileKey`: la clave del archivo no sale del servidor.
      db.receipt.findMany({
        where: { userId },
        select: {
          id: true,
          reference: true,
          note: true,
          fileName: true,
          fileType: true,
          issuedAt: true,
        },
        orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
      }),
      db.category.findMany({
        where: { userId },
        select: { id: true, name: true, kind: true, active: true },
        orderBy: [{ active: "desc" }, { name: "asc" }],
      }),
      db.currency.findMany({
        where: { userId },
        select: { id: true, code: true, name: true, decimalPlaces: true },
        orderBy: { code: "asc" },
      }),
    ]);

    const foundAccounts = rankMatches(accounts, query, (account) => ({
      title: account.name,
      text: [
        account.name,
        account.group?.name,
        account.currency.code,
        ACCOUNT_TYPE_LABELS[account.type as AccountType],
      ],
    }));
    const foundContacts = rankMatches(contacts, query, (contact) => ({
      title: contact.name,
      text: [contact.name, contact.note],
      phone: contact.phone,
    }));
    const foundDebts = rankMatches(openFirst(debts), query, (debt) => ({
      title: debt.contact.name,
      text: [debt.contact.name, debt.description],
      amount: {
        minor: debt.totalMinor,
        decimalPlaces: debt.currency.decimalPlaces,
      },
    }));
    const foundPlans = rankMatches(plans, query, (plan) => ({
      title: plan.description,
      text: [plan.description, planContactName(plan)],
      amount: {
        minor: plan.amountMinor,
        decimalPlaces: plan.currency.decimalPlaces,
      },
    }));
    const foundInvoices = rankMatches(
      openFirst(invoices),
      query,
      (invoice) => ({
        title: invoice.description,
        text: [invoice.description, invoice.contact?.name],
        code: invoice.number,
        amount: {
          minor: invoice.totalMinor,
          decimalPlaces: invoice.currency.decimalPlaces,
        },
      })
    );
    const foundReceipts = rankMatches(receipts, query, (receipt) => ({
      title: receiptTitle(receipt),
      text: [receipt.note, receipt.fileName],
      code: receipt.reference,
    }));
    const foundCategories = rankMatches(categories, query, (category) => ({
      title: category.name,
      text: [category.name],
    }));
    const foundCurrencies = rankMatches(currencies, query, (currency) => ({
      title: currency.code,
      text: [currency.code, currency.name],
    }));

    const shownDebts = foundDebts.slice(0, SEARCH_GROUP_LIMIT);
    const shownInvoices = foundInvoices.slice(0, SEARCH_GROUP_LIMIT);
    const [transactions, paid, invoicePaid] = await Promise.all([
      db.transaction.findMany({
        where: transactionSearchWhere(userId, tokens, {
          accounts,
          categories,
          decimalPlaces: [...new Set(currencies.map((c) => c.decimalPlaces))],
        }),
        include: {
          account: { select: { name: true } },
          counterAccount: { select: { name: true } },
          currency: currencySelect,
          counterCurrency: currencySelect,
          category: { select: { name: true } },
        },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take: SEARCH_GROUP_LIMIT + 1,
      }),
      shownDebts.length > 0
        ? db.debtPayment.groupBy({
            by: ["debtId"],
            where: {
              debtId: { in: shownDebts.map((debt) => debt.id) },
              debt: { userId },
            },
            _sum: { amountMinor: true },
          })
        : [],
      shownInvoices.length > 0
        ? db.invoicePayment.groupBy({
            by: ["invoiceId"],
            where: {
              invoiceId: { in: shownInvoices.map((invoice) => invoice.id) },
              invoice: { userId },
            },
            _sum: { amountMinor: true },
          })
        : [],
    ]);
    const paidByDebt = new Map(
      paid.map((row) => [row.debtId, row._sum.amountMinor ?? 0])
    );
    const paidByInvoice = new Map(
      invoicePaid.map((row) => [row.invoiceId, row._sum.amountMinor ?? 0])
    );

    const group = <T>(
      key: SearchGroupKey,
      found: readonly T[],
      toHit: (row: T) => SearchHit
    ): SearchGroup => ({
      key,
      label: GROUP_LABELS[key],
      hits: found.slice(0, SEARCH_GROUP_LIMIT).map(toHit),
      hasMore: found.length > SEARCH_GROUP_LIMIT,
    });

    const groups: SearchGroup[] = [
      group("accounts", foundAccounts, (account) => ({
        id: account.id,
        href: `/cuentas/${account.id}`,
        title: account.name,
        subtitle: line(
          account.archived && "Archivada",
          ACCOUNT_TYPE_LABELS[account.type as AccountType] ?? account.type,
          account.currency.code,
          account.group?.name
        ),
        visual: {
          type: "account",
          icon: account.icon,
          accountType: account.type,
        },
      })),
      group("contacts", foundContacts, (contact) => ({
        id: contact.id,
        href: `/contactos/${contact.id}`,
        title: contact.name,
        subtitle: line(contact.phone, contact.note) || "Contacto",
        visual: { type: "contact" },
      })),
      group("debts", foundDebts, (debt) => {
        const open = debt.status === "OPEN";
        return {
          id: debt.id,
          href: `/deudas/${debt.id}`,
          title: debt.contact.name,
          subtitle: line(
            open
              ? DEBT_DIRECTION_LABELS[debt.direction as DebtDirection]
              : DEBT_STATUS_LABELS[debt.status as DebtStatus],
            debt.description
          ),
          // Cerrada no tiene pendiente: se muestra lo que fue.
          amountText: fmtMinor(
            open
              ? debt.totalMinor - (paidByDebt.get(debt.id) ?? 0)
              : debt.totalMinor,
            debt.currency
          ),
          visual: {
            type: "debt",
            direction: debt.direction,
            status: debt.status,
          },
        };
      }),
      group("plans", foundPlans, (plan) => ({
        id: plan.id,
        href: `/mensualidades/${plan.id}`,
        title: plan.description,
        subtitle: line(
          // El estado va delante: al final de la línea se truncaba.
          !plan.active && "Finalizada",
          PLAN_KIND_LABELS[plan.kind as PlanKind],
          FREQUENCY_LABELS[plan.frequency as Frequency],
          planContactName(plan)
        ),
        amountText: fmtMinor(plan.amountMinor, plan.currency),
        visual: { type: "plan", kind: plan.kind, active: plan.active },
      })),
      group("invoices", foundInvoices, (invoice) => {
        const open = invoice.status === "OPEN";
        const paidMinor = paidByInvoice.get(invoice.id) ?? 0;
        return {
          id: invoice.id,
          href: `/facturas/${invoice.id}`,
          title: invoice.description,
          subtitle: line(
            open
              ? DEBT_DIRECTION_LABELS[invoice.direction as DebtDirection]
              : invoiceStatusLabel({ ...invoice, paidMinor }),
            invoice.number && `N.º ${invoice.number}`,
            invoice.contact?.name
          ),
          // Como en las deudas: cerrada se muestra lo que fue.
          amountText: fmtMinor(
            open ? invoice.totalMinor - paidMinor : invoice.totalMinor,
            invoice.currency
          ),
          visual: {
            type: "invoice",
            direction: invoice.direction,
            status: invoice.status,
            // «Hoy» se resuelve en el servidor.
            overdue: invoice.dueAt !== null && daysUntil(invoice.dueAt) < 0,
          },
        };
      }),
      group("transactions", transactions, (tx) => {
        const row = toTxRow(tx);
        return {
          id: row.id,
          href: `/movimientos/${row.id}`,
          title: row.title,
          subtitle: line(fmtDate(row.occurredAt), row.subtitle),
          amountText: fmtSignedMinor(row.amountMinor, row.currency),
          visual: {
            type: "transaction",
            kind: row.kind,
            amountMinor: row.amountMinor,
          },
        };
      }),
      group("receipts", foundReceipts, (receipt) => {
        const { title, subtitle } = toReceiptOption(receipt);
        return {
          id: receipt.id,
          href: `/comprobantes/${receipt.id}`,
          title,
          subtitle: line(subtitle, receipt.note),
          visual: { type: "receipt", fileType: receipt.fileType },
        };
      }),
      // Una categoría no tiene detalle: lleva a todos sus movimientos.
      group("categories", foundCategories, (category) => ({
        id: category.id,
        href: `/movimientos?mes=todos&categoria=${category.id}`,
        title: category.name,
        subtitle: line(
          TRANSACTION_KIND_LABELS[category.kind as CategoryKind],
          "Ver sus movimientos"
        ),
        visual: { type: "category" },
      })),
      group("currencies", foundCurrencies, (currency) => ({
        id: currency.id,
        href: `/monedas/${currency.id}`,
        title: currency.code,
        subtitle: currency.name,
        visual: { type: "currency" },
      })),
    ];
    return { success: true, data: groups.filter((g) => g.hits.length > 0) };
  } catch (error) {
    return unexpectedFailure(
      "searchAll",
      error,
      "No se pudo buscar. Inténtalo de nuevo."
    );
  }
}
