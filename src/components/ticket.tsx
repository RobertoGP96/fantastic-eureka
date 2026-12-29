import type { ReactNode } from "react";
import { StatValue, type StatTone } from "@/components/stat-card";
import { cn } from "@/lib/utils";

// Ticket: la pieza que identifica una operación en su detalle (movimiento,
// factura, deuda, cuota, comprobante). Es papel, no una tarjeta más: talón con
// la cifra, corte perforado con muescas, filas con línea de puntos y el borde
// de abajo cortado en zigzag. UNO por operación: lo demás (historiales,
// vínculos, acciones) sigue en <Card>.
//
//   <Ticket>
//     <TicketStub label="Gasto" value="-1 250" unit="CUP" />
//     <TicketCut />
//     <TicketBody>
//       <TicketRow label="Fecha">14 dic 2026</TicketRow>
//     </TicketBody>
//   </Ticket>
//
// Va siempre sobre el lienzo (`background`): las muescas se pintan de ese
// color. Sin sombra, como el resto del sistema.

export function Ticket({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-slot="ticket" className={cn("min-w-0", className)}>
      {/* Sin overflow-hidden: las muescas tapan el borde lateral. */}
      <div className="rounded-t-2xl border border-b-0 border-line bg-card text-card-foreground">
        {children}
      </div>
      <div aria-hidden="true" className="ticket-edge" />
    </div>
  );
}

/**
 * Talón: rótulo y cifra centrados. Mismo contrato de DOM que StatCard: el
 * rótulo es un <div> y él y la cifra son hijos DIRECTOS de la misma raíz.
 */
export function TicketStub({
  icon,
  label,
  value,
  unit,
  tone,
  hint,
  className,
  children,
}: {
  /** Tesela o avatar sobre el rótulo. */
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: StatTone;
  /** Línea secundaria bajo la cifra. */
  hint?: ReactNode;
  className?: string;
  /** Pie a todo el ancho (barra de progreso). */
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center px-4 pt-5 pb-4 text-center",
        className
      )}
    >
      {icon && <div className="mb-2.5">{icon}</div>}
      <div className="max-w-full text-xs font-medium text-muted">{label}</div>
      <StatValue
        value={value}
        unit={unit}
        tone={tone}
        size="lg"
        className="mt-1 max-w-full"
      />
      {hint && <div className="mt-1 max-w-full text-xs text-muted">{hint}</div>}
      {children && <div className="mt-3 w-full">{children}</div>}
    </div>
  );
}

// Media luna del color del lienzo que tapa el borde lateral del papel.
const NOTCH =
  "absolute top-1/2 h-4 w-2 -translate-y-1/2 border border-line bg-background";

/** Corte perforado con muescas: separa el talón (qué) del cuerpo (detalle). */
export function TicketCut() {
  return (
    <div aria-hidden="true" className="relative h-4">
      <span className={cn(NOTCH, "-left-px rounded-r-full border-l-0")} />
      <span className="absolute inset-x-4 top-1/2 border-t border-dashed border-chart-2/60" />
      <span className={cn(NOTCH, "-right-px rounded-l-full border-r-0")} />
    </div>
  );
}

/** Cuerpo del ticket. Varios seguidos se separan con una línea discontinua. */
export function TicketBody({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mx-4 flex flex-col gap-2.5 border-dashed border-line py-3 not-first:not-last:border-b",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Fila «rótulo ····· valor». La línea de puntos lleva la vista de un extremo
 * al otro, como en un recibo de caja.
 *  - `data` (por defecto): dato del ticket; si no cabe, parte el valor.
 *  - `item`: renglón con importe; si no cabe, parte el rótulo.
 */
export function TicketRow({
  as: Comp = "div",
  variant = "data",
  label,
  numeric = false,
  className,
  children,
}: {
  as?: "div" | "li";
  variant?: "data" | "item";
  label: ReactNode;
  /** Cifras tabulares (montos y tasas). */
  numeric?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const item = variant === "item";
  return (
    <Comp className={cn("flex items-baseline gap-2 text-sm", className)}>
      <span
        className={
          item
            ? "min-w-0 font-medium break-words text-heading"
            : "flex-none text-muted"
        }
      >
        {label}
      </span>
      <span
        aria-hidden="true"
        className="min-w-3 flex-1 border-b border-dotted border-chart-2/60"
      />
      <span
        className={cn(
          "text-right text-heading",
          item
            ? "money flex-none font-semibold whitespace-nowrap"
            : "min-w-0 font-medium break-words",
          numeric && "money"
        )}
      >
        {children}
      </span>
    </Comp>
  );
}

/** Nota al pie: en bloque y a la izquierda, que es como se lee un párrafo. */
export function TicketNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-muted">Nota</span>
      <p className="font-medium break-words whitespace-pre-line text-heading">
        {children}
      </p>
    </div>
  );
}
