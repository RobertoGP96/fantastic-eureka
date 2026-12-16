"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { deactivatePlan } from "@/app/actions/plan-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

export function PlanButtons({ planId }: { planId: string }) {
  const router = useRouter();
  const { showToast } = useUI();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const deactivate = async () => {
    setSaving(true);
    const result = await runAction(() => deactivatePlan(planId));
    if (result.success) {
      // `saving` sigue en true: al refrescar, la mensualidad ya está
      // finalizada y el detalle deja de pintar estos botones.
      showToast("Mensualidad finalizada");
      router.refresh();
    } else {
      setSaving(false);
      setConfirming(false);
      showToast(result.error);
    }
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
          disabled={saving}
          onClick={() => void deactivate()}
        >
          Finalizar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={saving}
          onClick={() => setConfirming(false)}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
