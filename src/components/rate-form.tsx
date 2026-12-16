"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FORM_DRAWER_FORM,
  FormDrawerBody,
  FormDrawerFooter,
  useFormDrawer,
} from "@/components/form-drawer";
import { Field, FormError } from "@/components/form-field";
import { createExchangeRate } from "@/app/actions/rate-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

interface CurrencyOption {
  id: string;
  code: string;
}

/**
 * Registro de una tasa por PAR (vive en un drawer). `defaultFromId` /
 * `defaultToId` preseleccionan el par; sin ellos se propone «segunda moneda →
 * primera» (la primera es la base).
 *
 * `lockPair` (el detalle de un par): el par queda FIJO en los dos `default*`
 * y no se pintan los selectores. Sin esto, desde un drawer titulado «Nueva
 * tasa para USD → CUP» se podía guardar la tasa de otro par.
 */
export function RateForm({
  currencies,
  defaultFromId,
  defaultToId,
  lockPair = false,
}: {
  currencies: CurrencyOption[];
  defaultFromId?: string;
  defaultToId?: string;
  lockPair?: boolean;
}) {
  const { showToast } = useUI();
  const { setBusy, close } = useFormDrawer();
  const [fromCurrencyId, setFromCurrencyId] = useState(
    defaultFromId ?? currencies[1]?.id ?? currencies[0]?.id ?? ""
  );
  const [toCurrencyId, setToCurrencyId] = useState(
    defaultToId ?? currencies[0]?.id ?? ""
  );
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (currencies.length < 2) {
    return (
      <FormDrawerBody>
        <p className="rounded-xl border border-line bg-card px-3.5 py-3 text-sm text-muted">
          Hacen falta al menos dos monedas activas para registrar una tasa.
          Añade o activa otra en{" "}
          <Link
            href="/monedas"
            className="font-semibold text-brand-ink hover:text-brand-mid"
          >
            Monedas
          </Link>
          .
        </p>
      </FormDrawerBody>
    );
  }

  const from = currencies.find((c) => c.id === fromCurrencyId);
  const to = currencies.find((c) => c.id === toCurrencyId);
  const samePair = fromCurrencyId === toCurrencyId;

  const submit = async () => {
    setSaving(true);
    setBusy(true);
    setError(null);
    const result = await runAction(() =>
      createExchangeRate({ fromCurrencyId, toCurrencyId, rate })
    );
    if (result.success) {
      // `saving` sigue en true mientras se cierra (anti doble envío).
      showToast("Tasa guardada");
      close();
    } else {
      setSaving(false);
      setBusy(false);
      setError(result.error);
    }
  };

  return (
    <form
      className={FORM_DRAWER_FORM}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <FormDrawerBody>
        {!lockPair && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
            <Field label="De">
              <Select value={fromCurrencyId} onValueChange={setFromCurrencyId}>
                <SelectTrigger variant="form" className="w-full">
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
            </Field>
            {/* El botón de icono mide lo que los selectores: 44 px táctil, 36 px
                escritorio. */}
            <Button
              variant="outline"
              size="icon"
              className="flex-none"
              aria-label="Invertir el par"
              onClick={() => {
                setFromCurrencyId(toCurrencyId);
                setToCurrencyId(fromCurrencyId);
              }}
            >
              <ArrowLeftRight />
            </Button>
            <Field label="A">
              <Select value={toCurrencyId} onValueChange={setToCurrencyId}>
                <SelectTrigger variant="form" className="w-full">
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
            </Field>
          </div>
        )}

        <Field
          label="Tasa"
          hint={
            from && to
              ? samePair
                ? "Elige dos monedas distintas"
                : `Cuántos ${to.code} vale 1 ${from.code} (hasta 4 decimales). El par inverso ${to.code} → ${from.code} se calcula solo.`
              : undefined
          }
        >
          <Input
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            inputMode="decimal"
            placeholder="435.5"
            autoComplete="off"
            className="money"
            required
          />
        </Field>

        <FormError>{error}</FormError>
      </FormDrawerBody>

      <FormDrawerFooter>
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={
            saving ||
            !rate.trim() ||
            !fromCurrencyId ||
            !toCurrencyId ||
            samePair
          }
        >
          {saving ? "Guardando…" : "Guardar"}
        </Button>
      </FormDrawerFooter>
    </form>
  );
}
