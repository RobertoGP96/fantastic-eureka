import Link from "next/link";
import { cn } from "@/lib/utils";

// Subnavegación MÓVIL del módulo «Compromisos». En la barra inferior las tres
// vistas cuelgan de la pestaña «Deudas», así que cada lista las enlaza entre
// sí con estas pestañas; en escritorio ya las lista la barra lateral (de ahí
// el md:hidden). Sustituye a los botones de contorno «Mensualidades» /
// «Deudas» que antes iban en la cabecera de cada lista.
// Pestañas subrayadas a propósito: la píldora segmentada es el FILTRO que va
// justo debajo y dos píldoras seguidas no se distinguían.
// Va como primer hijo de <PageBody>. Sin "use client": la vista actual llega
// por props, no se lee de la ruta.

const TABS = [
  { value: "deudas", label: "Deudas", href: "/deudas" },
  { value: "mensualidades", label: "Mensualidades", href: "/mensualidades" },
  { value: "contactos", label: "Contactos", href: "/contactos" },
] as const;

type CommitmentsTab = (typeof TABS)[number]["value"];

export function CommitmentsNav({ current }: { current: CommitmentsTab }) {
  return (
    <nav
      aria-label="Compromisos"
      className="flex gap-5 border-b border-line md:hidden"
    >
      {TABS.map((tab) => {
        const active = tab.value === current;
        return (
          <Link
            key={tab.value}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            // -mb-px: el subrayado de la pestaña pisa la línea de la barra.
            // min-h-11: zona táctil de 44 px (solo existe en móvil).
            className={cn(
              "-mb-px flex min-h-11 items-center rounded-t-md border-b-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              active
                ? "border-brand text-heading"
                : "border-transparent text-muted hover:text-heading"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
