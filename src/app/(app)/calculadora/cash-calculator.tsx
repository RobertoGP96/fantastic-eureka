"use client";

import { useMemo, useState } from "react";
import { Eraser } from "lucide-react";
import {
  COUNT_LAYOUT,
  CountSummary,
  DenominationCounter,
  type CounterDenomination,
} from "@/components/denomination-counter";
import { CountShareButton } from "@/components/count-share";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { countedPieces, countedTotalMinor } from "@/lib/counting";
import { fmtMinor } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CalculatorCurrency {
  id: string;
  code: string;
  name: string;
  decimalPlaces: number;
  denominations: CounterDenomination[];
}

// Calculadora libre: cuenta efectivo por denominaciones sin tocar la BD.
// Las cantidades se guardan por moneda, así cambiar de divisa no borra
// el conteo en curso de la otra.
// Referencia estable para «sin cantidades»: un `{}` nuevo en cada render
// invalidaba los useMemo que dependen de `quantities`.
const NO_QUANTITIES: Record<string, number> = {};

export function CashCalculator({
  currencies,
}: {
  currencies: CalculatorCurrency[];
}) {
  const [currencyId, setCurrencyId] = useState(currencies[0].id);
  const [quantitiesByCurrency, setQuantitiesByCurrency] = useState<
    Record<string, Record<string, number>>
  >({});

  const currency =
    currencies.find((c) => c.id === currencyId) ?? currencies[0];
  const quantities = quantitiesByCurrency[currency.id] ?? NO_QUANTITIES;

  const setQty = (id: string, qty: number) => {
    setQuantitiesByCurrency((prev) => ({
      ...prev,
      [currency.id]: { ...(prev[currency.id] ?? {}), [id]: qty },
    }));
  };

  const clear = () => {
    setQuantitiesByCurrency((prev) => ({ ...prev, [currency.id]: {} }));
  };

  const totalMinor = useMemo(
    () => countedTotalMinor(currency.denominations, quantities),
    [currency, quantities]
  );
  const pieces = useMemo(() => countedPieces(quantities), [quantities]);

  // Mismo esqueleto que el arqueo (COUNT_LAYOUT): total siempre a la vista y
  // las acciones después de las denominaciones. La moneda decide qué se
  // cuenta, así que su selector va antes y fuera del esqueleto (primero en
  // el DOM, en móvil y en escritorio).
  return (
    <>
      {currencies.length > 1 && (
        <Segmented
          ariaLabel="Moneda"
          className="self-start"
          options={currencies.map((option) => ({
            value: option.id,
            label: option.code,
          }))}
          value={currency.id}
          onValueChange={setCurrencyId}
        />
      )}

      <div className={COUNT_LAYOUT.root}>
        <Card padding="none" className={cn("overflow-hidden", COUNT_LAYOUT.list)}>
          <DenominationCounter
            denominations={currency.denominations}
            quantities={quantities}
            onQtyChange={setQty}
            currency={currency}
          />
        </Card>

        <div className={COUNT_LAYOUT.aside}>
          <CountSummary total={fmtMinor(totalMinor, currency)}>
            <span className="money text-xs text-muted">
              {pieces === 1 ? "1 pieza" : `${pieces} piezas`}
            </span>
          </CountSummary>

          <div className="flex gap-2">
            <CountShareButton
              className="flex-1"
              denominations={currency.denominations}
              quantities={quantities}
              currency={currency}
            />
            <Button
              variant="outline"
              className="flex-1"
              onClick={clear}
              disabled={pieces === 0}
            >
              <Eraser className="size-4" />
              Limpiar
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
