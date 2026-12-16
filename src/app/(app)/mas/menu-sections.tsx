import {
  ArrowRightLeft,
  Banknote,
  Calculator,
  CalendarClock,
  ChevronRight,
  Coins,
  History,
  Tags,
  Users,
  type LucideIcon,
} from "lucide-react";
import { IconTile } from "@/components/icon-tile";
import { SectionHeader } from "@/components/section-header";
import { ListCard, ListRow } from "@/components/ui/list";

// Destinos de «Más», el índice del móvil: todo lo que no tiene pestaña en la
// barra inferior. Los grupos son los de la barra lateral de escritorio
// (app-sidebar.tsx) para que un destino viva en el mismo sitio en los dos
// shells; faltan a propósito los que ya son pestaña (Inicio, Cuentas, Deudas).
// «Registros» solo existe aquí: en escritorio Movimientos cuelga de «General»,
// junto a esas pestañas.

export interface MenuItem {
  href: string;
  icon: LucideIcon;
  title: string;
  /** Una sola línea: se trunca, no se parte (≈36 caracteres a 375 px). */
  description: string;
}

export interface MenuSection {
  title: string;
  items: MenuItem[];
}

export const MENU_SECTIONS: MenuSection[] = [
  {
    title: "Compromisos",
    items: [
      {
        href: "/mensualidades",
        icon: CalendarClock,
        title: "Mensualidades",
        description: "Renta, suscripciones y cuotas fijas",
      },
      {
        href: "/contactos",
        icon: Users,
        title: "Contactos",
        description: "Personas de tus deudas y cuotas",
      },
    ],
  },
  {
    title: "Efectivo",
    items: [
      {
        href: "/conteo",
        icon: Banknote,
        title: "Conteo",
        description: "Arquea tus cajas por denominaciones",
      },
      {
        href: "/calculadora",
        icon: Calculator,
        title: "Calculadora",
        description: "Cuenta efectivo sin guardar nada",
      },
    ],
  },
  {
    title: "Registros",
    items: [
      {
        href: "/movimientos",
        icon: History,
        title: "Movimientos",
        description: "Historial completo con filtros",
      },
    ],
  },
  {
    title: "Ajustes",
    items: [
      {
        href: "/tasas",
        icon: ArrowRightLeft,
        title: "Tasas de cambio",
        description: "Pares, historial y conversor",
      },
      {
        href: "/monedas",
        icon: Coins,
        title: "Monedas y denominaciones",
        description: "Divisas, billetes y monedas",
      },
      {
        href: "/categorias",
        icon: Tags,
        title: "Categorías",
        description: "Clasifican tus gastos e ingresos",
      },
    ],
  },
];

/** Título y descripción de una fila del índice, cada uno en una línea. */
export function MenuRowText({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium text-heading">
        {title}
      </span>
      <span className="block truncate text-xs text-muted">{description}</span>
    </span>
  );
}

/** Chevron de las filas que navegan (las acciones, como cerrar sesión, no). */
export function MenuRowChevron() {
  return <ChevronRight className="size-4 flex-none text-muted" />;
}

// Cada grupo es UNA tarjeta de filas divididas (antes, una tarjeta por
// destino) y cada fila UN solo enlace con todo su texto dentro.
export function MenuSections({
  sections = MENU_SECTIONS,
}: {
  sections?: MenuSection[];
}) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.title}>
          <SectionHeader title={section.title} />
          <ListCard>
            {section.items.map((item) => (
              <ListRow key={item.href} href={item.href}>
                <IconTile icon={item.icon} />
                <MenuRowText
                  title={item.title}
                  description={item.description}
                />
                <MenuRowChevron />
              </ListRow>
            ))}
          </ListCard>
        </section>
      ))}
    </>
  );
}
