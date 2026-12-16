"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import { registerDebtPayment } from "@/app/actions/debt-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

interface AccountOption {
  id: string;
  name: string;
}

/**
 * Abono libre a una deuda. Sin marco propio: lo pone la tarjeta «Registrar
 * abono» del detalle, que además le cuelga debajo la cuenta habitual.
 *
 * El texto sigue a la dirección de la deuda: un abono a lo que me deben ENTRA
 * en la cuenta (cobro) y uno a lo que debo SALE de ella (pago). Antes decía
 * «Registrar abono» en los dos casos, sin aclarar hacia dónde iba el dinero.
 *
 * Quien lo monta le pone `key` por cuenta vinculada y número de abonos: tras
 * guardar, el botón sigue deshabilitado hasta que el refresco lo re-inicializa
 * (o la deuda queda saldada y la tarjeta desaparece).
 */
export function PaymentForm({
  debtId,
  direction,
  accounts,
  currencyCode,
  defaultAccountId,
}: {
  debtId: string;
  direction: string;
  accounts: AccountOption[];
  currencyCode: string;
  defaultAccountId?: string | null;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  // Arranca en la cuenta vinculada a la deuda (si sigue disponible).
  const [accountId, setAccountId] = useState(
    accounts.find((account) => account.id === defaultAccountId)?.id ??
      accounts[0]?.id ??
      ""
  );
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const receivable = direction === "RECEIVABLE";

  if (accounts.length === 0) {
    return (
      <p className="text-sm text-muted">
        Crea una cuenta en {currencyCode} para poder registrar{" "}
        {receivable ? "cobros" : "pagos"}.
      </p>
    );
  }

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      registerDebtPayment({
        debtId,
        accountId,
        amount,
        note: note.trim() || undefined,
      })
    );
    if (result.success) {
      // `saving` sigue en true mientras llega el refresco: un segundo toque
      // registraba el abono dos veces.
      showToast(
        result.data.settled
          ? "Deuda saldada"
          : receivable
            ? "Cobro registrado"
            : "Pago registrado"
      );
      router.refresh();
    } else {
      setSaving(false);
      setError(result.error);
    }
  };

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {/* Cuenta y monto comparten fila solo si caben (columna ancha); en la
          columna lateral y en el móvil se apilan a todo el ancho. */}
      <div className="flex flex-wrap gap-2.5">
        <Select value={accountId} onValueChange={setAccountId}>
          <SelectTrigger
            variant="form"
            aria-label={
              receivable
                ? "Cuenta en la que entra el cobro"
                : "Cuenta de la que sale el pago"
            }
            className="min-w-48 flex-1"
          >
            <span className="truncate">
              <SelectValue placeholder="Cuenta" />
            </span>
          </SelectTrigger>
          <SelectContent>
            {accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {account.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          aria-label={`Monto en ${currencyCode}`}
          placeholder={`Monto (${currencyCode})`}
          className="money min-w-32 flex-1"
          required
        />
      </div>
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={200}
        aria-label="Nota (opcional)"
        placeholder="Nota (opcional)"
      />
      <p className="text-xs text-muted">
        {receivable
          ? "Entra en la cuenta como ingreso y baja lo que te deben."
          : "Sale de la cuenta como gasto y baja lo que debes."}
      </p>
      <FormError>{error}</FormError>
      <Button type="submit" disabled={saving || !amount.trim() || !accountId}>
        {saving
          ? "Guardando…"
          : receivable
            ? "Registrar cobro"
            : "Registrar pago"}
      </Button>
    </form>
  );
}
