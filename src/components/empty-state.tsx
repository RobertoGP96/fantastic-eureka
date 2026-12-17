import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  iconColor?: string;
  title: string;
  description: string;
  ctaLabel?: string;
  ctaHref?: string;
  /**
   * Acción a medida (p. ej. un `PanelButton` que abre el drawer de alta).
   * Tiene prioridad sobre `ctaLabel`/`ctaHref`.
   */
  cta?: ReactNode;
  /**
   * Vacío dentro de una sección o de un gadget (una lista sin filas bajo su
   * encabezado): mismos elementos con menos aire. Sin `compact` es el vacío
   * de página.
   */
  compact?: boolean;
  className?: string;
}

// Vacío de página o de sección. El título es un <p>, NO un encabezado: los
// tests buscan encabezados por subcadena («Cuentas») y «Sin cuentas todavía»
// colisionaría.
// Sin animación de entrada propia: siempre va dentro de <PageBody>, que ya
// trae la suya, y las dos se sumaban (doble desplazamiento y opacidad).
export function EmptyState({
  icon: Icon,
  iconColor = "text-brand-ink",
  title,
  description,
  ctaLabel,
  ctaHref,
  cta,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-card text-center",
        compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-10",
        className
      )}
    >
      <div
        className={cn(
          "flex flex-none items-center justify-center rounded-xl bg-chip",
          compact ? "size-9" : "size-12",
          iconColor
        )}
      >
        <Icon className={compact ? "size-[18px]" : "size-6"} />
      </div>
      <p
        className={cn(
          "font-semibold text-heading",
          compact ? "text-sm" : "text-base"
        )}
      >
        {title}
      </p>
      <p className="max-w-sm text-sm text-muted">{description}</p>
      {cta ? (
        <div className="mt-1">{cta}</div>
      ) : (
        ctaLabel &&
        ctaHref && (
          <Link
            href={ctaHref}
            className={buttonVariants({
              size: compact ? "sm" : "default",
              className: "mt-1",
            })}
          >
            {ctaLabel}
          </Link>
        )
      )}
    </div>
  );
}
