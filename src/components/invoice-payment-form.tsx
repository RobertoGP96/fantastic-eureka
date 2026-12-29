"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { DenominationBreakdownField } from "@/components/denomination-breakdown-field";
import {
  FORM_DRAWER_FORM,
  FormDrawerBody,
  FormDrawerFooter,
  useFormDrawer,
} from "@/components/form-drawer";
import { Field, FormError } from "@/components/form-field";
import { NoAccountsYet } from "@/components/register-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { payInvoice } from "@/app/actions/invoice-actions";
import { countedTotalMinor } from "@/lib/counting";
import { toLocalDateISO } from "@/lib/dates";
import type {
  RegisterCurrencyOption,
  RegisterOptions,
} from "@/lib/form-option-types";
import { fmtMinor } from "@/lib/format";
import { minorToAmountInput } from "@/lib/money";
import {
  amountOrNull,
  convertOpAmount,
  flipRate,
  linesPayload,
  suggestOpRate,
  type RateDirection,
} from "@/lib/op-rate";
import { buildPairMap } from "@/lib/rate-resolve";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

/**
 * Pago (o cobro) de una factura con el saldo de una cuenta, entero o en
 * parte. El monto va en la moneda de la FACTURA; si la cuenta usa otra, se
 * pide la tasa como en el alta de movimientos. Si el saldo no alcanza solo se
 * avisa: la app tampoco bloquea un gasto por eso.
 */
export function InvoicePaymentForm({
  invoiceId,
  direction,
  currency,
  remainingMinor,
  defaultAccountId,
  accounts,
  balances,
  pairRates,
  baseCurrencyId,
  cashBoxStock,
}: Pick<
  RegisterOptions,
  "accounts" | "pairRates" | "baseCurrencyId" | "cashBoxStock"
> & {
  invoiceId: string;
  direction: string;
  currency: RegisterCurrencyOption;
  remainingMinor: number;
  defaultAccountId: string | null;
  /** Saldo de cada cuenta en su moneda. */
  balances: Record<string, number>;
}) {
  const { showToast } = useUI();
  const { setBusy, close } = useFormDrawer();
  const receivable = direction === "RECEIVABLE";
  // La habitual; si no, una en la misma moneda (sin conversión).
  const [accountId, setAccountId] = useState(
    () =>
      (
        accounts.find((option) => option.id === defaultAccountId) ??
        accounts.find((option) => option.currency.id === currency.id) ??
        accounts[0]
      )?.id ?? ""
  );
  const [amount, setAmount] = useState(() =>
    minorToAmountInput(remainingMinor, currency)
  );
  const [rate, setRate] = useState("");
  const [rateDirection, setRateDirection] =
    useState<RateDirection>("AMOUNT_TO_ACCOUNT");
  const [ratedCurrencyId, setRatedCurrencyId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [date, setDate] = useState(() => toLocalDateISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const pairMap = useMemo(() => buildPairMap(pairRates), [pairRates]);
  const account = accounts.find((option) => option.id === accountId);
  const cross = !!account && account.currency.id !== currency.id;

  // Prellena la tasa al cambiar la moneda de la cuenta; editable después.
  const crossCurrencyId = cross ? account.currency.id : "";
  if (crossCurrencyId !== ratedCurrencyId) {
    setRatedCurrencyId(crossCurrencyId);
    if (crossCurrencyId) {
      const suggested = suggestOpRate(
        pairMap,
        currency.id,
        crossCurrencyId,
        baseCurrencyId
      );
      if (suggested) setRateDirection(suggested.direction);
      setRate(suggested?.rate ?? "");
    }
  }

  if (!account) {
    return (
      <FormDrawerBody>
        <NoAccountsYet />
      </FormDrawerBody>
    );
  }

  const amountMinor = amountOrNull(amount, currency);
  const tooMuch = amountMinor !== null && amountMinor > remainingMinor;
  // Lo que entra o sale de la cuenta, en SU moneda.
  const accountMinor = cross
    ? convertOpAmount(amount, currency, account.currency, rate, rateDirection)
    : amountMinor;
  const balanceMinor = balances[account.id] ?? 0;
  const shortfall =
    !receivable && accountMinor !== null && accountMinor > balanceMinor;

  const denominations = cashBoxStock[account.id] ?? [];
  const breakdownOk =
    denominations.length === 0 ||
    (accountMinor !== null &&
      countedTotalMinor(denominations, quantities) === accountMinor);

  const changeQuantities = (next: Record<string, number>) => {
    setQuantities(next);
    // En la misma moneda, contar rellena el monto (como al registrar).
    if (cross) return;
    const counted = countedTotalMinor(denominations, next);
    setAmount(counted > 0 ? minorToAmountInput(counted, currency) : "");
  };

  const submit = async () => {
    setSaving(true);
    setBusy(true);
    setError(null);
    // Fecha elegida + hora actual: conserva el orden dentro del día.
    const now = new Date();
    const [year, month, day] = date.split("-").map(Number);
    const occurredAt = new Date(now);
    occurredAt.setFullYear(year, month - 1, day);

    const result = await runAction(() =>
      payInvoice({
        invoiceId,
        accountId: account.id,
        amount,
        rate: cross ? rate : undefined,
        rateDirection: cross ? rateDirection : undefined,
        note: note.trim() || undefined,
        occurredAt,
        denominationLines:
          denominations.length > 0 ? linesPayload(quantities) : undefined,
      })
    );
    if (result.success) {
      // `saving` sigue en true mientras se cierra: un segundo toque no repite
      // el pago.
      showToast(
        result.data.settled
          ? receivable
            ? "Factura cobrada"
            : "Factura pagada"
          : receivable
            ? "Cobro registrado"
            : "Pago registrado"
      );
      close();
    } else {
      setSaving(false);
      setBusy(false);
      setError(result.error);
    }
  };

  const breakdown = denominations.length > 0 && (
    <DenominationBreakdownField
      title={
        receivable
          ? `Entra en «${account.name}» (denominaciones)`
          : `Sale de «${account.name}» (denominaciones)`
      }
      denominations={denominations}
      currency={account.currency}
      targetMinor={accountMinor}
      quantities={quantities}
      onQtyChange={changeQuantities}
      outflow={!receivable}
      drivesAmount={!cross}
    />
  );

  return (
    <form
      className={FORM_DRAWER_FORM}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <FormDrawerBody>
        <p className="text-sm text-muted">
          Pendiente:{" "}
          <span className="money font-semibold text-heading">
            {fmtMinor(remainingMinor, currency)}
          </span>
        </p>

        <Field label="Cuenta">
          <Select
            value={accountId}
            onValueChange={(id) => {
              setAccountId(id);
              setQuantities({});
            }}
          >
            <SelectTrigger variant="form" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.name} · {option.currency.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {!cross && breakdown}

        <Field
          label={`Monto (${currency.code})`}
          hint={
            tooMuch
              ? "Es más de lo que queda pendiente."
              : "Puedes registrar solo una parte."
          }
        >
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            required
          />
        </Field>

        {cross && (
          <div className="flex flex-col gap-1.5">
            {/* La etiqueta envuelve solo al campo: con el botón dentro, un
                toque en el rótulo no sabría a cuál va. */}
            <div className="flex items-end gap-2">
              <Field
                className="flex-1"
                label={
                  rateDirection === "AMOUNT_TO_ACCOUNT"
                    ? `Tasa (1 ${currency.code} = ? ${account.currency.code})`
                    : `Tasa (1 ${account.currency.code} = ? ${currency.code})`
                }
              >
                <Input
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  inputMode="decimal"
                  placeholder="0"
                  required
                />
              </Field>
              <Button
                variant="outline"
                size="icon"
                aria-label="Invertir la dirección de la tasa"
                className="flex-none"
                onClick={() => {
                  setRateDirection((current) =>
                    current === "AMOUNT_TO_ACCOUNT"
                      ? "ACCOUNT_TO_AMOUNT"
                      : "AMOUNT_TO_ACCOUNT"
                  );
                  setRate(flipRate(rate));
                }}
              >
                <ArrowRightLeft />
              </Button>
            </div>
            <span className="text-xs text-muted">
              {accountMinor !== null
                ? `${receivable ? "Entrarán" : "Saldrán"} ${fmtMinor(accountMinor, account.currency)} ${receivable ? "en" : "de"} «${account.name}».`
                : `La cuenta es en ${account.currency.code}: el monto se convertirá con esta tasa.`}
            </span>
          </div>
        )}

        {cross && breakdown}

        {shortfall && (
          <p
            role="status"
            className="rounded-xl bg-warn-bg px-3.5 py-2.5 text-sm text-warn"
          >
            «{account.name}» tiene{" "}
            <span className="whitespace-nowrap">
              {fmtMinor(balanceMinor, account.currency)}
            </span>
            : su saldo quedará en{" "}
            <span className="whitespace-nowrap">
              {fmtMinor(balanceMinor - accountMinor, account.currency)}
            </span>
            .
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
          <Field label="Fecha">
            <Input
              type="date"
              value={date}
              max={toLocalDateISO()}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Nota (opcional)">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              placeholder="Detalle"
            />
          </Field>
        </div>

        <FormError>{error}</FormError>
      </FormDrawerBody>

      <FormDrawerFooter>
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={
            saving ||
            amountMinor === null ||
            tooMuch ||
            accountMinor === null ||
            !breakdownOk
          }
        >
          {saving
            ? "Registrando…"
            : receivable
              ? "Registrar cobro"
              : "Registrar pago"}
        </Button>
      </FormDrawerFooter>
    </form>
  );
}
