"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import { ConfirmDrawer } from "@/components/confirm-drawer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { deleteAccount, updateAccount } from "@/app/actions/account-actions";
import { openPanel } from "@/hooks/use-panel";
import { runAction } from "@/lib/run-action";
import { useRefresh } from "@/lib/use-refresh";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

/**
 * Archivar/activar es un cambio EN SITIO (ni navega ni cierra nada): el botón
 * sigue deshabilitado hasta que llega la página refrescada (`useRefresh`), así
 * un segundo toque no vuelve a alternar el estado sobre datos viejos. Lo
 * comparten la tarjeta «Gestionar cuenta» y el aviso de cuenta archivada.
 */
function useArchiveToggle(accountId: string, name: string, archived: boolean) {
  const { showToast } = useUI();
  const { refreshing, refresh } = useRefresh();
  const [saving, setSaving] = useState(false);

  const toggle = async () => {
    setSaving(true);
    const result = await runAction(() =>
      updateAccount({ id: accountId, name, archived: !archived })
    );
    if (result.success) {
      showToast(archived ? "Cuenta activada" : "Cuenta archivada");
      refresh();
    } else {
      showToast(result.error);
    }
    setSaving(false);
  };

  return { busy: saving || refreshing, toggle };
}

/**
 * Tarjeta «Gestionar cuenta» del detalle: editar (drawer `editPanel`),
 * archivar/activar y eliminar. Eliminar borra también todo el historial de
 * la cuenta (movimientos, arqueos y abonos vinculados), así que la
 * confirmación lo avisa explícitamente cuando la cuenta tiene uso.
 */
export function AccountManage({
  accountId,
  name,
  archived,
  hasUsage,
  editPanel,
  children,
}: {
  accountId: string;
  name: string;
  archived: boolean;
  hasUsage: boolean;
  /** Nombre del drawer de edición que hospeda la página. */
  editPanel: string;
  /** Resumen de lo editable (icono, moneda, grupo), sobre los botones. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy: saving, toggle: toggleArchived } = useArchiveToggle(
    accountId,
    name,
    archived
  );

  const remove = async () => {
    const result = await runAction(() => deleteAccount(accountId));
    if (!result.success) return result.error;
    showToast("Cuenta eliminada");
    // Diferido: navegar en el mismo tick en que resuelve la action hace que
    // Next descarte su resultado.
    setTimeout(() => router.replace("/cuentas"), 0);
    return null;
  };

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-heading">Gestionar cuenta</h2>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() => openPanel(editPanel)}
        >
          <Pencil className="size-3.5" />
          Editar
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() => void toggleArchived()}
        >
          {archived ? (
            <ArchiveRestore className="size-3.5" />
          ) : (
            <Archive className="size-3.5" />
          )}
          {archived ? "Activar" : "Archivar"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-danger hover:text-danger"
          disabled={saving}
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 className="size-3.5" />
          Eliminar
        </Button>
      </div>
      <p className="text-xs text-muted">
        Eliminar una cuenta borra también todo su historial (movimientos,
        arqueos, abonos y pagos de facturas). Si prefieres conservarlo, archívala y
        dejará de aparecer al registrar.
      </p>

      <ConfirmDrawer
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`¿Eliminar «${name}»?`}
        description={
          hasUsage
            ? "Se borrarán también TODOS sus movimientos y arqueos (incluidas transferencias con otras cuentas, abonos y pagos de facturas). No se puede deshacer."
            : "No se puede deshacer."
        }
        onConfirm={remove}
      />
    </Card>
  );
}

/**
 * Aviso que encabeza el detalle de una cuenta archivada, con la única acción
 * que le hace falta a mano: activarla. Los enlaces a /registrar y al arqueo
 * se ocultan mientras siga archivada; esto explica por qué. (En móvil la
 * tarjeta «Gestionar cuenta» queda al final de la página, tras el gráfico y
 * los movimientos.)
 */
export function ArchivedAccountNotice({
  accountId,
  name,
  className,
}: {
  accountId: string;
  name: string;
  className?: string;
}) {
  const { busy, toggle } = useArchiveToggle(accountId, name, true);
  return (
    // basis-48: si el botón no cabe junto al texto baja a su propia línea
    // (a la derecha) en vez de estrujarlo.
    <Card
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2.5", className)}
    >
      <span
        aria-hidden="true"
        className="flex size-9 flex-none items-center justify-center rounded-xl bg-subtle text-ink-soft"
      >
        <Archive className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm font-medium text-heading">Cuenta archivada</p>
        <p className="text-xs text-muted">
          Conserva su historial, pero no aparece al registrar ni entre tus
          cuentas activas.
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="ml-auto flex-none"
        disabled={busy}
        onClick={() => void toggle()}
      >
        <ArchiveRestore className="size-3.5" />
        Activar
      </Button>
    </Card>
  );
}
