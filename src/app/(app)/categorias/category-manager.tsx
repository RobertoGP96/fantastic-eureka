"use client";

import { useState } from "react";
import {
  EllipsisVertical,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { CategoryForm } from "@/components/category-form";
import { ConfirmDrawer } from "@/components/confirm-drawer";
import { FormDrawer } from "@/components/form-drawer";
import { PanelButton } from "@/components/panel-button";
import { Section } from "@/components/section";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  deleteCategory,
  toggleCategory,
} from "@/app/actions/category-actions";
import { usePanel } from "@/hooks/use-panel";
import { type CategoryKind } from "@/lib/domain";
import { runAction } from "@/lib/run-action";
import { useRefresh } from "@/lib/use-refresh";
import { useUI } from "@/lib/ui-store";
import { KIND_PARAM, NEW_CATEGORY_PANEL } from "./panels";

export interface CategoryItem {
  id: string;
  name: string;
  kind: string;
  active: boolean;
  usageCount: number;
}

/**
 * Columna con las categorías de UN tipo (gastos o ingresos): una tarjeta con
 * filas divididas. Crear se hace en el drawer de la página
 * (`NewCategoryDrawer`); renombrar y eliminar, en drawers propios de la
 * columna. Ocultar/mostrar es de un toque, en el ⋮.
 */
export function CategoryManager({
  kind,
  title,
  categories,
  className,
}: {
  kind: CategoryKind;
  title: string;
  categories: CategoryItem[];
  className?: string;
}) {
  const { showToast } = useUI();
  // El elemento y el «abierto» van aparte: al cerrar, el drawer sigue
  // pintando la categoría mientras dura su animación de salida.
  const [editing, setEditing] = useState<CategoryItem | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState<CategoryItem | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Cambio de visibilidad en vuelo y, tras el éxito, el refresco de la
  // página (`refreshing`, ver useRefresh): mientras dure alguno de los dos,
  // ningún ⋮ se abre. La action es un toggle de verdad, así que un segundo
  // toque sobre la fila que aún dice «Ocultar» lo deshacía. Antes el
  // bloqueo se soltaba al volver la action, cuando la página refrescada
  // podía seguir en camino.
  const [toggling, setToggling] = useState(false);
  const { refreshing, refresh } = useRefresh();
  const toggleBusy = toggling || refreshing;

  const toggle = async (id: string) => {
    if (toggleBusy) return;
    setToggling(true);
    const result = await runAction(() => toggleCategory(id));
    // En la misma tanda: el bloqueo pasa de `toggling` a `refreshing`.
    if (result.success) refresh();
    setToggling(false);
    showToast(
      result.success
        ? result.data.active
          ? "Categoría visible"
          : "Categoría oculta"
        : result.error
    );
  };

  const remove = async () => {
    if (!deleting) return null;
    const result = await runAction(() => deleteCategory(deleting.id));
    if (!result.success) return result.error;
    showToast("Categoría eliminada");
    setDeleteOpen(false);
    return null;
  };

  const requestDelete = (category: CategoryItem) => {
    // Con movimientos no se puede borrar (se perdería la clasificación);
    // avisamos directo sin pasar por la confirmación.
    if (category.usageCount > 0) {
      showToast("Tiene movimientos asociados; ocúltala en su lugar");
      return;
    }
    setDeleting(category);
    setDeleteOpen(true);
  };

  return (
    <Section
      title={title}
      className={className}
      action={
        <PanelButton
          panel={NEW_CATEGORY_PANEL}
          params={{ tipo: KIND_PARAM[kind] }}
          aria-label={`Añadir categoría de ${title.toLowerCase()}`}
          className={buttonVariants({
            variant: "outline",
            size: "sm",
            className: "flex-none",
          })}
        >
          <Plus className="size-3.5" />
          Añadir
        </PanelButton>
      }
    >
      <Card padding="none" className="divide-y divide-line-2 overflow-hidden">
        {categories.map((category) => (
          <div
            key={category.id}
            className="flex items-center gap-2 py-1.5 pr-2 pl-4"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="min-w-0 truncate text-sm font-medium text-heading">
                {category.name}
              </span>
              {category.usageCount > 0 && (
                <Badge variant="neutral" className="flex-none">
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
            {/* modal={false}: el menú abre drawers (diálogos modales). Con el
                menú también modal, los dos se disputan el foco y el bloqueo
                de punteros del body al cerrarse uno y abrirse el otro. */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="flex-none"
                  aria-label={`Opciones de ${category.name}`}
                  disabled={toggleBusy}
                >
                  <EllipsisVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem
                  onSelect={() => {
                    setEditing(category);
                    setEditOpen(true);
                  }}
                >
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
        ))}
        {categories.length === 0 && (
          <div className="px-4 py-6 text-center text-sm text-muted">
            Sin categorías de este tipo.
          </div>
        )}
      </Card>

      <FormDrawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Renombrar categoría"
      >
        {editing && (
          <CategoryForm
            key={editing.id}
            category={{ id: editing.id, name: editing.name }}
          />
        )}
      </FormDrawer>

      <ConfirmDrawer
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`¿Eliminar «${deleting?.name ?? ""}»?`}
        description="La categoría desaparece de los formularios. No se puede deshacer."
        onConfirm={remove}
      />
    </Section>
  );
}

/**
 * Drawer de alta de la página. El tipo inicial viene del botón que lo abre
 * (parámetro `tipo` del panel: cada columna pasa el suyo) y, si no, de la
 * pestaña visible; dentro del formulario se puede cambiar.
 */
export function NewCategoryDrawer({
  fallbackKind,
}: {
  fallbackKind: CategoryKind;
}) {
  const { isOpen, params, close, closeAndGo } =
    usePanel<"tipo">(NEW_CATEGORY_PANEL);
  const defaultKind: CategoryKind =
    params.tipo === KIND_PARAM.INCOME
      ? "INCOME"
      : params.tipo === KIND_PARAM.EXPENSE
        ? "EXPENSE"
        : fallbackKind;

  return (
    <FormDrawer
      open={isOpen}
      onClose={close}
      onCloseAndGo={closeAndGo}
      title="Nueva categoría"
      description="Para clasificar tus movimientos al registrarlos."
    >
      <CategoryForm defaultKind={defaultKind} />
    </FormDrawer>
  );
}
