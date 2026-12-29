"use client";

import { useState } from "react";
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
import { ContactPicker } from "@/components/contact-picker";
import {
  InvoiceItemsField,
  type InvoiceItemRow,
} from "@/components/invoice-items-field";
import {
  FORM_DRAWER_FORM,
  FormDrawerBody,
  FormDrawerFooter,
  useFormDrawer,
} from "@/components/form-drawer";
import { Field, FormError } from "@/components/form-field";
import { createInvoice, updateInvoice } from "@/app/actions/invoice-actions";
import { resolveContactInput } from "@/lib/contacts-core";
import { dateInputToDate, toLocalDateISO } from "@/lib/dates";
import { DEBT_DIRECTION_LABELS, type DebtDirection } from "@/lib/domain";
import type { InvoiceFormOptions } from "@/lib/form-option-types";
import {
  invoiceKind,
  readItemDrafts,
  type InvoiceItemDraft,
} from "@/lib/invoices-core";
import { panelHref } from "@/lib/panel-core";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { PAY_INVOICE_PANEL } from "@/app/(app)/facturas/panels";

// Radix Select no admite value "": valor especial para «sin elegir».
const NONE = "__none__";

// Primero «Por pagar»: es el uso más común de una factura.
const DIRECTIONS: DebtDirection[] = ["PAYABLE", "RECEIVABLE"];

/** Factura que se edita, con los montos y fechas ya en texto de campo. */
export interface EditableInvoice {
  id: string;
  direction: DebtDirection;
  description: string;
  number: string;
  contact: { id: string; name: string } | null;
  categoryId: string | null;
  currencyId: string;
  total: string;
  /** Desglose; vacío si es de un solo monto. */
  items: InvoiceItemDraft[];
  issuedAt: string;
  dueAt: string;
  accountId: string | null;
  note: string;
  /** Con pagos no cambian la moneda ni la dirección. */
  hasPayments: boolean;
}

type AmountMode = "items" | "total";

/**
 * Alta y edición de una factura (vive en un drawer). Lo habitual es que reúna
 * varios gastos, y por eso es el modo con que se abre; «Un solo monto» queda
 * para la que no se desglosa. Guardarla no mueve dinero: eso lo hace cada pago
 * (`InvoicePaymentForm`); «Crear y pagar» abre ese formulario a continuación.
 */
export function InvoiceForm({
  contacts,
  currencies,
  accounts,
  categories,
  invoice,
}: InvoiceFormOptions & { invoice?: EditableInvoice }) {
  const { showToast } = useUI();
  const { setBusy, close, closeAndGo } = useFormDrawer();
  const [direction, setDirection] = useState<DebtDirection>(
    invoice?.direction ?? "PAYABLE"
  );
  const [description, setDescription] = useState(invoice?.description ?? "");
  const [total, setTotal] = useState(invoice?.total ?? "");
  const [mode, setMode] = useState<AmountMode>(
    invoice && invoice.items.length === 0 ? "total" : "items"
  );
  const [rows, setRows] = useState<InvoiceItemRow[]>(() =>
    (invoice?.items.length ? invoice.items : [{ description: "", amount: "" }])
      .map((item, id) => ({ ...item, id }))
  );
  const [currencyId, setCurrencyId] = useState(
    invoice?.currencyId ?? currencies[0]?.id ?? ""
  );
  const [dueAt, setDueAt] = useState(invoice?.dueAt ?? "");
  const [issuedAt, setIssuedAt] = useState(
    () => invoice?.issuedAt ?? toLocalDateISO()
  );
  const [contactText, setContactText] = useState(invoice?.contact?.name ?? "");
  const [number, setNumber] = useState(invoice?.number ?? "");
  const [categoryId, setCategoryId] = useState(invoice?.categoryId ?? NONE);
  const [accountId, setAccountId] = useState(invoice?.accountId ?? NONE);
  const [note, setNote] = useState(invoice?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const locked = invoice?.hasPayments ?? false;
  const receivable = direction === "RECEIVABLE";
  const currency = currencies.find((option) => option.id === currencyId);
  const breakdown = readItemDrafts(rows, currency);
  const amountReady =
    mode === "items" ? breakdown.complete : total.trim() !== "";
  // La cuenta puede estar en otra moneda que la factura: se dice cuál.
  const codeById = new Map(currencies.map((c) => [c.id, c.code]));
  const kindCategories = categories.filter(
    (category) => category.kind === invoiceKind(direction)
  );

  const changeDirection = (next: DebtDirection) => {
    setDirection(next);
    // Las categorías son de gasto o de ingreso: la elegida deja de valer.
    setCategoryId(NONE);
  };

  // Sin tocar el nombre se conserva SU contacto: puede haber otro que se
  // llame igual (duplicados antiguos).
  const contact =
    invoice?.contact && contactText === invoice.contact.name
      ? ({ kind: "existing", ...invoice.contact } as const)
      : resolveContactInput(contactText, contacts);

  const submit = async (payNext: boolean) => {
    setSaving(true);
    setBusy(true);
    setError(null);
    const fields = {
      direction,
      description,
      number: number.trim() || undefined,
      contactId: contact.kind === "existing" ? contact.id : undefined,
      contactName: contact.kind === "new" ? contact.name : undefined,
      categoryId: categoryId === NONE ? undefined : categoryId,
      currencyId,
      // Con desglose el total lo suma el servidor; sin él, [] lo quita.
      total: mode === "total" ? total : undefined,
      items: mode === "items" ? breakdown.items : [],
      issuedAt: dateInputToDate(issuedAt),
      dueAt: dateInputToDate(dueAt),
      accountId: accountId === NONE ? undefined : accountId,
      note: note.trim() || undefined,
    };
    const result = await runAction(() =>
      invoice
        ? updateInvoice({ id: invoice.id, ...fields })
        : createInvoice(fields)
    );
    if (result.success) {
      // `saving` sigue en true mientras cierra o navega (anti doble envío).
      if (invoice) {
        showToast("Factura actualizada");
        close();
      } else {
        showToast("Factura creada");
        const href = `/facturas/${result.data.id}`;
        closeAndGo(payNext ? panelHref(href, PAY_INVOICE_PANEL) : href);
      }
    } else {
      setSaving(false);
      setBusy(false);
      setError(result.error);
    }
  };

  const ready = !saving && !!description.trim() && amountReady && !!currencyId;

  return (
    <form
      className={FORM_DRAWER_FORM}
      onSubmit={(e) => {
        e.preventDefault();
        const { submitter } = e.nativeEvent as SubmitEvent;
        void submit(submitter?.getAttribute("value") === "pay");
      }}
    >
      <FormDrawerBody>
        <Segmented
          layout="fill"
          ariaLabel="Tipo de factura"
          options={DIRECTIONS.map((value) => ({
            value,
            label: DEBT_DIRECTION_LABELS[value],
            disabled: locked && value !== direction,
          }))}
          value={direction}
          onValueChange={changeDirection}
        />

        <Field label="Concepto">
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Cumpleaños, electricidad, un servicio…"
            maxLength={120}
            required
          />
        </Field>

        <Segmented
          layout="fill"
          ariaLabel="Cómo se anota el monto"
          options={[
            {
              value: "items",
              label: receivable ? "Varios conceptos" : "Varios gastos",
            },
            { value: "total", label: "Un solo monto" },
          ]}
          value={mode}
          onValueChange={setMode}
        />

        <div
          className={
            mode === "total"
              ? "grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3"
              : undefined
          }
        >
          {mode === "total" && (
            <Field label="Monto total">
              <Input
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                inputMode="decimal"
                placeholder="0"
                required
              />
            </Field>
          )}
          <Field label="Moneda">
            <Select
              value={currencyId}
              onValueChange={setCurrencyId}
              disabled={locked}
            >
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
          </Field>
        </div>
        {locked && (
          <p className="-mt-2 text-xs text-muted">
            Ya tiene pagos registrados: la moneda y el tipo no se cambian.
          </p>
        )}

        {mode === "items" && (
          <InvoiceItemsField
            rows={rows}
            onChange={setRows}
            currency={currency}
            receivable={receivable}
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
          <Field label="Vence el (opcional)">
            <Input
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
          </Field>
          <Field label="Fecha de la factura">
            <Input
              type="date"
              value={issuedAt}
              onChange={(e) => setIssuedAt(e.target.value)}
              required
            />
          </Field>
        </div>

        <ContactPicker
          contacts={contacts}
          value={contactText}
          onChange={setContactText}
          optional
        />

        <Field label="Número (opcional)">
          <Input
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="El que trae la factura"
            maxLength={40}
          />
        </Field>

        <Field
          label="Categoría (opcional)"
          hint="Clasifica los movimientos de sus pagos."
        >
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger variant="form" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Sin categoría</SelectItem>
              {kindCategories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {accounts.length > 0 && (
          <Field
            label="Cuenta habitual (opcional)"
            hint="Se preseleccionará al registrar el pago."
          >
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger variant="form" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sin cuenta</SelectItem>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {[account.name, codeById.get(account.currencyId)]
                      .filter(Boolean)
                      .join(" · ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        <Field label="Nota (opcional)">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Detalle"
          />
        </Field>

        <FormError>{error}</FormError>
      </FormDrawerBody>

      <FormDrawerFooter>
        {/* Primero el de guardar: es el que activa Enter. */}
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={!ready}
        >
          {saving
            ? "Guardando…"
            : invoice
              ? "Guardar cambios"
              : "Crear factura"}
        </Button>
        {!invoice && accounts.length > 0 && (
          <Button
            type="submit"
            name="next"
            value="pay"
            variant="outline"
            size="lg"
            className="flex-1"
            disabled={!ready}
          >
            {receivable ? "Crear y cobrar" : "Crear y pagar"}
          </Button>
        )}
      </FormDrawerFooter>
    </form>
  );
}
