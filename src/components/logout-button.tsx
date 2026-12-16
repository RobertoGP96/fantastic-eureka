"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { IconTile } from "@/components/icon-tile";
import { logoutUser } from "@/app/actions/auth-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

// Solo se usa en /mas, como última fila de la tarjeta «Cuenta»: por eso tiene
// forma de fila de lista (márgenes, realce y foco de <ListRow>) y no de botón
// suelto. Sin chevron: es una acción, no un destino.
export function LogoutButton() {
  const router = useRouter();
  const { showToast } = useUI();
  const [saving, setSaving] = useState(false);

  const logout = async () => {
    setSaving(true);
    const result = await runAction(() => logoutUser());
    if (result.success) {
      // `saving` sigue en true mientras navega: un segundo toque no relanza
      // el cierre contra una sesión que ya no existe.
      router.push("/auth/login");
      router.refresh();
    } else {
      setSaving(false);
      showToast(result.error);
    }
  };

  return (
    <button
      type="button"
      disabled={saving}
      onClick={() => void logout()}
      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 focus-visible:rounded-2xl focus-visible:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50"
    >
      <IconTile icon={LogOut} tone="neutral" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-heading">
        {saving ? "Cerrando sesión…" : "Cerrar sesión"}
      </span>
    </button>
  );
}
