"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { useLogout } from "@/components/user-menu";
import { cn } from "@/lib/utils";

// Solo se usa en /mas, como última fila de la tarjeta «Cuenta»: por eso tiene
// forma de fila de lista y no de botón suelto (los márgenes, el realce y el
// foco se los pasa la página con la misma clase que a las demás filas). Sin
// chevron: es una acción, no un destino.
export function LogoutButton({ className }: { className?: string }) {
  const logout = useLogout();
  const [saving, setSaving] = useState(false);

  const onClick = async () => {
    setSaving(true);
    // Si el cierre sale bien, `saving` sigue en true mientras navega: un
    // segundo toque no lo relanza contra una sesión que ya no existe. Solo
    // se suelta si falló (useLogout ya avisó con un toast).
    if (!(await logout())) setSaving(false);
  };

  return (
    <button
      type="button"
      disabled={saving}
      onClick={() => void onClick()}
      className={cn(
        "disabled:pointer-events-none disabled:opacity-50",
        className
      )}
    >
      <span
        aria-hidden
        className="flex size-9 flex-none items-center justify-center rounded-xl bg-subtle text-ink-soft"
      >
        <LogOut className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-heading">
        {saving ? "Cerrando sesión…" : "Cerrar sesión"}
      </span>
    </button>
  );
}
