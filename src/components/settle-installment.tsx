"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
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
import {
  settleInstallment,
  skipInstallment,
} from "@/app/actions/plan-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

interface AccountOption {
  id: string;
  name: string;
}

type FocusTarget = "account" | "skip" | "cancel";

/**
 * Saldar (u omitir) una cuota en dos líneas compactas: la cuenta arriba y,
 * debajo, monto + acciones. Se incrusta en filas de lista y en tarjetas
 * estrechas, así que no trae marco propio ni depende del ancho de la página:
 * quien lo monta decide dónde va y cuánto mide.
 *
 * Quien lo monta le pone `key` por cuota (y cuenta vinculada): tras saldar u
 * omitir, los botones siguen deshabilitados hasta que la página se refresca y
 * llega la cuota siguiente con otra key (o el formulario desaparece). Si se
 * rehabilitaran antes, un segundo toque respondía «La cuota no está
 * pendiente».
 */
export function SettleInstallment({
  installmentId,
  accounts,
  defaultAmount,
  currencyCode,
  kind,
  defaultAccountId,
  label,
}: {
  installmentId: string;
  accounts: AccountOption[];
  defaultAmount: string;
  currencyCode: string;
  kind: string;
  defaultAccountId?: string | null;
  /**
   * De qué es la cuota (descripción de la mensualidad). Da nombre accesible
   * al grupo cuando hay varios formularios iguales en una lista.
   */
  label?: string;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  // Cuenta vinculada al plan/deuda (si sigue disponible): cuando existe, el
  // selector se guarda tras un «Cambiar» — el caso normal es cobrar/pagar
  // desde ella y no hace falta volver a elegirla en cada cuota.
  const linked = accounts.find((account) => account.id === defaultAccountId);
  const [accountId, setAccountId] = useState(
    linked?.id ?? accounts[0]?.id ?? ""
  );
  const [picking, setPicking] = useState(!linked);
  const [amount, setAmount] = useState(defaultAmount);
  const [confirmingSkip, setConfirmingSkip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // «Cambiar», «Omitir» y «Cancelar» desaparecen al pulsarlos (cambian la
  // vista): sin esto el foco del teclado se perdía en <body>. Aquí se apunta
  // qué control debe recogerlo cuando se monte.
  const focusNext = useRef<FocusTarget | null>(null);
  const takeFocus = (target: FocusTarget) => (node: HTMLElement | null) => {
    if (node && focusNext.current === target) {
      focusNext.current = null;
      node.focus();
    }
  };

  const collect = kind === "COLLECT";
  const canSettle = !saving && accountId !== "" && amount.trim() !== "";

  const settle = async () => {
    if (!canSettle) return;
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      settleInstallment({
        installmentId,
        accountId,
        amount: amount.trim() || undefined,
      })
    );
    if (result.success) {
      // `saving` sigue en true: el refresco trae la cuota siguiente (otra
      // key) o retira el formulario.
      showToast(collect ? "Cobro registrado" : "Pago registrado");
      router.refresh();
    } else {
      setSaving(false);
      setError(result.error);
    }
  };

  const skip = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() => skipInstallment(installmentId));
    if (result.success) {
      showToast("Cuota omitida");
      router.refresh();
    } else {
      // De vuelta al formulario, con el motivo a la vista.
      setSaving(false);
      setConfirmingSkip(false);
      setError(result.error);
    }
  };

  if (accounts.length === 0) {
    return (
      <p className="text-xs text-muted">
        Crea una cuenta en {currencyCode} para registrar el{" "}
        {collect ? "cobro" : "pago"}.
      </p>
    );
  }

  const selectedName =
    accounts.find((account) => account.id === accountId)?.name ?? "";

  return (
    <div
      role="group"
      aria-label={label ? `Cuota de ${label}` : "Saldar cuota"}
      className="flex flex-col gap-2"
    >
      {confirmingSkip ? (
        // Omitir no tiene vuelta atrás (la cuota queda SKIPPED y se genera la
        // siguiente): antes se disparaba con un solo toque, pegado al botón
        // de cobrar/pagar. La pregunta SUSTITUYE al formulario — nunca hay un
        // segundo combobox ni un segundo botón «Cobrar»/«Pagar» — y
        // «Cancelar» queda donde estaba «Omitir»: un doble toque no confirma.
        <>
          <p className="text-xs text-ink-soft">
            ¿Omitir esta cuota? Queda sin {collect ? "cobrar" : "pagar"} y no
            se puede deshacer.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="danger"
              size="sm"
              disabled={saving}
              onClick={() => void skip()}
            >
              Omitir
            </Button>
            <Button
              ref={takeFocus("cancel")}
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                focusNext.current = "skip";
                setConfirmingSkip(false);
              }}
            >
              Cancelar
            </Button>
          </div>
        </>
      ) : (
        <>
          {picking ? (
            // Es el ÚNICO combobox del componente: los tests E2E lo localizan
            // por rol dentro de la sección «Cuotas pendientes». Va fuera del
            // <form> a propósito: dentro, Radix añade un <select> nativo.
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger
                ref={takeFocus("account")}
                variant="form"
                aria-label={
                  collect
                    ? "Cuenta en la que entra el cobro"
                    : "Cuenta de la que sale el pago"
                }
                className="w-full"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Wallet className="size-4 flex-none text-muted" />
                  <span className="truncate">
                    <SelectValue placeholder="Cuenta" />
                  </span>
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
          ) : (
            <div className="flex items-center gap-1 text-xs text-muted">
              <Wallet className="mr-0.5 size-3.5 flex-none" />
              <span className="min-w-0 truncate">
                {collect ? "Entra en" : "Sale de"}{" "}
                <span className="font-medium text-ink-soft">
                  {selectedName}
                </span>
              </span>
              {/* -my/py: zona táctil de 44 px sin separar las dos líneas. */}
              <button
                type="button"
                aria-label="Cambiar cuenta"
                disabled={saving}
                onClick={() => {
                  focusNext.current = "account";
                  setPicking(true);
                }}
                className="-my-3.5 flex-none rounded-md px-1.5 py-3.5 font-semibold text-brand-ink transition-colors hover:text-brand-mid focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              >
                Cambiar
              </button>
            </div>
          )}
          {/* <form>: Enter en el monto salda la cuota. */}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void settle();
            }}
          >
            {/* Sin tamaño de letra propio: hereda de Input los 16 px en táctil
                (por debajo de eso iOS amplía la página al enfocar). */}
            <Input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              aria-label={`Monto en ${currencyCode}`}
              className="money w-28 px-3 text-center"
            />
            {/* El texto es exactamente «Cobrar»/«Pagar»: los tests buscan el
                botón por ese nombre. */}
            <Button type="submit" className="flex-1" disabled={!canSettle}>
              {collect ? "Cobrar" : "Pagar"}
            </Button>
            <Button
              ref={takeFocus("skip")}
              variant="ghost"
              className="px-3"
              disabled={saving}
              onClick={() => {
                focusNext.current = "cancel";
                setConfirmingSkip(true);
              }}
            >
              Omitir
            </Button>
          </form>
        </>
      )}
      <FormError className="px-3 py-2 text-xs">{error}</FormError>
    </div>
  );
}
