import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { daysUntil, dueLabel } from "@/lib/dates";
import { dueTone } from "@/lib/plans-core";

/**
 * Badge de vencimiento de una cuota: «Vence hoy», «En 5 días», «Vencida hace
 * 3 días»… con el color de su urgencia (dueTone). Sustituye al trío Badge +
 * CalendarClock + dueLabel que cada vista escribía a mano.
 *
 * El texto entero es UN solo nodo de texto («Próxima cuota · En 30 días»):
 * los tests E2E lo buscan como frase completa.
 *
 * «Hoy» se resuelve al pintar, así que va en componentes de SERVIDOR (zona
 * de la app). En un componente cliente la zona del navegador puede dar otro
 * día y romper la hidratación: ahí se pasa el texto ya resuelto, como hace la
 * campana de notificaciones.
 */
export function DueBadge({
  dueAt,
  prefix,
  icon = true,
  className,
}: {
  dueAt: Date;
  /** Texto antes de la etiqueta, separado por « · » («Próxima cuota»). */
  prefix?: string;
  /** Icono de calendario delante del texto. */
  icon?: boolean;
  className?: string;
}) {
  return (
    <Badge variant={dueTone(daysUntil(dueAt))} className={className}>
      {icon && <CalendarClock className="size-3 flex-none" />}
      {`${prefix ? `${prefix} · ` : ""}${dueLabel(dueAt)}`}
    </Badge>
  );
}
