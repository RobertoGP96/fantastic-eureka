"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  EllipsisVertical,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListCard } from "@/components/ui/list";
import {
  createCategory,
  deleteCategory,
  renameCategory,
  toggleCategory,
} from "@/app/actions/category-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

export interface CategoryItem {
  id: string;
  name: string;
  kind: string;
  active: boolean;
  usageCount: number;
}

// Alto mínimo común a los tres estados de una fila (ver, renombrar y
// confirmar el borrado): el del botón ⋮, 44 px en táctil y 36 px con ratón.
// Con el mismo relleno en los tres, la lista no salta al pasar de uno a otro.
const ROW = "flex min-h-11 items-center gap-2 dense:min-h-9";

// Guardar/Cancelar del renombrado: solo icono mientras la columna es
// estrecha (a 375 px los dos rótulos dejaban el campo sin sitio); el texto
// sigue en el DOM para lectores de pantalla.
const EDIT_ACTION_LABEL = "sr-only @xl/main:not-sr-only";

export function CategoryManager({
  kind,
  categories,
}: {
  kind: string;
  categories: CategoryItem[];
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // Mientras llega el refresco la fila sigue pintando el estado viejo
  // («Ocultar»): los menús quedan bloqueados para que un segundo toque no
  // reenvíe el cambio y lo deshaga.
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

  const kindWord = kind === "INCOME" ? "ingreso" : "gasto";

  const add = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() => createCategory({ name, kind }));
    setSaving(false);
    if (result.success) {
      showToast("Categoría creada");
      setName("");
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  const toggle = async (id: string) => {
    if (busy) return;
    setSaving(true);
    const result = await runAction(() => toggleCategory(id));
    if (result.success) {
      showToast(result.data.active ? "Categoría visible" : "Categoría oculta");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
    setSaving(false);
  };

  const rename = async (id: string) => {
    setSaving(true);
    const result = await runAction(() =>
      renameCategory({ id, name: editName })
    );
    setSaving(false);
    if (result.success) {
      showToast("Categoría renombrada");
      setEditingId(null);
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
  };

  const remove = async (id: string) => {
    setSaving(true);
    const result = await runAction(() => deleteCategory(id));
    setSaving(false);
    setConfirmDeleteId(null);
    if (result.success) {
      showToast("Categoría eliminada");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
  };

  // Renombrar y confirmar el borrado se excluyen: solo una fila en modo
  // especial a la vez (comparten `saving`).
  const requestRename = (category: CategoryItem) => {
    setConfirmDeleteId(null);
    setEditingId(category.id);
    setEditName(category.name);
  };

  const requestDelete = (category: CategoryItem) => {
    // Con movimientos no se puede borrar (se perdería la clasificación);
    // avisamos directo sin pasar por la confirmación.
    if (category.usageCount > 0) {
      showToast("Tiene movimientos asociados: ocúltala en su lugar");
      return;
    }
    setEditingId(null);
    setConfirmDeleteId(category.id);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* UNA tarjeta: el alta arriba y debajo las categorías como filas
          divididas (antes, una tarjeta por categoría). */}
      <ListCard>
        <form
          className="flex flex-col gap-2.5 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="flex items-center gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              // El tipo ya lo dice la pestaña; con él, el placeholder no
              // cabía en el campo a 375 px.
              placeholder="Nueva categoría"
              aria-label={`Nueva categoría de ${kindWord}`}
              maxLength={40}
              required
            />
            <Button
              type="submit"
              className="flex-none"
              disabled={saving || !name.trim()}
            >
              <Plus className="size-4" />
              Añadir
            </Button>
          </div>
          <FormError>{error}</FormError>
        </form>

        {categories.map((category) => (
          <div key={category.id} className="py-1.5 pr-2 pl-4">
            {editingId === category.id ? (
              <form
                className={ROW}
                onSubmit={(e) => {
                  e.preventDefault();
                  void rename(category.id);
                }}
              >
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={40}
                  aria-label="Nuevo nombre de la categoría"
                  className="min-w-0 flex-1"
                  autoFocus
                  required
                />
                <Button
                  type="submit"
                  size="sm"
                  className="flex-none"
                  disabled={saving || !editName.trim()}
                >
                  <Check className="size-3.5" />
                  <span className={EDIT_ACTION_LABEL}>Guardar</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="flex-none"
                  disabled={saving}
                  onClick={() => setEditingId(null)}
                >
                  <X className="size-3.5" />
                  <span className={EDIT_ACTION_LABEL}>Cancelar</span>
                </Button>
              </form>
            ) : confirmDeleteId === category.id ? (
              // La pregunta admite dos renglones (lo que mide un botón): así
              // cabe junto a los botones a 375 px sin que la fila crezca.
              <div className={ROW}>
                <span className="min-w-0 flex-1 text-sm leading-5 break-words text-ink-soft">
                  ¿Eliminar «{category.name}»?
                </span>
                <Button
                  size="sm"
                  variant="danger"
                  className="flex-none"
                  disabled={saving}
                  onClick={() => void remove(category.id)}
                >
                  Eliminar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="flex-none"
                  disabled={saving}
                  onClick={() => setConfirmDeleteId(null)}
                >
                  Cancelar
                </Button>
              </div>
            ) : (
              <div className={ROW}>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="min-w-0 truncate text-sm font-medium text-heading">
                    {category.name}
                  </span>
                  {category.usageCount > 0 && (
                    <Badge variant="neutral" className="money flex-none">
                      {category.usageCount} mov.
                    </Badge>
                  )}
                  {/* Oculta: insignia y contraste normal, no opacidad. */}
                  {!category.active && (
                    <Badge variant="neutral" className="flex-none">
                      Oculta
                    </Badge>
                  )}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="flex-none"
                      disabled={busy}
                      aria-label={`Opciones de ${category.name}`}
                    >
                      <EllipsisVertical />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    <DropdownMenuItem onSelect={() => requestRename(category)}>
                      <Pencil />
                      Renombrar
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void toggle(category.id)}>
                      {category.active ? <EyeOff /> : <Eye />}
                      {category.active ? "Ocultar" : "Mostrar"}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => requestDelete(category)}
                    >
                      <Trash2 />
                      Eliminar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        ))}
      </ListCard>

      {/* Fuera de la tarjeta: el vacío trae su propio marco discontinuo. */}
      {categories.length === 0 && (
        <EmptyState
          compact
          icon={Tags}
          title={`Sin categorías de ${kindWord}`}
          description="Escribe arriba el nombre de la primera y pulsa «Añadir»."
        />
      )}

      {categories.length > 0 && (
        <p className="px-1 text-xs text-muted">
          Las categorías con movimientos no se pueden eliminar para conservar
          el historial; ocúltalas y dejarán de aparecer al registrar.
        </p>
      )}
    </div>
  );
}
