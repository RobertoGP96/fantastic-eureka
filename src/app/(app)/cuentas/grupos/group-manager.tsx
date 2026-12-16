"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { IconTile } from "@/components/icon-tile";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ListCard } from "@/components/ui/list";
import {
  createAccountGroup,
  deleteAccountGroup,
  renameAccountGroup,
} from "@/app/actions/group-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

export interface GroupItem {
  id: string;
  name: string;
  accountCount: number;
}

// Alto mínimo común a los tres estados de una fila (ver, renombrar y
// confirmar el borrado): así la lista no salta al pasar de uno a otro.
const ROW = "flex min-h-11 items-center dense:min-h-9";

// Acciones de fila: solo icono cuando la columna es estrecha (a 375 px los
// dos rótulos no dejan sitio al nombre); el texto sigue en el DOM para
// lectores de pantalla. El alto ya lo da el botón pequeño (44 px de toque en
// táctil); aquí solo se le da ancho para que sea un cuadrado cómodo.
const ROW_ACTION = "min-w-11 dense:min-w-0";
const ROW_ACTION_LABEL = "sr-only @xl/main:not-sr-only";

export function GroupManager({ groups }: { groups: GroupItem[] }) {
  const router = useRouter();
  const { showToast } = useUI();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Las tres llamadas pasan por runAction: sin red, `saving` vuelve a false
  // y se ve el error (antes el alta y todas las filas quedaban deshabilitadas
  // hasta recargar). Son cambios en el sitio: tras guardar, la fila sale del
  // modo edición y la lista se refresca.
  const add = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() => createAccountGroup({ name }));
    setSaving(false);
    if (result.success) {
      showToast("Grupo creado");
      setName("");
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  const rename = async (id: string) => {
    setSaving(true);
    setEditError(null);
    const result = await runAction(() =>
      renameAccountGroup({ id, name: editName })
    );
    setSaving(false);
    if (result.success) {
      showToast("Grupo renombrado");
      setEditingId(null);
      router.refresh();
    } else {
      // El error va junto al campo que lo provocó, como en el alta.
      setEditError(result.error);
    }
  };

  const remove = async (id: string) => {
    setSaving(true);
    const result = await runAction(() => deleteAccountGroup(id));
    setSaving(false);
    setConfirmDeleteId(null);
    if (result.success) {
      showToast("Grupo eliminado");
      router.refresh();
    } else {
      showToast(result.error);
    }
  };

  return (
    // UNA tarjeta: la primera fila es el alta y debajo va una fila por grupo.
    <ListCard>
      <div className="flex flex-col gap-2.5 p-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nuevo grupo (ej. Negocio)"
            aria-label="Nombre del nuevo grupo"
            maxLength={40}
            required
          />
          <Button
            type="submit"
            className="flex-none"
            disabled={saving || !name.trim()}
          >
            <Plus className="size-4" />
            Crear
          </Button>
        </form>

        <FormError>{error}</FormError>
      </div>

      {groups.map((group) => (
        <div key={group.id} className="px-4 py-2.5">
          {editingId === group.id ? (
            <div className="flex flex-col gap-2">
              <form
                className={`${ROW} gap-2`}
                onSubmit={(e) => {
                  e.preventDefault();
                  void rename(group.id);
                }}
              >
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  aria-label={`Nuevo nombre de ${group.name}`}
                  maxLength={40}
                  autoFocus
                  required
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || !editName.trim()}
                >
                  Guardar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => setEditingId(null)}
                >
                  Cancelar
                </Button>
              </form>
              <FormError>{editError}</FormError>
            </div>
          ) : confirmDeleteId === group.id ? (
            // basis-52: si el aviso no cabe junto a los botones, ocupa su
            // propia línea y la pareja de botones baja junta (antes se
            // truncaba y no se leía qué pasa con las cuentas).
            <div className={`${ROW} flex-wrap justify-end gap-2`}>
              <span className="min-w-0 grow basis-52 text-xs break-words text-ink-soft">
                ¿Eliminar «{group.name}»?{" "}
                {group.accountCount > 0
                  ? "Sus cuentas no se borran: pasan a «Sin grupo»."
                  : "No tiene cuentas."}
              </span>
              <div className="flex flex-none items-center gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={saving}
                  onClick={() => void remove(group.id)}
                >
                  Eliminar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => setConfirmDeleteId(null)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <div className={`${ROW} gap-3`}>
              <IconTile icon={FolderOpen} />
              {/* Nombre e insignia comparten línea si caben; si no, la
                  insignia baja y el nombre se trunca. */}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="max-w-full min-w-0 truncate text-sm font-medium text-heading">
                  {group.name}
                </span>
                <Badge variant="neutral" className="flex-none">
                  {group.accountCount === 0
                    ? "Sin cuentas"
                    : `${group.accountCount} ${
                        group.accountCount === 1 ? "cuenta" : "cuentas"
                      }`}
                </Badge>
              </div>
              <div className="flex flex-none items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  title="Renombrar"
                  className={ROW_ACTION}
                  disabled={saving}
                  onClick={() => {
                    setConfirmDeleteId(null);
                    setEditError(null);
                    setEditingId(group.id);
                    setEditName(group.name);
                  }}
                >
                  <Pencil className="size-3.5" />
                  <span className={ROW_ACTION_LABEL}>Renombrar</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  title="Eliminar"
                  className={`${ROW_ACTION} text-danger hover:bg-danger-bg hover:text-danger`}
                  disabled={saving}
                  onClick={() => {
                    setEditingId(null);
                    setConfirmDeleteId(group.id);
                  }}
                >
                  <Trash2 className="size-3.5" />
                  <span className={ROW_ACTION_LABEL}>Eliminar</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}

      {groups.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-muted">
          Sin grupos todavía. Crea el primero para organizar tus cuentas.
        </p>
      )}
    </ListCard>
  );
}
