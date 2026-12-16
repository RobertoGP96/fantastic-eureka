import * as React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Listas del sistema v3: UNA tarjeta con filas divididas, no una tarjeta por
// fila. Antes cada pantalla repetía a mano `Card padding="none"` +
// `divide-y divide-line-2 overflow-hidden` y las clases de la fila.

/** Tarjeta contenedora de filas. Acepta todo lo de <Card> (asChild incluido). */
function ListCard({
  className,
  padding = "none",
  ...props
}: React.ComponentProps<typeof Card>) {
  return (
    <Card
      padding={padding}
      className={cn("divide-y divide-line-2 overflow-hidden", className)}
      {...props}
    />
  );
}

const ROW = "flex items-center gap-3 px-4 py-3";

// El foco se pinta HACIA DENTRO (ring-inset): la tarjeta lleva overflow-hidden
// y un anillo exterior quedaría recortado en sus bordes. El radio solo se
// aplica con foco, para que el anillo siga las esquinas de la tarjeta en la
// primera y la última fila sin redondear el realce de hover de las demás.
const ROW_LINK =
  "transition-colors hover:bg-subtle/60 focus-visible:rounded-2xl focus-visible:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

interface ListRowProps {
  /** Con destino, la fila entera es UN enlace (todo su texto va dentro). */
  href?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Fila de lista. Con `href` es un único <Link>; sin él, un <div> con los
 * mismos márgenes y sin realce. Formularios y botones van como HERMANOS de la
 * fila-enlace, nunca dentro.
 */
function ListRow({ href, className, children }: ListRowProps) {
  if (href) {
    return (
      <Link
        href={href}
        data-slot="list-row"
        className={cn(ROW, ROW_LINK, className)}
      >
        {children}
      </Link>
    );
  }
  return (
    <div data-slot="list-row" className={cn(ROW, className)}>
      {children}
    </div>
  );
}

export { ListCard, ListRow };
