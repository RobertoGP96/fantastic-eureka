import Link from "next/link";
import {
  ArrowRightLeft,
  Banknote,
  Calculator,
  CalendarClock,
  ChevronRight,
  Coins,
  FileCheck,
  History,
  ReceiptText,
  Tags,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Section } from "@/components/section";
import { Card } from "@/components/ui/card";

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
        href: "/facturas",
        icon: ReceiptText,
        title: "Facturas",
        description: "Lo que tienes por pagar y por cobrar",
      },
      {
        href: "/comprobantes",
        icon: FileCheck,
        title: "Comprobantes",
        description: "Fotos, PDF y referencias de pagos",
      },
      {
        href: "/contactos",
        icon: UsersRound,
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

/**
 * Tarjeta de un grupo del índice: UNA tarjeta de filas divididas (antes, una
 * tarjeta por destino).
 */
export const MENU_CARD = "divide-y divide-line-2 overflow-hidden";

/**
 * Fila del índice. El anillo de foco va por DENTRO (`ring-inset`): la tarjeta
 * recorta lo que sobresale. La usa también la fila «Cerrar sesión»
 * (logout-button.tsx), que es un <button> y no un enlace.
 */
export const MENU_ROW =
  "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 focus-visible:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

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
  return <ChevronRight aria-hidden className="size-4 flex-none text-muted" />;
}

// Cada fila es UN solo enlace con todo su texto dentro.
export function MenuSections({
  sections = MENU_SECTIONS,
}: {
  sections?: MenuSection[];
}) {
  return (
    <>
      {sections.map((section) => (
        <Section key={section.title} title={section.title}>
          <Card padding="none" className={MENU_CARD}>
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className={MENU_ROW}>
                  <span
                    aria-hidden
                    className="flex size-9 flex-none items-center justify-center rounded-xl bg-chip text-brand-ink"
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  <MenuRowText
                    title={item.title}
                    description={item.description}
                  />
                  <MenuRowChevron />
                </Link>
              );
            })}
          </Card>
        </Section>
      ))}
    </>
  );
}
