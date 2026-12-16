"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import { AccountIconEditor } from "@/components/account-icon-editor";
import { GroupSelect } from "@/components/group-select";
import { IconTile } from "@/components/icon-tile";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { deleteAccount, updateAccount } from "@/app/actions/account-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

// Gestión de una cuenta desde su detalle, en tres piezas:
//  - AccountSettings: LA tarjeta «Ajustes de la cuenta» (nombre, icono, grupo
//    y estado). Antes eran dos tarjetas casi sinónimas («Ajustes de la
//    cuenta» y «Gestionar cuenta»).
//  - ArchivedAccountNotice: aviso con «Activar» que encabeza el detalle de
//    una cuenta archivada (en móvil los ajustes quedan al final de la página).
//  - AccountDeleteButton: el borrado, solo y al final de la columna lateral,
//    como en el detalle de un movimiento, una deuda o una mensualidad.
// Todas las llamadas pasan por runAction: sin red, el botón se reactiva y se
// ve el error (antes se quedaba deshabilitado hasta recargar).

// Fila de ajuste: rótulo (con su valor debajo) a la izquierda y el control a
// la derecha. Alto mínimo común para que las cuatro filas lleven el mismo
// ritmo aunque sus controles midan distinto.
const ROW = "flex min-h-14 items-center justify-between gap-3 px-4 py-2";
const ROW_LABEL = "text-sm font-medium text-ink-soft";

interface GroupOption {
  id: string;
  name: string;
}

/**
 * Archivar/activar es un cambio en el sitio (no navega): el botón sigue
 * deshabilitado hasta que llega la página refrescada (`refreshing`), así un
 * segundo toque no vuelve a alternar el estado con datos viejos.
 */
function useArchiveToggle(accountId: string, name: string, archived: boolean) {
  const router = useRouter();
  const { showToast } = useUI();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  const toggle = async () => {
    setSaving(true);
    const result = await runAction(() =>
      updateAccount({ id: accountId, name, archived: !archived })
    );
    if (result.success) {
      showToast(archived ? "Cuenta activada" : "Cuenta archivada");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
    setSaving(false);
  };

  return { busy: saving || refreshing, toggle };
}

function NameRow({ accountId, name }: { accountId: string; name: string }) {
  const router = useRouter();
  const { showToast } = useUI();
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const rename = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      updateAccount({ id: accountId, name: editName })
    );
    setSaving(false);
    if (result.success) {
      showToast("Cuenta renombrada");
      setEditing(false);
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  if (editing) {
    return (
      // En la columna lateral estrecha el campo ocupa su propia línea y la
      // pareja de botones va debajo, a la derecha.
      <form
        className="flex flex-col gap-2.5 px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void rename();
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className={ROW_LABEL}>Nombre</span>
          <Input
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            maxLength={60}
            autoFocus
            required
          />
        </label>
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2">
          <Button type="submit" size="sm" disabled={saving || !editName.trim()}>
            {saving ? "Guardando…" : "Guardar"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => setEditing(false)}
          >
            Cancelar
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className={ROW}>
      <div className="min-w-0">
        <div className={ROW_LABEL}>Nombre</div>
        <div className="truncate text-xs text-muted">{name}</div>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="flex-none"
        onClick={() => {
          setEditName(name);
          setError(null);
          setEditing(true);
        }}
      >
        <Pencil className="size-3.5" />
        Renombrar
      </Button>
    </div>
  );
}

function StateRow({
  accountId,
  name,
  archived,
}: {
  accountId: string;
  name: string;
  archived: boolean;
}) {
  const { busy, toggle } = useArchiveToggle(accountId, name, archived);
  return (
    <div className={ROW}>
      <div className="min-w-0">
        <div className={ROW_LABEL}>Estado</div>
        <div className="text-xs text-muted">
          {archived
            ? "Archivada: no aparece al registrar."
            : "Activa. Archivarla la oculta sin borrar su historial."}
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="flex-none"
        disabled={busy}
        onClick={() => void toggle()}
      >
        {archived ? (
          <ArchiveRestore className="size-3.5" />
        ) : (
          <Archive className="size-3.5" />
        )}
        {archived ? "Activar" : "Archivar"}
      </Button>
    </div>
  );
}

/**
 * Tarjeta «Ajustes de la cuenta»: nombre, icono, grupo (si el usuario tiene
 * grupos) y estado, una fila por ajuste. El tipo y la moneda no se cambian.
 */
export function AccountSettings({
  accountId,
  name,
  icon,
  type,
  archived,
  groups,
  currentGroupId,
  className,
}: {
  accountId: string;
  name: string;
  icon: string | null;
  type: string;
  archived: boolean;
  groups: GroupOption[];
  currentGroupId: string | null;
  className?: string;
}) {
  return (
    <Card padding="none" className={cn("min-w-0", className)}>
      <CardTitle className="px-4 pt-4 pb-1">Ajustes de la cuenta</CardTitle>
      <div className="divide-y divide-line-2">
        <NameRow accountId={accountId} name={name} />
        <div className="px-4 py-1.5">
          <AccountIconEditor accountId={accountId} icon={icon} type={type} />
        </div>
        {groups.length > 0 && (
          <div className={ROW}>
            <span className={cn(ROW_LABEL, "flex-none")}>Grupo</span>
            <GroupSelect
              accountId={accountId}
              groups={groups}
              currentGroupId={currentGroupId}
            />
          </div>
        )}
        <StateRow accountId={accountId} name={name} archived={archived} />
      </div>
    </Card>
  );
}

/**
 * Aviso que encabeza el detalle de una cuenta archivada, con la única acción
 * que le hace falta a mano: activarla. Los enlaces a /registrar y al arqueo
 * se ocultan mientras siga archivada; esto explica por qué.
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
      <IconTile icon={Archive} tone="neutral" />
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

/**
 * Eliminar la cuenta, con confirmación inline. Borra también TODO su
 * historial (movimientos por ambos lados, arqueos y abonos vinculados), así
 * que la confirmación lo dice cuando la cuenta tiene uso y recuerda que
 * archivar es la opción que lo conserva.
 */
export function AccountDeleteButton({
  accountId,
  name,
  hasUsage,
}: {
  accountId: string;
  name: string;
  hasUsage: boolean;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const remove = async () => {
    setSaving(true);
    const result = await runAction(() => deleteAccount(accountId));
    if (result.success) {
      // `saving` sigue en true mientras navega: los botones quedan
      // deshabilitados y un segundo toque no relanza el borrado.
      showToast("Cuenta eliminada");
      router.push("/cuentas");
      router.refresh();
    } else {
      setSaving(false);
      setConfirming(false);
      showToast(result.error);
    }
  };

  if (!confirming) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="text-danger hover:bg-danger-bg hover:text-danger"
        onClick={() => setConfirming(true)}
      >
        <Trash2 className="size-3.5" />
        Eliminar cuenta
      </Button>
    );
  }

  // La advertencia va en su propia línea a todo el ancho y los botones
  // debajo, igual que en el borrado de movimientos, deudas y mensualidades.
  return (
    <div className="flex w-full flex-col gap-2">
      <p className="text-xs break-words text-ink-soft">
        {hasUsage
          ? `¿Eliminar «${name}»? Se borran también todos sus movimientos y arqueos, incluidas las transferencias con otras cuentas y los abonos vinculados. No se puede deshacer. Si prefieres conservar el historial, archívala.`
          : `¿Eliminar «${name}»? No se puede deshacer.`}
      </p>
      <div className="flex justify-end gap-2">
        <Button
          variant="danger"
          size="sm"
          disabled={saving}
          onClick={() => void remove()}
        >
          Eliminar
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
