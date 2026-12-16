"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { deactivatePlan } from "@/app/actions/plan-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { useRefresh } from "@/lib/use-refresh";

export function PlanButtons({ planId }: { planId: string }) {
  const { showToast } = useUI();
  const { refreshing, refresh } = useRefresh();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  // La action en vuelo y, tras el éxito, el refresco de la página.
  const busy = saving || refreshing;

  const deactivate = async () => {
    if (busy) return;
    setSaving(true);
    const result = await runAction(() => deactivatePlan(planId));
    if (result.success) {
      showToast("Mensualidad finalizada");
      // Al refrescar, la mensualidad ya está finalizada y el detalle deja de
      // pintar estos botones; hasta entonces siguen deshabilitados por
      // `refreshing` (ver useRefresh). Si el refresco no trajera el cambio se
      // sueltan: repetir «Finalizar» no hace daño (la action es idempotente).
      refresh();
    } else {
      setConfirming(false);
      showToast(result.error);
    }
    setSaving(false);
  };

  if (!confirming) {
    return (
      <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
        Finalizar mensualidad
      </Button>
    );
  }

  // Misma forma que la confirmación de DeleteEntityButton (comparten fila):
  // pregunta a todo el ancho y botones debajo.
  return (
    <div className="flex w-full flex-col gap-2">
      <p className="text-xs text-ink-soft">
        ¿Finalizar la mensualidad? Su cuota pendiente se omite y no se generan
        más. No se puede deshacer.
      </p>
      <div className="flex justify-end gap-2">
        <Button
          variant="danger"
          size="sm"
          disabled={busy}
          onClick={() => void deactivate()}
        >
          Finalizar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
