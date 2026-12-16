"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ContactField,
  NO_CONTACT,
  contactPayload,
  isContactReady,
  type ContactOption,
} from "@/components/contact-field";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createPlan } from "@/app/actions/plan-actions";
import { useUI } from "@/lib/ui-store";
import { toLocalDateISO } from "@/lib/dates";
import { runAction } from "@/lib/run-action";
import {
  FREQUENCIES,
  FREQUENCY_LABELS,
  PLAN_KINDS,
  PLAN_KIND_LABELS,
} from "@/lib/domain";

interface CurrencyOption {
  id: string;
  code: string;
}

interface AccountOption {
  id: string;
  name: string;
  currencyId: string;
}

const NO_ACCOUNT = "__none_account__";

// El paréntesis aclara desde qué lado se mira el plan.
const KIND_OPTIONS = PLAN_KINDS.map((planKind) => ({
  value: planKind,
  label: `${PLAN_KIND_LABELS[planKind]}${
    planKind === "COLLECT" ? " (me pagan)" : " (yo pago)"
  }`,
}));

const todayISO = () => toLocalDateISO();

export function PlanForm({
  contacts,
  currencies,
  accounts,
  defaultContactId = null,
}: {
  contacts: ContactOption[];
  currencies: CurrencyOption[];
  accounts: AccountOption[];
  /** Contacto preseleccionado (se llega desde su detalle con ?contacto=). */
  defaultContactId?: string | null;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [kind, setKind] = useState<string>("PAY");
  const [description, setDescription] = useState("");
  // El contacto es opcional (una suscripción no tiene persona detrás): sin
  // preselección abre en «Sin contacto».
  const [contactId, setContactId] = useState(defaultContactId ?? NO_CONTACT);
  const [contactName, setContactName] = useState("");
  const [currencyId, setCurrencyId] = useState(currencies[0]?.id ?? "");
  const [accountId, setAccountId] = useState(NO_ACCOUNT);
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<string>("MONTHLY");
  const [firstDueAt, setFirstDueAt] = useState(todayISO());
  const [endAt, setEndAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Solo cuentas de la moneda elegida: es donde se pagan/cobran las cuotas.
  const currencyAccounts = accounts.filter(
    (account) => account.currencyId === currencyId
  );
  // Una cuota única no se repite: la fecha de fin no pinta nada.
  const recurring = frequency !== "ONCE";

  const changeCurrency = (value: string) => {
    setCurrencyId(value);
    const selected = accounts.find((account) => account.id === accountId);
    if (selected && selected.currencyId !== value) setAccountId(NO_ACCOUNT);
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      createPlan({
        kind,
        description,
        ...contactPayload(contactId, contactName),
        currencyId,
        accountId: accountId === NO_ACCOUNT ? undefined : accountId,
        amount,
        frequency,
        firstDueAt: new Date(`${firstDueAt}T12:00:00`),
        // Si se eligió «Única» después de poner un fin, ese fin ya no vale.
        endAt:
          recurring && endAt ? new Date(`${endAt}T12:00:00`) : undefined,
      })
    );
    if (result.success) {
      // `saving` sigue en true mientras navega: evita un plan duplicado.
      showToast("Mensualidad creada");
      router.push(`/mensualidades/${result.data.id}`);
    } else {
      setSaving(false);
      setError(result.error);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Segmented
        layout="fill"
        ariaLabel="Tipo de mensualidad"
        options={KIND_OPTIONS}
        value={kind}
        onValueChange={setKind}
      />

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Descripción
        </span>
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Renta, mensualidad, suscripción…"
          maxLength={120}
          required
        />
      </label>

      <ContactField
        label="Contacto (opcional)"
        allowNone
        contacts={contacts}
        value={contactId}
        onValueChange={setContactId}
        newName={contactName}
        onNewNameChange={setContactName}
      />

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-soft">
            Cuota
          </span>
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            required
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-soft">
            Moneda
          </span>
          <Select value={currencyId} onValueChange={changeCurrency}>
            <SelectTrigger variant="form" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((currency) => (
                <SelectItem key={currency.id} value={currency.id}>
                  {currency.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      {currencyAccounts.length > 0 && (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-soft">
            Cuenta habitual (opcional)
          </span>
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger variant="form" className="w-full">
              <span className="min-w-0 truncate">
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_ACCOUNT}>Sin cuenta</SelectItem>
              {currencyAccounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted">
            Se usará por defecto al pagar o cobrar cada cuota.
          </span>
        </label>
      )}

      {/* Frecuencia y primer vencimiento comparten fila cuando la columna de
          contenido da para dos campos de fecha cómodos. Container query y no
          `sm:`: con la barra lateral abierta el viewport miente. */}
      <div className="grid grid-cols-1 gap-4 @md/main:grid-cols-2 @md/main:gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-soft">
            Frecuencia
          </span>
          <Select value={frequency} onValueChange={setFrequency}>
            <SelectTrigger variant="form" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FREQUENCIES.map((freq) => (
                <SelectItem key={freq} value={freq}>
                  {FREQUENCY_LABELS[freq]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-soft">
            Primer vencimiento
          </span>
          <Input
            type="date"
            value={firstDueAt}
            onChange={(e) => setFirstDueAt(e.target.value)}
            required
          />
        </label>
      </div>

      {recurring && (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-soft">
            Termina el (opcional)
          </span>
          <Input
            type="date"
            value={endAt}
            min={firstDueAt}
            onChange={(e) => setEndAt(e.target.value)}
          />
        </label>
      )}

      <FormError>{error}</FormError>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={
          saving ||
          !description.trim() ||
          !amount.trim() ||
          !currencyId ||
          !isContactReady(contactId, contactName)
        }
      >
        {saving ? "Creando…" : "Crear mensualidad"}
      </Button>
    </form>
  );
}
