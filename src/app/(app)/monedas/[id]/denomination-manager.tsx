"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Coins,
  EllipsisVertical,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { SectionHeader } from "@/components/section-header";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createDenomination,
  deleteDenomination,
  toggleDenomination,
  updateDenomination,
} from "@/app/actions/currency-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { minorToAmountInput } from "@/lib/money";
import { fmtMinor, type DisplayCurrency } from "@/lib/format";
import {
  DENOMINATION_KINDS,
  DENOMINATION_KIND_LABELS,
} from "@/lib/domain";

// El alta y la rejilla son dos componentes porque en escritorio viven en
// columnas distintas (formulario en la lateral, teselas en la principal) y
// la página es quien arma la rejilla. No comparten estado.

export interface DenominationItem {
  id: string;
  valueMinor: number;
  kind: string;
  active: boolean;
  usageCount: number;
}

type ManagedCurrency = DisplayCurrency & { id: string };

const KIND_OPTIONS = DENOMINATION_KINDS.map((kind) => ({
  value: kind as string,
  label: DENOMINATION_KIND_LABELS[kind],
}));

const FIELD = "flex min-w-0 flex-col gap-1.5";
const FIELD_LABEL = "text-sm font-medium text-ink-soft";

// Marco de una tesela y de las dos filas que la sustituyen (editar y
// confirmar el borrado). Comparten borde, relleno y alto mínimo —el del
// botón ⋮: 44 px en táctil, 36 px con ratón— para que la rejilla no dé un
// salto de unos píxeles al pasar de un estado a otro.
const TILE = "rounded-2xl border bg-card py-1 pr-1";
const TILE_ROW = "flex min-h-11 items-center dense:min-h-9";

/** Selector Billete/Moneda compartido por el alta y la edición. */
function KindPicker({
  value,
  onChange,
  layout,
}: {
  value: string;
  onChange: (kind: string) => void;
  layout: "fill" | "inline";
}) {
  return (
    <Segmented
      layout={layout}
      ariaLabel="Tipo de denominación"
      className={layout === "inline" ? "flex-none" : undefined}
      options={KIND_OPTIONS}
      value={value}
      onValueChange={onChange}
    />
  );
}

/** Sección «Nueva denominación» (columna lateral del detalle de moneda). */
export function DenominationForm({ currency }: { currency: ManagedCurrency }) {
  const router = useRouter();
  const { showToast } = useUI();
  const valueId = useId();
  const [value, setValue] = useState("");
  const [kind, setKind] = useState<string>("BILL");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const add = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      createDenomination({ currencyId: currency.id, value, kind })
    );
    setSaving(false);
    if (result.success) {
      showToast("Denominación añadida");
      setValue("");
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  return (
    <section className="min-w-0">
      <SectionHeader title="Nueva denominación" />
      <Card asChild>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          {/* <div> + <span>, no <label>: un label alrededor de un grupo de
              botones reenvía el clic al primero. */}
          <div className={FIELD}>
            <span className={FIELD_LABEL}>Tipo</span>
            <KindPicker layout="fill" value={kind} onChange={setKind} />
          </div>
          <div className={FIELD}>
            <label htmlFor={valueId} className={FIELD_LABEL}>
              Valor en {currency.code}
            </label>
            <div className="flex items-center gap-2">
              <Input
                id={valueId}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                inputMode="decimal"
                placeholder={
                  currency.decimalPlaces > 0 ? "Ej. 0.25" : "Ej. 1000"
                }
                className="money"
                required
              />
              <Button
                type="submit"
                className="flex-none"
                disabled={saving || !value.trim()}
                aria-label="Añadir denominación"
              >
                <Plus className="size-4" />
                Añadir
              </Button>
            </div>
          </div>
          <FormError>{error}</FormError>
        </form>
      </Card>
    </section>
  );
}

/** Teselas de denominaciones por tipo, con edición y borrado en línea. */
export function DenominationGrid({
  currency,
  denominations,
}: {
  currency: ManagedCurrency;
  denominations: DenominationItem[];
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editKind, setEditKind] = useState<string>("BILL");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // Mientras llega el refresco la tesela sigue pintando el estado viejo
  // («Ocultar»): los menús quedan bloqueados para que un segundo toque no
  // reenvíe el cambio y lo deshaga.
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

  const toggle = async (id: string) => {
    if (busy) return;
    setSaving(true);
    const result = await runAction(() => toggleDenomination(id));
    if (result.success) {
      showToast(
        result.data.active ? "Denominación visible" : "Denominación oculta"
      );
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
    setSaving(false);
  };

  const update = async (id: string) => {
    setSaving(true);
    const result = await runAction(() =>
      updateDenomination({ id, value: editValue, kind: editKind })
    );
    setSaving(false);
    if (result.success) {
      showToast("Denominación actualizada");
      setEditingId(null);
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
  };

  const remove = async (id: string) => {
    setSaving(true);
    const result = await runAction(() => deleteDenomination(id));
    setSaving(false);
    setConfirmDeleteId(null);
    if (result.success) {
      showToast("Denominación eliminada");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
  };

  // Las ya usadas (en un arqueo o en el desglose de un movimiento) no se
  // editan ni borran: alteraría el historial.
  const requestEdit = (denomination: DenominationItem) => {
    if (denomination.usageCount > 0) {
      showToast("Ya se usó en arqueos o movimientos: ocúltala y crea otra");
      return;
    }
    setConfirmDeleteId(null);
    setEditingId(denomination.id);
    setEditValue(minorToAmountInput(denomination.valueMinor, currency));
    setEditKind(denomination.kind);
  };

  const requestDelete = (denomination: DenominationItem) => {
    if (denomination.usageCount > 0) {
      showToast("Ya se usó en arqueos o movimientos: ocúltala en su lugar");
      return;
    }
    setEditingId(null);
    setConfirmDeleteId(denomination.id);
  };

  const groups = DENOMINATION_KINDS.map((groupKind) => ({
    kind: groupKind,
    items: denominations.filter((d) => d.kind === groupKind),
  }));

  if (denominations.length === 0) {
    return (
      // Con cabecera, como los grupos: la columna lateral también empieza
      // por una y así las dos arrancan a la misma altura.
      <section>
        <SectionHeader title="Denominaciones" />
        <EmptyState
          compact
          icon={Coins}
          title="Sin denominaciones todavía"
          description="Añade el primer billete o moneda con «Nueva denominación»."
        />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {groups.map(
        (group) =>
          group.items.length > 0 && (
            <section key={group.kind}>
              <SectionHeader
                title={`${DENOMINATION_KIND_LABELS[group.kind]}s`}
              />
              <div className="grid grid-cols-2 gap-3 @2xl/main:grid-cols-3 @4xl/main:grid-cols-4">
                {group.items.map((denomination) => {
                  const label = fmtMinor(denomination.valueMinor, currency);
                  // Editar y confirmar borrado ocupan la fila entera de la
                  // rejilla: en una tesela no caben sus controles.
                  if (editingId === denomination.id) {
                    return (
                      <form
                        key={denomination.id}
                        className={`${TILE} col-span-full flex flex-wrap items-center gap-2 border-brand-soft pl-1`}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void update(denomination.id);
                        }}
                      >
                        <KindPicker
                          layout="inline"
                          value={editKind}
                          onChange={setEditKind}
                        />
                        <Input
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          inputMode="decimal"
                          aria-label={`Nuevo valor en ${currency.code}`}
                          className="money min-w-24 flex-1"
                          autoFocus
                          required
                        />
                        <div className="ml-auto flex items-center gap-2">
                          <Button
                            type="submit"
                            disabled={saving || !editValue.trim()}
                          >
                            Guardar
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={saving}
                            onClick={() => setEditingId(null)}
                          >
                            Cancelar
                          </Button>
                        </div>
                      </form>
                    );
                  }
                  if (confirmDeleteId === denomination.id) {
                    return (
                      <div
                        key={denomination.id}
                        className={`${TILE} col-span-full border-line pl-3.5`}
                      >
                        <div className={`${TILE_ROW} gap-2`}>
                          <span className="money min-w-0 flex-1 text-sm leading-5 break-words text-ink-soft">
                            ¿Eliminar {label}?
                          </span>
                          <Button
                            size="sm"
                            variant="danger"
                            className="flex-none"
                            disabled={saving}
                            onClick={() => void remove(denomination.id)}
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
                      </div>
                    );
                  }
                  return (
                    <div
                      key={denomination.id}
                      className={`${TILE} flex items-start gap-1 border-line pl-3.5`}
                    >
                      {/* El valor y sus insignias comparten línea si caben y,
                          si no, las insignias bajan: el valor nunca se
                          recorta por ellas. El relleno vertical centra la
                          primera línea con el botón (44 px en táctil, 36 px
                          con ratón). */}
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 py-3 dense:py-2">
                        <span className="money min-w-0 truncate text-sm font-semibold text-heading">
                          {label}
                        </span>
                        {denomination.usageCount > 0 && (
                          <Badge variant="neutral" className="money">
                            {denomination.usageCount === 1
                              ? "1 uso"
                              : `${denomination.usageCount} usos`}
                          </Badge>
                        )}
                        {/* Oculta: insignia y contraste normal, no opacidad. */}
                        {!denomination.active && (
                          <Badge variant="neutral">Oculta</Badge>
                        )}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="flex-none"
                            disabled={busy}
                            aria-label={`Opciones de ${label}`}
                          >
                            <EllipsisVertical />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-40">
                          <DropdownMenuItem
                            onSelect={() => requestEdit(denomination)}
                          >
                            <Pencil />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => void toggle(denomination.id)}
                          >
                            {denomination.active ? <EyeOff /> : <Eye />}
                            {denomination.active ? "Ocultar" : "Mostrar"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => requestDelete(denomination)}
                          >
                            <Trash2 />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })}
              </div>
            </section>
          )
      )}

      <p className="text-xs text-muted">
        Las denominaciones ya usadas en arqueos o movimientos no se pueden
        editar ni eliminar; ocúltalas y dejarán de aparecer al contar.
      </p>
    </div>
  );
}
