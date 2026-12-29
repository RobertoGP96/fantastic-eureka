// Tipos de las opciones que alimentan los formularios en drawer. Sin
// `server-only`: los importan los componentes cliente.

import type { BreakdownDenomination } from "@/components/denomination-breakdown-field";
import type { PairRateLite } from "@/lib/rate-resolve";

export interface ContactOption {
  id: string;
  name: string;
}

export interface CurrencyOption {
  id: string;
  code: string;
}

export interface AccountOption {
  id: string;
  name: string;
  currencyId: string;
}

/** Lo que necesitan los formularios de deuda y de mensualidad. */
export interface DebtFormOptions {
  contacts: ContactOption[];
  currencies: CurrencyOption[];
  accounts: AccountOption[];
}

/** Moneda con sus decimales: el alta de movimientos convierte montos. */
export interface RegisterCurrencyOption extends CurrencyOption {
  decimalPlaces: number;
}

export interface RegisterAccountOption {
  id: string;
  name: string;
  currency: RegisterCurrencyOption;
}

export interface RegisterCategoryOption {
  id: string;
  name: string;
  kind: string;
}

/**
 * Formulario de factura: el de deuda más las categorías y los decimales de
 * cada moneda (suma el desglose mientras se escribe).
 */
export interface InvoiceFormOptions extends DebtFormOptions {
  currencies: RegisterCurrencyOption[];
  categories: RegisterCategoryOption[];
}

/** Denominaciones (con stock derivado) por cuenta CASH_BOX. */
export type CashBoxStockMap = Record<string, BreakdownDenomination[]>;

/** Lo que necesita el formulario de alta de movimientos. */
export interface RegisterOptions {
  accounts: RegisterAccountOption[];
  categories: RegisterCategoryOption[];
  currencies: RegisterCurrencyOption[];
  pairRates: PairRateLite[];
  baseCurrencyId: string | null;
  cashBoxStock: CashBoxStockMap;
}
