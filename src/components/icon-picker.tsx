"use client";

import { ACCOUNT_ICONS } from "@/lib/account-icons";
import { cn } from "@/lib/utils";

// Nombre en español de cada icono para lectores de pantalla y el tooltip: el
// nombre interno es el kebab en inglés de lucide («piggy-bank») y antes se
// leía tal cual. El prefijo «Icono …» se conserva en el aria-label (ninguno
// debe contener «nombre»: el test E2E de alta de cuenta busca ese campo por
// subcadena). Un icono nuevo sin entrada aquí cae a su nombre interno.
const ICON_LABELS: Record<string, string> = {
  wallet: "cartera",
  banknote: "billete",
  landmark: "banco",
  "credit-card": "tarjeta",
  "piggy-bank": "alcancía",
  coins: "monedas",
  "hand-coins": "mano con monedas",
  "circle-dollar-sign": "dólar",
  smartphone: "teléfono",
  store: "tienda",
  "shopping-bag": "bolsa de compras",
  briefcase: "maletín",
  house: "casa",
  car: "auto",
  plane: "avión",
  gift: "regalo",
  heart: "corazón",
  star: "estrella",
  shield: "escudo",
  gem: "gema",
  "book-open": "libro",
  utensils: "cubiertos",
  stethoscope: "estetoscopio",
  wrench: "herramienta",
};

/** Nombre legible de un icono de cuenta («alcancía»); el interno si falta. */
export function accountIconLabel(name: string): string {
  return ICON_LABELS[name] ?? name;
}

// Cuadrícula de iconos lucide para cuentas. Clic en el seleccionado lo
// deselecciona (null = icono automático según el tipo de cuenta).
// Las columnas dependen del ancho del PROPIO selector (@container) y no del
// viewport: se usa en el alta de cuenta y en su detalle, con anchos distintos,
// y así cada tesela conserva ~44 px de lado en táctil.
export function IconPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (name: string | null) => void;
}) {
  return (
    <div className="@container w-full">
      <div className="grid grid-cols-6 gap-1.5 @md:grid-cols-8">
        {ACCOUNT_ICONS.map(({ name, icon: Icon }) => {
          const selected = value === name;
          const label = `Icono ${accountIconLabel(name)}`;
          return (
            <button
              key={name}
              type="button"
              onClick={() => onChange(selected ? null : name)}
              aria-label={label}
              title={label}
              aria-pressed={selected}
              className={cn(
                "flex h-11 items-center justify-center rounded-xl border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
                selected
                  ? "border-brand bg-chip text-brand-ink"
                  : "border-line bg-card text-ink-soft hover:bg-subtle"
              )}
            >
              <Icon className="size-[18px]" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
