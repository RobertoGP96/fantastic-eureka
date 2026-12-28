"use client";

import { useState } from "react";
import { Ban, Pencil, RotateCcw } from "lucide-react";
import { ConfirmDrawer } from "@/components/confirm-drawer";
import { FormError } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { setInvoiceCancelled } from "@/app/actions/invoice-actions";
import { openPanel } from "@/hooks/use-panel";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { useRefresh } from "@/lib/use-refresh";
import { EDIT_INVOICE_PANEL } from "../panels";

/**
 * Editar, anular y reactivar. Anular se confirma; reactivar no, porque se
 * deshace igual de fácil. Es un control EN SITIO: sigue bloqueado hasta que
 * la página refrescada está pintada (useRefresh).
 */
export function InvoiceStatusActions({
  invoiceId,
  status,
  hasPayments,
}: {
  invoiceId: string;
  status: string;
  hasPayments: boolean;
}) {
  const { showToast } = useUI();
  const { refreshing, refresh } = useRefresh();
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || refreshing;

  const cancel = async () => {
    const result = await runAction(() =>
      setInvoiceCancelled({ invoiceId, cancelled: true })
    );
    if (!result.success) return result.error;
    showToast("Factura anulada");
    setConfirming(false);
    refresh();
    return null;
  };

  const reopen = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      setInvoiceCancelled({ invoiceId, cancelled: false })
    );
    if (result.success) {
      showToast("Factura reactivada");
      refresh();
    } else {
      setError(result.error);
    }
    setSaving(false);
  };

  if (status === "CANCELLED") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted">
          Está anulada: no cuenta como pendiente ni se puede pagar.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={busy}
          onClick={() => void reopen()}
        >
          <RotateCcw className="size-3.5" />
          Reactivar
        </Button>
        <FormError>{error}</FormError>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => openPanel(EDIT_INVOICE_PANEL)}
      >
        <Pencil className="size-3.5" />
        Editar
      </Button>
      {status === "OPEN" && (
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          <Ban className="size-3.5" />
          Anular
        </Button>
      )}
      <ConfirmDrawer
        open={confirming}
        onClose={() => setConfirming(false)}
        title="¿Anular la factura?"
        description={
          hasPayments
            ? "Deja de contar como pendiente. Lo que ya se registró se conserva y podrás reactivarla."
            : "Deja de contar como pendiente. Podrás reactivarla cuando quieras."
        }
        confirmLabel="Anular factura"
        busyLabel="Anulando…"
        onConfirm={cancel}
      />
    </div>
  );
}
