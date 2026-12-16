"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";
import { IconPicker } from "@/components/icon-picker";
import { IconTile } from "@/components/icon-tile";
import { setAccountIcon } from "@/app/actions/account-actions";
import { getAccountIcon } from "@/lib/account-icons";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

// Fila «Icono» de los ajustes de la cuenta: la fila entera es el botón que
// despliega el selector. No trae marco propio: va dentro de la tarjeta de
// ajustes del detalle.
export function AccountIconEditor({
  accountId,
  icon,
  type,
}: {
  accountId: string;
  icon: string | null;
  type: string;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const pick = async (name: string | null) => {
    setSaving(true);
    // runAction: sin red la fila se reactiva y se ve el error.
    const result = await runAction(() =>
      setAccountIcon({ accountId, icon: name })
    );
    setSaving(false);
    if (result.success) {
      showToast(name ? "Icono actualizado" : "Icono automático");
      setOpen(false);
      router.refresh();
    } else {
      showToast(result.error);
    }
  };

  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={saving}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none disabled:opacity-50"
      >
        <span className="text-sm font-medium text-ink-soft">Icono</span>
        <span className="flex items-center gap-2">
          <IconTile icon={getAccountIcon(icon, type)} />
          {open ? (
            <ChevronUp className="size-4 text-muted" />
          ) : (
            <ChevronDown className="size-4 text-muted" />
          )}
        </span>
      </button>
      {open && (
        // Mientras guarda, la cuadrícula no admite otro toque: el icono
        // elegido aún no ha llegado del servidor.
        <fieldset disabled={saving} className="min-w-0 pt-1 pb-2">
          <legend className="sr-only">Elige un icono</legend>
          <IconPicker value={icon} onChange={(name) => void pick(name)} />
          {icon && (
            <p className="mt-2 text-xs text-muted">
              Toca el icono marcado para volver al automático del tipo de
              cuenta.
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
