import "server-only";

import { TRANSACTION_KIND_LABELS, type TransactionKind } from "@/lib/domain";
import { fmtMinor } from "@/lib/format";
import type { TxRow } from "@/components/tx-list";

/** Lo mínimo de un movimiento para ponerle título. */
interface TxTitleSource {
  kind: string;
  accountId: string;
  note: string | null;
  account: { name: string };
  counterAccount: { name: string } | null;
  category: { name: string } | null;
}

interface TxWithRelations extends TxTitleSource {
  id: string;
  amountMinor: number;
  counterAmountMinor: number | null;
  occurredAt: Date;
  currency: { code: string; decimalPlaces: number };
  counterCurrency: { code: string; decimalPlaces: number } | null;
}

function kindLabel(kind: string): string {
  return TRANSACTION_KIND_LABELS[kind as TransactionKind] ?? kind;
}

/** Transferencia vista desde la cuenta que la RECIBE. */
function isIncomingTransfer(
  tx: { kind: string; accountId: string },
  perspectiveAccountId?: string
): boolean {
  return (
    perspectiveAccountId !== undefined &&
    tx.kind === "TRANSFER" &&
    tx.accountId !== perspectiveAccountId
  );
}

/**
 * Título de un movimiento: la categoría (o el tipo) en ingresos y gastos,
 * «Hacia X» / «Desde X» en transferencias y la nota en ajustes («Saldo
 * inicial»). Lo comparten las filas de historial y el <h1> del detalle, así
 * un movimiento se llama igual en la lista y al abrirlo.
 */
export function txTitle(
  tx: TxTitleSource,
  perspectiveAccountId?: string
): string {
  if (tx.kind === "TRANSFER") {
    return isIncomingTransfer(tx, perspectiveAccountId)
      ? `Desde ${tx.account.name}`
      : `Hacia ${tx.counterAccount?.name ?? "otra cuenta"}`;
  }
  if (tx.kind === "EXPENSE" || tx.kind === "INCOME") {
    return tx.category?.name ?? kindLabel(tx.kind);
  }
  return tx.note ?? kindLabel(tx.kind);
}

/**
 * Convierte una transacción en fila de historial desde la perspectiva de una
 * cuenta (signo relativo a ella) o global (perspectiveAccountId undefined:
 * signo del movimiento en su cuenta de origen).
 */
export function toTxRow(
  tx: TxWithRelations,
  perspectiveAccountId?: string,
  perspectiveCurrency?: { code: string; decimalPlaces: number }
): TxRow {
  const title = txTitle(tx, perspectiveAccountId);

  let amountMinor: number;
  let currency = tx.currency;

  if (tx.kind === "TRANSFER") {
    if (isIncomingTransfer(tx, perspectiveAccountId)) {
      amountMinor = tx.counterAmountMinor ?? 0;
      currency = perspectiveCurrency ?? tx.currency;
    } else {
      amountMinor = -tx.amountMinor;
    }
  } else if (tx.kind === "EXPENSE") {
    amountMinor = -tx.amountMinor;
  } else {
    // INCOME suma; ADJUSTMENT lleva el signo en amountMinor.
    amountMinor = tx.amountMinor;
  }

  const subtitleParts: string[] = [];
  if (perspectiveAccountId === undefined) subtitleParts.push(tx.account.name);
  // Ingreso/gasto multi-moneda: se muestra el monto original de la operación
  // (el principal ya va convertido a la moneda de la cuenta).
  if (
    (tx.kind === "INCOME" || tx.kind === "EXPENSE") &&
    tx.counterAmountMinor !== null &&
    tx.counterCurrency
  ) {
    subtitleParts.push(fmtMinor(tx.counterAmountMinor, tx.counterCurrency));
  }
  if (tx.note && title !== tx.note) subtitleParts.push(tx.note);

  return {
    id: tx.id,
    kind: tx.kind,
    title,
    subtitle: subtitleParts.join(" · "),
    occurredAt: tx.occurredAt,
    amountMinor,
    currency,
  };
}
