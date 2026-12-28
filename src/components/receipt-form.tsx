"use client";

import { useState } from "react";
import {
  FORM_DRAWER_FORM,
  FormDrawerBody,
  FormDrawerFooter,
  useFormDrawer,
} from "@/components/form-drawer";
import { Field, FormError } from "@/components/form-field";
import {
  ReceiptFields,
  receiptFormData,
  useReceiptDraft,
} from "@/components/receipt-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createReceipt,
  linkReceipt,
  updateReceipt,
} from "@/app/actions/receipt-actions";
import { dateInputToDate, toLocalDateISO } from "@/lib/dates";
import type { ReceiptOption } from "@/lib/receipts-core";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

export interface EditableReceipt {
  id: string;
  reference: string;
  note: string;
  /** AAAA-MM-DD. */
  issuedAt: string;
  hasFile: boolean;
}

/**
 * Guarda un comprobante. Con `target` lo vincula a esa factura o movimiento
 * (nuevo o ya guardado); sin él queda sin vincular y abre su detalle. Con
 * `receipt` edita sus datos (el archivo no se sustituye).
 */
export function ReceiptForm({
  filesEnabled,
  saved,
  target,
  receipt,
}: {
  filesEnabled: boolean;
  saved?: ReceiptOption[];
  target?: { kind: "invoice" | "transaction"; id: string };
  receipt?: EditableReceipt;
}) {
  const { showToast } = useUI();
  const { setBusy, close, closeAndGo } = useFormDrawer();
  const { draft, setDraft, ready } = useReceiptDraft();
  const [reference, setReference] = useState(receipt?.reference ?? "");
  const [date, setDate] = useState(() => receipt?.issuedAt ?? toLocalDateISO());
  const [note, setNote] = useState(receipt?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const linking = !receipt && draft.mode === "saved";

  const save = () => {
    const fields = {
      note: note.trim() || undefined,
      issuedAt: dateInputToDate(date),
    };
    if (receipt) {
      return updateReceipt({ id: receipt.id, reference, ...fields });
    }
    if (linking) return linkReceipt({ receiptId: draft.savedId, target });
    return createReceipt(
      receiptFormData(
        { reference: draft.reference, target, ...fields },
        draft.file
      )
    );
  };

  const submit = async () => {
    setSaving(true);
    setBusy(true);
    setError(null);
    const result = await runAction(save);
    if (!result.success) {
      setSaving(false);
      setBusy(false);
      setError(result.error);
      return;
    }
    // `saving` sigue en true mientras se cierra: no se guarda dos veces.
    showToast(
      receipt
        ? "Comprobante actualizado"
        : target
          ? "Comprobante adjuntado"
          : "Comprobante guardado"
    );
    if (receipt || target) close();
    else closeAndGo(`/comprobantes/${result.data.id}`);
  };

  const canSave = receipt
    ? receipt.hasFile || reference.trim() !== ""
    : ready;

  return (
    <form
      className={FORM_DRAWER_FORM}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <FormDrawerBody>
        {receipt ? (
          <Field label="Número de referencia">
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={80}
              autoComplete="off"
            />
          </Field>
        ) : (
          <ReceiptFields
            draft={draft}
            onChange={setDraft}
            filesEnabled={filesEnabled}
            saved={saved}
          />
        )}
        {!linking && (
          <>
            <Field label="Fecha del comprobante">
              <Input
                type="date"
                value={date}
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
          </>
        )}
        <FormError>{error}</FormError>
      </FormDrawerBody>
      <FormDrawerFooter>
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={saving || !canSave}
        >
          {saving
            ? "Guardando…"
            : receipt
              ? "Guardar cambios"
              : target
                ? "Adjuntar comprobante"
                : "Guardar comprobante"}
        </Button>
      </FormDrawerFooter>
    </form>
  );
}
