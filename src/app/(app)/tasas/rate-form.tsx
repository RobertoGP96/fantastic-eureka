"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createExchangeRate } from "@/app/actions/rate-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

interface CurrencyOption {
  id: string;
  code: string;
}

interface RateFormProps {
  currencies: CurrencyOption[];
  /** Par preseleccionado; sin él, la segunda moneda contra la primera. */
  defaultFromId?: string;
  defaultToId?: string;
  /**
   * Par fijo (detalle de un par): no se pintan los selectores, solo la tasa.
   * Exige `defaultFromId` y `defaultToId`.
   */
  lockPair?: boolean;
}

// Formulario sin marco: la tarjeta y el título «Registrar tasa» los pone la
// página. Dos filas (par de monedas / tasa + guardar) para que quepa tanto en
// la columna lateral de escritorio como en móvil.
export function RateForm({
  currencies,
  defaultFromId,
  defaultToId,
  lockPair = false,
}: RateFormProps) {
  const router = useRouter();
  const { showToast } = useUI();
  const rateId = useId();
  const [fromCurrencyId, setFromCurrencyId] = useState(
    defaultFromId ?? currencies[1]?.id ?? currencies[0]?.id ?? ""
  );
  const [toCurrencyId, setToCurrencyId] = useState(
    defaultToId ?? currencies[0]?.id ?? ""
  );
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const from = currencies.find((c) => c.id === fromCurrencyId);
  const to = currencies.find((c) => c.id === toCurrencyId);
  const samePair = fromCurrencyId === toCurrencyId;
  const pairReady = Boolean(from && to && !samePair);

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      createExchangeRate({ fromCurrencyId, toCurrencyId, rate })
    );
    // La pantalla no navega: el formulario vuelve a quedar listo. No hay
    // doble envío porque, con la tasa vacía, «Guardar» sigue deshabilitado.
    setSaving(false);
    if (result.success) {
      showToast("Tasa guardada");
      setRate("");
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {!lockPair && (
        <div className="flex items-center gap-2">
          <Select value={fromCurrencyId} onValueChange={setFromCurrencyId}>
            <SelectTrigger
              variant="form"
              className="min-w-0 flex-1"
              aria-label="Moneda de origen"
            >
              <SelectValue placeholder="De" />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((currency) => (
                <SelectItem key={currency.id} value={currency.id}>
                  {currency.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ArrowRight className="size-4 flex-none text-muted" />
          <Select value={toCurrencyId} onValueChange={setToCurrencyId}>
            <SelectTrigger
              variant="form"
              className="min-w-0 flex-1"
              aria-label="Moneda de destino"
            >
              <SelectValue placeholder="A" />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((currency) => (
                <SelectItem key={currency.id} value={currency.id}>
                  {currency.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Rótulo visible que dice QUÉ se escribe: antes el único texto del
          campo era el ejemplo «435.5». */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={rateId} className="text-sm font-medium text-ink-soft">
          {pairReady && from && to
            ? `Tasa (${to.code} por 1 ${from.code})`
            : "Tasa"}
        </label>
        <div className="flex items-center gap-2">
          <Input
            id={rateId}
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            inputMode="decimal"
            placeholder="Ej. 435.5"
            className="money"
            required
          />
          <Button
            type="submit"
            className="flex-none"
            disabled={saving || !rate.trim() || !pairReady}
          >
            {saving ? "Guardando…" : "Guardar"}
          </Button>
        </div>
        {from && to && (
          <p className="text-xs text-muted">
            {samePair
              ? "Elige dos monedas distintas."
              : `Hasta 4 decimales. El par inverso ${to.code} → ${from.code} se calcula solo.`}
          </p>
        )}
      </div>

      <FormError>{error}</FormError>
    </form>
  );
}
