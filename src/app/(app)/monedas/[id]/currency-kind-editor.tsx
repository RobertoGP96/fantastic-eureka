"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SectionHeader } from "@/components/section-header";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { setCurrencyKind } from "@/app/actions/currency-actions";
import { type CurrencyKind } from "@/lib/domain";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

// Rótulos cortos para el control segmentado (CURRENCY_KIND_LABELS trae
// «Digital (sin efectivo)», que no cabe en media tarjeta); el detalle lo da
// la línea de ayuda de debajo.
const KIND_OPTIONS: { value: CurrencyKind; label: string }[] = [
  { value: "CASH", label: "Efectivo" },
  { value: "DIGITAL", label: "Digital" },
];

const KIND_HELP: Record<CurrencyKind, string> = {
  CASH: "Admite denominaciones, arqueos y cuentas de caja.",
  DIGITAL: "Solo saldo: sin denominaciones ni cuentas de caja.",
};

// Cambia la clasificación de la moneda (efectivo ↔ digital). Elegir la otra
// opción NO aplica nada: la deja marcada como pendiente y pide confirmación
// inline. Pasar a digital lo valida la action: sin denominaciones ni cuentas
// de efectivo/caja en esta moneda.
export function CurrencyKindEditor({
  currencyId,
  kind,
}: {
  currencyId: string;
  kind: string;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [pendingKind, setPendingKind] = useState<CurrencyKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

  const currentKind: CurrencyKind = kind === "DIGITAL" ? "DIGITAL" : "CASH";
  // Derivado de la prop: tras guardar, `pendingKind` se queda puesto y la
  // confirmación se cierra sola cuando el refresco trae la clasificación
  // nueva (sin el parpadeo de volver un instante a la anterior).
  const confirming = pendingKind !== null && pendingKind !== currentKind;
  const shownKind = confirming ? pendingKind : currentKind;

  const apply = async () => {
    if (!confirming) return;
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      setCurrencyKind({ id: currencyId, kind: pendingKind })
    );
    setSaving(false);
    if (result.success) {
      showToast(
        pendingKind === "DIGITAL"
          ? "Moneda marcada como digital"
          : "Moneda marcada como efectivo"
      );
      startRefresh(() => router.refresh());
    } else {
      setPendingKind(null);
      setError(result.error);
    }
  };

  return (
    <section className="min-w-0">
      <SectionHeader title="Clasificación" />
      <Card className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Segmented
            layout="fill"
            ariaLabel="Clasificación de la moneda"
            options={KIND_OPTIONS.map((option) => ({
              ...option,
              disabled: busy,
            }))}
            value={shownKind}
            onValueChange={(value) => {
              setError(null);
              setPendingKind(value);
            }}
          />
          <p className="text-xs text-muted">{KIND_HELP[shownKind]}</p>
        </div>
        {confirming && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void apply()} disabled={busy}>
              {busy
                ? "Guardando…"
                : pendingKind === "DIGITAL"
                  ? "Convertir a digital"
                  : "Convertir a efectivo"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setPendingKind(null)}
            >
              Cancelar
            </Button>
          </div>
        )}
        <FormError>{error}</FormError>
      </Card>
    </section>
  );
}
