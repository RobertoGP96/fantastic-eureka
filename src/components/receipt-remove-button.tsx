"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { ConfirmDrawer } from "@/components/confirm-drawer";
import { Button } from "@/components/ui/button";
import {
  removeReceiptPayment,
  unlinkReceipt,
} from "@/app/actions/receipt-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { useRefresh } from "@/lib/use-refresh";

const COPY = {
  link: {
    title: "¿Quitar el vínculo?",
    description: "El comprobante se conserva; solo deja de respaldarlo.",
    confirm: "Quitar vínculo",
    done: "Vínculo quitado",
    run: unlinkReceipt,
  },
  payment: {
    title: "¿Quitar este pago?",
    description:
      "La factura vuelve a mostrar ese pendiente. El comprobante se conserva y tus saldos no cambian.",
    confirm: "Quitar pago",
    done: "Pago quitado",
    run: removeReceiptPayment,
  },
} as const;

/**
 * Quita un vínculo de un comprobante, o un pago registrado solo con él.
 * Control EN SITIO: bloqueado hasta que la página refrescada está pintada.
 */
export function ReceiptRemoveButton({
  kind,
  targetId,
  label,
}: {
  kind: keyof typeof COPY;
  targetId: string;
  /** Nombre accesible: dice QUÉ quita. */
  label: string;
}) {
  const { showToast } = useUI();
  const { refreshing, refresh } = useRefresh();
  const [confirming, setConfirming] = useState(false);
  const copy = COPY[kind];

  const remove = async () => {
    const result = await runAction<unknown>(() => copy.run(targetId));
    if (!result.success) return result.error;
    showToast(copy.done);
    setConfirming(false);
    refresh();
    return null;
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        disabled={refreshing}
        onClick={() => setConfirming(true)}
      >
        <X />
      </Button>
      <ConfirmDrawer
        open={confirming}
        onClose={() => setConfirming(false)}
        title={copy.title}
        description={copy.description}
        confirmLabel={copy.confirm}
        busyLabel="Quitando…"
        onConfirm={remove}
      />
    </>
  );
}
