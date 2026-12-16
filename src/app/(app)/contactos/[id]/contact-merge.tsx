"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Merge } from "lucide-react";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { mergeContacts } from "@/app/actions/contact-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

/**
 * «Fusionar con otro contacto»: la salida para un nombre duplicado y para
 * quitar un contacto que tiene deudas (con ellas no se puede eliminar). Mismo
 * patrón que DeleteEntityButton: un botón discreto que se despliega en el
 * sitio con la explicación y la confirmación.
 */
export function ContactMerge({
  contactId,
  others,
}: {
  contactId: string;
  /** El resto de contactos del usuario: los posibles destinos. */
  others: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [open, setOpen] = useState(false);
  // "" = sin elegir: Radix lo trata como «sin valor» y pinta el placeholder.
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Abrir y cancelar desmontan el botón que tenía el foco: sin esto el foco
  // del teclado se perdía en <body> (mismo patrón que SettleInstallment).
  const focusNext = useRef<"select" | "opener" | null>(null);
  const takeFocus =
    (wanted: "select" | "opener") => (node: HTMLElement | null) => {
      if (node && focusNext.current === wanted) {
        focusNext.current = null;
        node.focus();
      }
    };

  const target = others.find((other) => other.id === targetId);

  const merge = async () => {
    if (!target) return;
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      mergeContacts({ sourceId: contactId, targetId: target.id })
    );
    if (result.success) {
      // `saving` sigue en true mientras navega: este contacto ya no existe y
      // un segundo toque fallaría con «Contacto no encontrado».
      showToast("Contactos fusionados");
      router.push(`/contactos/${result.data.id}`);
      router.refresh();
    } else {
      setSaving(false);
      setError(result.error);
    }
  };

  if (!open) {
    return (
      <Button
        ref={takeFocus("opener")}
        variant="ghost"
        size="sm"
        onClick={() => {
          focusNext.current = "select";
          setOpen(true);
        }}
      >
        <Merge className="size-3.5" />
        Fusionar con otro contacto
      </Button>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">Fusionar con</span>
        <Select
          value={targetId}
          onValueChange={setTargetId}
          disabled={saving}
        >
          <SelectTrigger
            ref={takeFocus("select")}
            variant="form"
            className="w-full"
          >
            <span className="min-w-0 truncate">
              <SelectValue placeholder="Elige un contacto" />
            </span>
          </SelectTrigger>
          <SelectContent>
            {others.map((other) => (
              <SelectItem key={other.id} value={other.id}>
                {other.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      <p className="text-xs text-ink-soft">
        {target
          ? `Las deudas y mensualidades de este contacto pasarán a «${target.name}» y este contacto desaparecerá. No se puede deshacer.`
          : "Sus deudas y mensualidades pasarán al contacto que elijas y este desaparecerá. No se puede deshacer."}
      </p>

      <FormError className="px-3 py-2 text-xs">{error}</FormError>

      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          disabled={saving || !target}
          onClick={() => void merge()}
        >
          {saving ? "Fusionando…" : "Fusionar"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={saving}
          onClick={() => {
            focusNext.current = "opener";
            setOpen(false);
            setTargetId("");
            setError(null);
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
