"use client";

import { useState } from "react";
import {
  FORM_DRAWER_FORM,
  FormDrawerBody,
  FormDrawerFooter,
  useFormDrawer,
} from "@/components/form-drawer";
import { Field, FormError } from "@/components/form-field";
import { InvoicePaymentForm } from "@/components/invoice-payment-form";
import {
  ReceiptFields,
  receiptFormData,
  useReceiptDraft,
} from "@/components/receipt-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { payInvoiceWithReceipt } from "@/app/actions/receipt-actions";
import { dateInputToDate, toLocalDateISO } from "@/lib/dates";
import { fmtMinor } from "@/lib/format";
import { minorToAmountInput } from "@/lib/money";
import { amountOrNull } from "@/lib/op-rate";
import type { ReceiptOption } from "@/lib/receipts-core";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

type AccountPayment = React.ComponentProps<typeof InvoicePaymentForm>;

interface ReceiptOptions {
  filesEnabled: boolean;
  saved: ReceiptOption[];
}

/** Pagar o cobrar una factura: con una cuenta o solo con un comprobante. */
export function InvoicePaymentOptions({
  receipts,
  ...payment
}: AccountPayment & { receipts: ReceiptOptions }) {
  const { busy } = useFormDrawer();
  const [method, setMethod] = useState<"account" | "receipt">("account");
  return (
    <>
      <div className="px-5 pt-1 pb-4">
        <Segmented
          ariaLabel="Forma de registrarlo"
          layout="fill"
          options={[
            { value: "account", label: "Con una cuenta", disabled: busy },
            { value: "receipt", label: "Solo comprobante", disabled: busy },
          ]}
          value={method}
          onValueChange={setMethod}
        />
      </div>
      {method === "account" ? (
        <InvoicePaymentForm {...payment} />
      ) : (
        <ReceiptPaymentForm {...payment} {...receipts} />
      )}
    </>
  );
}

/**
 * Pago SIN movimiento: la factura baja (o se salda) y los saldos no cambian.
 * Es para lo que no salió de tus cuentas; la prueba es el comprobante.
 */
export function ReceiptPaymentForm({
  invoiceId,
  direction,
  currency,
  remainingMinor,
  filesEnabled,
  saved,
}: Pick<
  AccountPayment,
  "invoiceId" | "direction" | "currency" | "remainingMinor"
> &
  ReceiptOptions) {
  const { showToast } = useUI();
  const { setBusy, close } = useFormDrawer();
  const { draft, setDraft, ready } = useReceiptDraft();
  const receivable = direction === "RECEIVABLE";
  const [amount, setAmount] = useState(() =>
    minorToAmountInput(remainingMinor, currency)
  );
  const [date, setDate] = useState(() => toLocalDateISO());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const amountMinor = amountOrNull(amount, currency);
  const tooMuch = amountMinor !== null && amountMinor > remainingMinor;

  const submit = async () => {
    setSaving(true);
    setBusy(true);
    setError(null);
    const useSaved = draft.mode === "saved";
    const result = await runAction(() =>
      payInvoiceWithReceipt(
        receiptFormData(
          {
            invoiceId,
            amount,
            paidAt: dateInputToDate(date),
            ...(useSaved
              ? { receiptId: draft.savedId }
              : { receipt: { reference: draft.reference } }),
          },
          useSaved ? null : draft.file
        )
      )
    );
    if (result.success) {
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
          <span className="money font-semibold whitespace-nowrap text-heading">
            {fmtMinor(remainingMinor, currency)}
          </span>
          . Los saldos de tus cuentas no cambian.
        </p>
        <ReceiptFields
          draft={draft}
          onChange={setDraft}
          filesEnabled={filesEnabled}
          saved={saved}
        />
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
        <Field label="Fecha">
          <Input
            type="date"
            value={date}
            max={toLocalDateISO()}
            onChange={(e) => setDate(e.target.value)}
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
          disabled={saving || !ready || amountMinor === null || tooMuch}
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
