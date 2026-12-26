"use client";

/**
 * Casilla «Cuenta de control» del alta y la edición de una cuenta: la deja
 * fuera del saldo total y de los ingresos y gastos generales. Checkbox NATIVO
 * dentro de su <label>, como el del plan de cuotas en debt-form. La ayuda va
 * FUERA del <label> para que el nombre accesible sea solo el rótulo.
 */
export function ControlAccountField({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 py-2.5 transition-colors hover:bg-subtle/60">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby="control-account-help"
          className="size-4 flex-none accent-brand focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
        <span className="text-sm font-medium text-ink-soft">
          Cuenta de control
        </span>
      </label>
      <p id="control-account-help" className="text-xs text-muted">
        Lleva su propio saldo y sus movimientos, pero no suma en tu saldo total
        ni en tus ingresos y gastos generales.
      </p>
    </div>
  );
}
