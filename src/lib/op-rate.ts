// Operación en una divisa sobre una cuenta en otra: tasa propuesta, conversión
// y lectura de montos a medio escribir. Lo comparten el alta de movimientos y
// el pago de facturas. Puro (cliente) — se testea en op-rate.test.ts.

import {
  convertMinor,
  convertMinorInverse,
  invertRateScaled,
  minorToAmountInput,
  parseAmountToMinor,
  RATE_SCALE,
} from "@/lib/money";
import { resolveRateScaled } from "@/lib/rate-resolve";

/** Las tasas se escriben con la precisión con que se almacenan (×10 000). */
export const RATE_DECIMALS = { decimalPlaces: 4 };

export type RateDirection = "AMOUNT_TO_ACCOUNT" | "ACCOUNT_TO_AMOUNT";

interface OpCurrency {
  id: string;
  code: string;
  decimalPlaces: number;
}

/** Monto escrito → unidades menores; null si está vacío, es 0 o no se lee. */
export function amountOrNull(
  text: string,
  currency: { decimalPlaces: number } | undefined
): number | null {
  if (!currency) return null;
  try {
    const minor = parseAmountToMinor(text, currency);
    return minor > 0 ? minor : null;
  } catch {
    return null;
  }
}

/**
 * Tasa definida entre la moneda del monto y la de la cuenta, en la dirección
 * más legible (número ≥ 1, ej. «1 USD = 400 CUP»). null si no hay ninguna.
 */
export function suggestOpRate(
  pairMap: Map<string, number>,
  amountCurrencyId: string,
  accountCurrencyId: string,
  baseCurrencyId: string | null
): { rate: string; direction: RateDirection } | null {
  const toAccount = resolveRateScaled(
    pairMap,
    amountCurrencyId,
    accountCurrencyId,
    baseCurrencyId
  );
  const toAmount = resolveRateScaled(
    pairMap,
    accountCurrencyId,
    amountCurrencyId,
    baseCurrencyId
  );
  if (toAccount !== null && (toAmount === null || toAccount >= RATE_SCALE)) {
    return {
      rate: minorToAmountInput(toAccount, RATE_DECIMALS),
      direction: "AMOUNT_TO_ACCOUNT",
    };
  }
  if (toAmount !== null) {
    return {
      rate: minorToAmountInput(toAmount, RATE_DECIMALS),
      direction: "ACCOUNT_TO_AMOUNT",
    };
  }
  return null;
}

/** Monto convertido a la moneda de la cuenta, o null si falta algo. */
export function convertOpAmount(
  amount: string,
  amountCurrency: OpCurrency,
  accountCurrency: OpCurrency,
  rate: string,
  direction: RateDirection
): number | null {
  const opMinor = amountOrNull(amount, amountCurrency);
  const rateScaled = amountOrNull(rate, RATE_DECIMALS);
  if (opMinor === null || rateScaled === null) return null;
  try {
    const convert =
      direction === "ACCOUNT_TO_AMOUNT" ? convertMinorInverse : convertMinor;
    const minor = convert(opMinor, amountCurrency, accountCurrency, rateScaled);
    return minor > 0 ? minor : null;
  } catch {
    return null;
  }
}

/** La misma tasa escrita en la otra dirección; "" si no se puede invertir. */
export function flipRate(rate: string): string {
  const rateScaled = amountOrNull(rate, RATE_DECIMALS);
  if (rateScaled === null) return "";
  try {
    return minorToAmountInput(invertRateScaled(rateScaled), RATE_DECIMALS);
  } catch {
    return "";
  }
}

/** Desglose contado → líneas para la action (solo cantidades positivas). */
export function linesPayload(
  quantities: Record<string, number>
): { denominationId: string; quantity: number }[] | undefined {
  const entries = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([denominationId, quantity]) => ({ denominationId, quantity }));
  return entries.length > 0 ? entries : undefined;
}
